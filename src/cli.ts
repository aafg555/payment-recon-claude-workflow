import { PaymentLedger } from './ledger.ts';
import { formatCents, parseAmountToCents } from './money.ts';
import { reconcileBatch, type ProcessorRecord, type TerminalRecord } from './reconcile.ts';

function runDemo(): void {
  const ledger = new PaymentLedger();

  const first = ledger.capture({
    idempotencyKey: 'idem-vend-1001',
    transactionId: 'TX-1001',
    terminalId: 'POS-NORTH-01',
    amountCents: parseAmountToCents('12.50'),
    currency: 'CAD',
  });

  // Simulate terminal network retry sending exact same idempotency key
  const retry = ledger.capture({
    idempotencyKey: 'idem-vend-1001',
    transactionId: 'TX-1001',
    terminalId: 'POS-NORTH-01',
    amountCents: parseAmountToCents('12.50'),
    currency: 'CAD',
  });

  ledger.capture({
    idempotencyKey: 'idem-vend-1002',
    transactionId: 'TX-1002',
    terminalId: 'POS-NORTH-02',
    amountCents: parseAmountToCents('19.99'),
    currency: 'CAD',
  });

  const refund1 = ledger.refund({
    idempotencyKey: 'idem-rf-1002-a',
    transactionId: 'TX-1002',
    amountCents: parseAmountToCents('5.00'),
  });

  const terminalBatch: TerminalRecord[] = [
    { transactionId: 'TX-1001', terminalId: 'POS-NORTH-01', grossCents: 1250 },
    { transactionId: 'TX-1002', terminalId: 'POS-NORTH-02', grossCents: 1999 },
    { transactionId: 'TX-1003', terminalId: 'POS-NORTH-03', grossCents: 875 },
  ];

  const processorBatch: ProcessorRecord[] = [
    { settlementId: 'ST-901', transactionId: 'TX-1001', grossCents: 1250, feeCents: 36 },
    { settlementId: 'ST-902', transactionId: 'TX-1002', grossCents: 1998, feeCents: 58 },
  ];

  // Fee rate: 290 bps (2.90%)
  const report = reconcileBatch(terminalBatch, processorBatch, 290);

  console.log('=== WeVend-Style Terminal Ledger & Settlement Reconciliation ===');
  console.log(`Capture TX-1001 initial replayed=${first.replayed}, retry replayed=${retry.replayed}`);
  console.log(
    `Partial refund on TX-1002: ${formatCents(refund1.record.amountCents)} | Remaining refundable: ${formatCents(refund1.remainingCents)}`,
  );
  console.log(`Matched settlements: ${report.matchedCount} / ${terminalBatch.length}`);
  console.log(
    `Terminal total: ${formatCents(report.terminalTotalCents)} | Processor total: ${formatCents(report.processorGrossTotalCents)}`,
  );
  console.log(`Discrepancies found (${report.discrepancies.length}):`);
  for (const d of report.discrepancies) {
    console.log(`  - [${d.type}] ${d.transactionId}: ${d.detail}`);
  }
}

runDemo();
