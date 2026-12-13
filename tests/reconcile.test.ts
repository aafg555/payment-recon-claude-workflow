import test from 'node:test';
import assert from 'node:assert/strict';
import { reconcileBatch } from '../src/reconcile.ts';

test('reconcileBatch identifies matched rows, duplicates, mismatches, fees, missing, and redacts PANs', () => {
  const syntheticPan = ['4111', '1111', '1111', '1111'].join('');

  const report = reconcileBatch(
    [
      { transactionId: 'TX-OK', terminalId: 'T-1', grossCents: 1000 },
      { transactionId: 'TX-DUP', terminalId: 'T-1', grossCents: 2000 },
      { transactionId: 'TX-AMT', terminalId: 'T-2', grossCents: 1500 },
      { transactionId: 'TX-FEE', terminalId: 'T-2', grossCents: 1000 },
      {
        transactionId: 'TX-MISS',
        terminalId: 'T-3',
        grossCents: 500,
        note: `card ${syntheticPan}`,
      },
    ],
    [
      { settlementId: 'S-1', transactionId: 'TX-OK', grossCents: 1000, feeCents: 29 },
      { settlementId: 'S-2a', transactionId: 'TX-DUP', grossCents: 2000, feeCents: 58 },
      { settlementId: 'S-2b', transactionId: 'TX-DUP', grossCents: 2000, feeCents: 58 },
      { settlementId: 'S-3', transactionId: 'TX-AMT', grossCents: 1499, feeCents: 44 },
      { settlementId: 'S-4', transactionId: 'TX-FEE', grossCents: 1000, feeCents: 35 },
      { settlementId: 'S-5', transactionId: 'TX-EXTRA', grossCents: 999, feeCents: 29 },
    ],
    290,
  );

  assert.equal(report.matchedCount, 1);
  assert.equal(report.discrepancies.length, 5);

  const types = new Set(report.discrepancies.map((d) => d.type));
  assert.deepEqual(
    types,
    new Set([
      'DUPLICATE_SETTLEMENT',
      'AMOUNT_MISMATCH',
      'FEE_DISCREPANCY',
      'MISSING_IN_PROCESSOR',
      'UNEXPECTED_IN_PROCESSOR',
    ]),
  );

  const missingRow = report.discrepancies.find((d) => d.transactionId === 'TX-MISS');
  assert.ok(missingRow);
  assert.equal(missingRow.detail.includes(syntheticPan), false);
  assert.ok(missingRow.detail.includes('****-****-****-1111'));
});
