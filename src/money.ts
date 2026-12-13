const AMOUNT_REGEX = /^\d+(?:\.\d{1,2})?$/;

export function assertSafeCents(cents: number, label = 'amountCents'): void {
  if (!Number.isSafeInteger(cents)) {
    throw new RangeError(`${label} must be a safe integer (received ${String(cents)})`);
  }
}

/**
 * Parses a decimal string like "19.99" or "100" strictly into integer cents
 * without going through IEEE-754 floating point arithmetic.
 */
export function parseAmountToCents(raw: string): number {
  const trimmed = raw.trim();
  if (!AMOUNT_REGEX.test(trimmed)) {
    throw new RangeError(`Invalid positive currency amount "${raw}" (expected up to 2 decimal places)`);
  }
  const [wholePart, fracPart = ''] = trimmed.split('.');
  const cents = Number(wholePart) * 100 + Number(fracPart.padEnd(2, '0'));
  assertSafeCents(cents, 'parsedCents');
  return cents;
}

export function formatCents(cents: number, currency = 'CAD'): string {
  assertSafeCents(cents);
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  const dollars = Math.floor(abs / 100);
  const rem = String(abs % 100).padStart(2, '0');
  return `${sign}$${dollars}.${rem} ${currency}`;
}

/**
 * Deterministic integer half-to-even (banker's) rounding for basis-point fees.
 * 100 bps = 1.00%, 10_000 bps = 100.00%.
 */
export function calculateFeeCents(amountCents: number, feeBps: number): number {
  assertSafeCents(amountCents, 'amountCents');
  if (!Number.isSafeInteger(feeBps) || feeBps < 0 || feeBps > 10_000) {
    throw new RangeError(`feeBps must be an integer between 0 and 10000 (received ${String(feeBps)})`);
  }
  if (amountCents < 0) {
    throw new RangeError('amountCents cannot be negative for fee calculation');
  }

  const numerator = amountCents * feeBps;
  const quotient = Math.floor(numerator / 10_000);
  const remainder = numerator % 10_000;

  if (remainder > 5_000) return quotient + 1;
  if (remainder < 5_000) return quotient;
  return quotient % 2 === 0 ? quotient : quotient + 1;
}

/**
 * Splits totalCents across weights using largest-remainder distribution so
 * allocated cents always sum to exact totalCents with zero rounding drift.
 */
export function allocateCents(totalCents: number, weights: readonly number[]): number[] {
  assertSafeCents(totalCents, 'totalCents');
  if (totalCents < 0) {
    throw new RangeError('totalCents cannot be negative');
  }
  if (weights.length === 0) {
    throw new RangeError('weights must not be empty');
  }

  let totalWeight = 0;
  for (const w of weights) {
    if (!Number.isFinite(w) || w < 0) {
      throw new RangeError(`Invalid weight: ${String(w)}`);
    }
    totalWeight += w;
  }
  if (totalWeight <= 0) {
    throw new RangeError('Total weight must be greater than zero');
  }

  const shares = weights.map((w, index) => {
    const exactNumerator = totalCents * w;
    const base = Math.floor(exactNumerator / totalWeight);
    const remainder = exactNumerator - base * totalWeight;
    return { index, base, remainder };
  });

  const allocatedSum = shares.reduce((acc, s) => acc + s.base, 0);
  let leftover = totalCents - allocatedSum;

  const byRemainder = [...shares].sort((a, b) => {
    if (b.remainder !== a.remainder) return b.remainder - a.remainder;
    return a.index - b.index;
  });

  const result = shares.map((s) => s.base);
  for (let i = 0; i < leftover; i++) {
    result[byRemainder[i % byRemainder.length].index] += 1;
  }
  return result;
}
