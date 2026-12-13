import fs from 'node:fs';
import path from 'node:path';

const BLOCKED_PATH_PATTERNS = [
  /(^|[\\/])\.env($|\.)/i,
  /(^|[\\/])secrets([\\/]|$)/i,
  /(^|[\\/])fixtures[\\/]raw-pci([\\/]|$)/i,
  /\.(pem|key)$/i,
];

const SECRET_PATTERNS = [
  { name: 'Live secret key', regex: /\bsk_live_[A-Za-z0-9]{8,}\b/ },
  { name: 'Live publishable key', regex: /\bpk_live_[A-Za-z0-9]{8,}\b/ },
  { name: 'GitHub token', regex: /\bghp_[A-Za-z0-9]{12,}\b/ },
  { name: 'AWS access key', regex: /\bAKIA[0-9A-Z]{16}\b/ },
];

export function isValidLuhn(digits) {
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

function findLuhnPan(text) {
  const candidates = text.match(/(?<!\d)(?:\d[ -]?){13,19}(?!\d)/g) ?? [];
  for (const raw of candidates) {
    const digits = raw.replace(/[ -]/g, '');
    if (isValidLuhn(digits)) {
      return `****${digits.slice(-4)}`;
    }
  }
  return null;
}

export function evaluateHookPayload(payload) {
  const toolName = String(payload?.tool_name ?? '');
  const input = payload?.tool_input ?? {};

  const targetPath = String(input.file_path ?? input.path ?? '');
  if (targetPath) {
    const normalized = path.normalize(targetPath);
    for (const pattern of BLOCKED_PATH_PATTERNS) {
      if (pattern.test(normalized) || pattern.test(targetPath)) {
        return {
          blocked: true,
          reason: `Blocked ${toolName} on restricted path "${targetPath}" (PCI / secret context policy).`,
        };
      }
    }
  }

  const textParts = [
    input.content,
    input.new_string,
    input.command,
  ]
    .filter((v) => typeof v === 'string' && v.length > 0)
    .join('\n');

  if (textParts) {
    for (const rule of SECRET_PATTERNS) {
      if (rule.regex.test(textParts)) {
        return {
          blocked: true,
          reason: `Blocked ${toolName}: detected potential ${rule.name} literal. Keep secrets in environment variables outside agent context.`,
        };
      }
    }

    const maskedPan = findLuhnPan(textParts);
    if (maskedPan) {
      return {
        blocked: true,
        reason: `Blocked ${toolName}: detected potential Luhn-valid card number (${maskedPan}). Never store or pass raw PANs into code or agent context.`,
      };
    }

    if (toolName === 'Bash') {
      const readsSensitiveFile = /\.(env(\.[A-Za-z0-9_-]+)?|pem|key)\b|fixtures[\\/]raw-pci|\bsecrets[\\/]/i;
      if (readsSensitiveFile.test(textParts)) {
        return {
          blocked: true,
          reason: 'Blocked Bash command referencing restricted .env, secrets/, raw-pci/, or key files.',
        };
      }
    }
  }

  return { blocked: false, reason: 'ok' };
}

function main() {
  const rawStdin = fs.readFileSync(0, 'utf8').trim();
  if (!rawStdin) {
    process.exit(0);
  }

  let payload;
  try {
    payload = JSON.parse(rawStdin);
  } catch {
    process.stderr.write('guard-sensitive: invalid JSON payload on stdin\n');
    process.exit(2);
  }

  const result = evaluateHookPayload(payload);
  if (result.blocked) {
    process.stderr.write(`[guard-sensitive] ${result.reason}\n`);
    process.exit(2);
  }

  process.exit(0);
}

main();
