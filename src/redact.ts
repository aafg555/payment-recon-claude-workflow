const SENSITIVE_KEYS = new Set([
  'pan',
  'cardnumber',
  'card_number',
  'cvv',
  'cvc',
  'apikey',
  'api_key',
  'secret',
  'token',
  'authorization',
]);

const SECRET_REGEXES: ReadonlyArray<RegExp> = [
  /\b(sk_live_|pk_live_|ghp_)[A-Za-z0-9]{6,}\b/g,
  /\bBearer\s+[A-Za-z0-9._-]{8,}\b/gi,
  /\bAKIA[0-9A-Z]{16}\b/g,
];

export function isValidLuhn(digits: string): boolean {
  if (!/^\d{13,19}$/.test(digits)) return false;
  let sum = 0;
  let doubleNext = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let digit = Number(digits[i]);
    if (doubleNext) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    doubleNext = !doubleNext;
  }
  return sum % 10 === 0;
}

export function maskPan(digits: string): string {
  const clean = digits.replace(/\D/g, '');
  if (clean.length < 4) return '****';
  return `****-****-****-${clean.slice(-4)}`;
}

export function redactText(input: string): string {
  let output = input;

  for (const regex of SECRET_REGEXES) {
    output = output.replace(regex, '[REDACTED_SECRET]');
  }

  output = output.replace(/(?<!\d)(?:\d[ -]?){13,19}(?!\d)/g, (candidate) => {
    const digits = candidate.replace(/[ -]/g, '');
    return isValidLuhn(digits) ? maskPan(digits) : candidate;
  });

  return output;
}

export function redactObject<T>(value: T): T {
  if (typeof value === 'string') {
    return redactText(value) as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactObject(item)) as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value)) {
      if (SENSITIVE_KEYS.has(key.toLowerCase())) {
        if (typeof val === 'string' && /^\d{13,19}$/.test(val.replace(/[ -]/g, ''))) {
          out[key] = maskPan(val);
        } else {
          out[key] = '[REDACTED]';
        }
      } else {
        out[key] = redactObject(val);
      }
    }
    return out as T;
  }
  return value;
}
