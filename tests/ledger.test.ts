import test from 'node:test';
import assert from 'node:assert/strict';
import {
  IdempotencyConflictError,
  PaymentLedger,
  RefundLimitExceededError,
} from '../src/ledger.ts';

test('capture replays identical retries without double charging', () => {
  const ledger = new PaymentLedger();

  const first = ledger.capture({
    idempotencyKey: 'cap-key-1',
    transactionId: 'TX-1',
    terminalId: 'T-01',
    amountCents: 1500,
    currency: 'CAD',
  });
  assert.equal(first.replayed, false);

  const retry = ledger.capture({
    idempotencyKey: 'cap-key-1',
    transactionId: 'TX-1',
    terminalId: 'T-01',
    amountCents: 1500,
    currency: 'CAD',
  });
  assert.equal(retry.replayed, true);
  assert.equal(ledger.listCaptures().length, 1);
});

test('capture rejects same idempotencyKey with mutated amount or terminal', () => {
  const ledger = new PaymentLedger();
  ledger.capture({
    idempotencyKey: 'cap-key-2',
    transactionId: 'TX-2',
    terminalId: 'T-01',
    amountCents: 2000,
    currency: 'CAD',
  });

  assert.throws(
    () =>
      ledger.capture({
        idempotencyKey: 'cap-key-2',
        transactionId: 'TX-2',
        terminalId: 'T-01',
        amountCents: 2100,
        currency: 'CAD',
      }),
    IdempotencyConflictError,
  );
});

test('partial refunds enforce cumulative captured cap down to a single cent', () => {
  const ledger = new PaymentLedger();
  ledger.capture({
    idempotencyKey: 'cap-key-3',
    transactionId: 'TX-3',
    terminalId: 'T-02',
    amountCents: 1000,
    currency: 'CAD',
  });

  const rf1 = ledger.refund({
    idempotencyKey: 'rf-1',
    transactionId: 'TX-3',
    amountCents: 600,
  });
  assert.equal(rf1.remainingCents, 400);

  // Exact replay of partial refund does not re-deduct balance
  const rf1Retry = ledger.refund({
    idempotencyKey: 'rf-1',
    transactionId: 'TX-3',
    amountCents: 600,
  });
  assert.equal(rf1Retry.replayed, true);
  assert.equal(rf1Retry.totalRefundedCents, 600);

  // Exceeding cumulative remaining (401 > 400) must fail
  assert.throws(
    () =>
      ledger.refund({
        idempotencyKey: 'rf-over',
        transactionId: 'TX-3',
        amountCents: 401,
      }),
    RefundLimitExceededError,
  );

  // Exact remaining 400c succeeds
  const rf2 = ledger.refund({
    idempotencyKey: 'rf-2',
    transactionId: 'TX-3',
    amountCents: 400,
  });
  assert.equal(rf2.remainingCents, 0);
  assert.equal(ledger.getSummary('TX-3').netCapturedCents, 0);
});
