import { assertSafeCents, calculateFeeCents } from './money.ts';
import { redactText } from './redact.ts';

export interface TerminalRecord {
  transactionId: string;
  terminalId: string;
  grossCents: number;
  note?: string;
}

export interface ProcessorRecord {
  settlementId: string;
  transactionId: string;
  grossCents: number;
  feeCents: number;
  note?: string;
}

export type DiscrepancyType =
  | 'DUPLICATE_SETTLEMENT'
  | 'AMOUNT_MISMATCH'
  | 'FEE_DISCREPANCY'
  | 'MISSING_IN_PROCESSOR'
  | 'UNEXPECTED_IN_PROCESSOR';

export interface Discrepancy {
  type: DiscrepancyType;
  transactionId: string;
  expectedCents: number;
  actualCents: number;
  detail: string;
}

export interface ReconciliationReport {
  matchedCount: number;
  terminalTotalCents: number;
  processorGrossTotalCents: number;
  processorFeeTotalCents: number;
  expectedFeeTotalCents: number;
  discrepancies: Discrepancy[];
}

export function reconcileBatch(
  terminalRecords: readonly TerminalRecord[],
  processorRecords: readonly ProcessorRecord[],
  feeBps: number,
): ReconciliationReport {
  const terminalMap = new Map<string, TerminalRecord>();
  let terminalTotalCents = 0;

  for (const t of terminalRecords) {
    assertSafeCents(t.grossCents, 'terminal.grossCents');
    if (terminalMap.has(t.transactionId)) {
      throw new Error(`Duplicate terminal transactionId in input batch: ${t.transactionId}`);
    }
    terminalMap.set(t.transactionId, t);
    terminalTotalCents += t.grossCents;
  }

  const processorByTx = new Map<string, ProcessorRecord[]>();
  let processorGrossTotalCents = 0;
  let processorFeeTotalCents = 0;

  for (const p of processorRecords) {
    assertSafeCents(p.grossCents, 'processor.grossCents');
    assertSafeCents(p.feeCents, 'processor.feeCents');
    processorGrossTotalCents += p.grossCents;
    processorFeeTotalCents += p.feeCents;

    const list = processorByTx.get(p.transactionId) ?? [];
    list.push(p);
    processorByTx.set(p.transactionId, list);
  }

  const discrepancies: Discrepancy[] = [];
  let matchedCount = 0;
  let expectedFeeTotalCents = 0;

  for (const [txId, term] of terminalMap.entries()) {
    const expectedFee = calculateFeeCents(term.grossCents, feeBps);
    expectedFeeTotalCents += expectedFee;

    const matches = processorByTx.get(txId);
    if (!matches || matches.length === 0) {
      discrepancies.push({
        type: 'MISSING_IN_PROCESSOR',
        transactionId: txId,
        expectedCents: term.grossCents,
        actualCents: 0,
        detail: redactText(
          `Terminal ${term.terminalId} captured ${term.grossCents}c, missing from settlement batch${term.note ? ` (${term.note})` : ''}`,
        ),
      });
      continue;
    }

    if (matches.length > 1) {
      const settledSum = matches.reduce((sum, m) => sum + m.grossCents, 0);
      discrepancies.push({
        type: 'DUPLICATE_SETTLEMENT',
        transactionId: txId,
        expectedCents: term.grossCents,
        actualCents: settledSum,
        detail: redactText(
          `${matches.length} settlement rows (${matches.map((m) => m.settlementId).join(', ')}) for single capture`,
        ),
      });
      continue;
    }

    const proc = matches[0];
    if (proc.grossCents !== term.grossCents) {
      discrepancies.push({
        type: 'AMOUNT_MISMATCH',
        transactionId: txId,
        expectedCents: term.grossCents,
        actualCents: proc.grossCents,
        detail: redactText(
          `Settlement ${proc.settlementId} gross ${proc.grossCents}c != terminal ${term.grossCents}c`,
        ),
      });
      continue;
    }

    if (proc.feeCents !== expectedFee) {
      discrepancies.push({
        type: 'FEE_DISCREPANCY',
        transactionId: txId,
        expectedCents: expectedFee,
        actualCents: proc.feeCents,
        detail: redactText(
          `Settlement ${proc.settlementId} fee ${proc.feeCents}c != expected ${expectedFee}c at ${feeBps} bps`,
        ),
      });
      continue;
    }

    matchedCount += 1;
  }

  for (const [txId, rows] of processorByTx.entries()) {
    if (!terminalMap.has(txId)) {
      const sum = rows.reduce((acc, r) => acc + r.grossCents, 0);
      const note = rows.map((r) => r.note).filter(Boolean).join('; ');
      discrepancies.push({
        type: 'UNEXPECTED_IN_PROCESSOR',
        transactionId: txId,
        expectedCents: 0,
        actualCents: sum,
        detail: redactText(
          `Processor settled unknown tx (${rows.map((r) => r.settlementId).join(', ')})${note ? ` — ${note}` : ''}`,
        ),
      });
    }
  }

  return {
    matchedCount,
    terminalTotalCents,
    processorGrossTotalCents,
    processorFeeTotalCents,
    expectedFeeTotalCents,
    discrepancies,
  };
}
