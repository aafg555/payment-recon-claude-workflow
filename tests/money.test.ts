import test from 'node:test';
import assert from 'node:assert/strict';
import {
  allocateCents,
  calculateFeeCents,
  formatCents,
  parseAmountToCents,
} from '../src/money.ts';

test('parseAmountToCents avoids IEEE-754 float precision traps', () => {
  const sum = parseAmountToCents('0.10') + parseAmountToCents('0.20');
  assert.equal(sum, 30);
  assert.equal(parseAmountToCents('19.99'), 1999);
  assert.equal(parseAmountToCents('100'), 10000);
  assert.equal(parseAmountToCents('4.5'), 450);
  assert.equal(formatCents(sum), '$0.30 CAD');
});

test('parseAmountToCents rejects negative, non-numeric, and sub-cent inputs', () => {
  assert.throws(() => parseAmountToCents('-5.00'), RangeError);
  assert.throws(() => parseAmountToCents('12.345'), RangeError);
  assert.throws(() => parseAmountToCents('abc'), RangeError);
});

test('calculateFeeCents uses deterministic half-to-even rounding', () => {
  // 1000 * 25 / 10000 = 2.5 -> rounds half-to-even to 2
  assert.equal(calculateFeeCents(1000, 25), 2);
  // 1000 * 35 / 10000 = 3.5 -> rounds half-to-even to 4
  assert.equal(calculateFeeCents(1000, 35), 4);
  // 1250 * 290 / 10000 = 36.25 -> 36
  assert.equal(calculateFeeCents(1250, 290), 36);
});

test('allocateCents distributes leftover cents via largest-remainder without losing a cent', () => {
  assert.deepEqual(allocateCents(100, [1, 1, 1]), [34, 33, 33]);
  assert.deepEqual(allocateCents(1000, [70, 30]), [700, 300]);
  const split = allocateCents(997, [3, 5, 7]);
  assert.equal(
    split.reduce((a, b) => a + b, 0),
    997,
  );
});
