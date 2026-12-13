import { assertSafeCents } from './money.ts';

export type CurrencyCode = 'CAD' | 'USD';

export interface CaptureRequest {
  idempotencyKey: string;
  transactionId: string;
  terminalId: string;
  amountCents: number;
  currency: CurrencyCode;
}

export interface RefundRequest {
  idempotencyKey: string;
  transactionId: string;
  amountCents: number;
}

export interface CaptureRecord {
  transactionId: string;
  terminalId: string;
  amountCents: number;
  currency: CurrencyCode;
  idempotencyKey: string;
}

export interface RefundRecord {
  refundId: string;
  transactionId: string;
  amountCents: number;
  idempotencyKey: string;
}

export interface CaptureOutcome {
  record: CaptureRecord;
  replayed: boolean;
}

export interface RefundOutcome {
  record: RefundRecord;
  replayed: boolean;
  totalRefundedCents: number;
  remainingCents: number;
}

export class IdempotencyConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'IdempotencyConflictError';
  }
}

export class RefundLimitExceededError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RefundLimitExceededError';
  }
}

export class TransactionNotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TransactionNotFoundError';
  }
}

export class PaymentLedger {
  readonly #captures = new Map<string, CaptureRecord>();
  readonly #captureByKey = new Map<string, { fingerprint: string; record: CaptureRecord }>();
  readonly #refundsByTx = new Map<string, RefundRecord[]>();
  readonly #refundByKey = new Map<string, { fingerprint: string; record: RefundRecord }>();
  #refundSeq = 1;

  capture(req: CaptureRequest): CaptureOutcome {
    const key = req.idempotencyKey.trim();
    if (!key) {
      throw new RangeError('idempotencyKey is required');
    }
    if (!req.transactionId.trim() || !req.terminalId.trim()) {
      throw new RangeError('transactionId and terminalId are required');
    }
    assertSafeCents(req.amountCents, 'amountCents');
    if (req.amountCents <= 0) {
      throw new RangeError('capture amountCents must be greater than zero');
    }

    const fingerprint = `${req.transactionId}|${req.terminalId}|${req.amountCents}|${req.currency}`;
    const existingByKey = this.#captureByKey.get(key);
    if (existingByKey) {
      if (existingByKey.fingerprint !== fingerprint) {
        throw new IdempotencyConflictError(
          `Idempotency key "${key}" already used with a different capture payload`,
        );
      }
      return { record: { ...existingByKey.record }, replayed: true };
    }

    if (this.#captures.has(req.transactionId)) {
      throw new IdempotencyConflictError(
        `Transaction "${req.transactionId}" already captured under a different idempotency key`,
      );
    }

    const record: CaptureRecord = {
      transactionId: req.transactionId,
      terminalId: req.terminalId,
      amountCents: req.amountCents,
      currency: req.currency,
      idempotencyKey: key,
    };
    this.#captures.set(record.transactionId, record);
    this.#captureByKey.set(key, { fingerprint, record });
    return { record: { ...record }, replayed: false };
  }

  refund(req: RefundRequest): RefundOutcome {
    const key = req.idempotencyKey.trim();
    if (!key) {
      throw new RangeError('idempotencyKey is required');
    }
    assertSafeCents(req.amountCents, 'refundAmountCents');
    if (req.amountCents <= 0) {
      throw new RangeError('refund amountCents must be greater than zero');
    }

    const capture = this.#captures.get(req.transactionId);
    if (!capture) {
      throw new TransactionNotFoundError(`Unknown transaction "${req.transactionId}"`);
    }

    const fingerprint = `${req.transactionId}|${req.amountCents}`;
    const existingByKey = this.#refundByKey.get(key);
    if (existingByKey) {
      if (existingByKey.fingerprint !== fingerprint) {
        throw new IdempotencyConflictError(
          `Refund idempotency key "${key}" reused with a different payload`,
        );
      }
      const totalRefundedCents = this.getRefundedCents(req.transactionId);
      return {
        record: { ...existingByKey.record },
        replayed: true,
        totalRefundedCents,
        remainingCents: capture.amountCents - totalRefundedCents,
      };
    }

    // Cumulative cap across all prior partial refunds (checked atomically before insert).
    const alreadyRefunded = this.getRefundedCents(req.transactionId);
    if (alreadyRefunded + req.amountCents > capture.amountCents) {
      throw new RefundLimitExceededError(
        `Refund of ${req.amountCents}c exceeds remaining refundable ${capture.amountCents - alreadyRefunded}c for ${req.transactionId}`,
      );
    }

    const record: RefundRecord = {
      refundId: `RF-${String(this.#refundSeq++).padStart(4, '0')}`,
      transactionId: req.transactionId,
      amountCents: req.amountCents,
      idempotencyKey: key,
    };

    const list = this.#refundsByTx.get(req.transactionId) ?? [];
    list.push(record);
    this.#refundsByTx.set(req.transactionId, list);
    this.#refundByKey.set(key, { fingerprint, record });

    const totalRefundedCents = alreadyRefunded + record.amountCents;
    return {
      record: { ...record },
      replayed: false,
      totalRefundedCents,
      remainingCents: capture.amountCents - totalRefundedCents,
    };
  }

  getRefundedCents(transactionId: string): number {
    const list = this.#refundsByTx.get(transactionId) ?? [];
    return list.reduce((sum, r) => sum + r.amountCents, 0);
  }

  getSummary(transactionId: string): {
    capture: CaptureRecord;
    refundedCents: number;
    netCapturedCents: number;
    refunds: RefundRecord[];
  } {
    const capture = this.#captures.get(transactionId);
    if (!capture) {
      throw new TransactionNotFoundError(`Unknown transaction "${transactionId}"`);
    }
    const refunds = (this.#refundsByTx.get(transactionId) ?? []).map((r) => ({ ...r }));
    const refundedCents = refunds.reduce((sum, r) => sum + r.amountCents, 0);
    return {
      capture: { ...capture },
      refundedCents,
      netCapturedCents: capture.amountCents - refundedCents,
      refunds,
    };
  }

  listCaptures(): CaptureRecord[] {
    return [...this.#captures.values()].map((c) => ({ ...c }));
  }
}
