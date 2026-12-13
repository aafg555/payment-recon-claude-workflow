import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const GUARD_SCRIPT = path.resolve('.claude/hooks/guard-sensitive.mjs');

function runGuardHook(payload: unknown) {
  return spawnSync(process.execPath, [GUARD_SCRIPT], {
    input: JSON.stringify(payload),
    encoding: 'utf8',
  });
}

test('guard-sensitive allows normal TypeScript edit without secrets or PANs', () => {
  const res = runGuardHook({
    tool_name: 'Edit',
    tool_input: {
      file_path: 'src/reconcile.ts',
      new_string: 'const fee = calculateFeeCents(1000, 290);',
    },
  });
  assert.equal(res.status, 0);
});

test('guard-sensitive blocks writing a Luhn-valid PAN into code', () => {
  const samplePan = ['4111', '1111', '1111', '1111'].join('');
  const res = runGuardHook({
    tool_name: 'Write',
    tool_input: {
      file_path: 'src/fixture.ts',
      content: `const testCard = "${samplePan}";`,
    },
  });
  assert.equal(res.status, 2);
  assert.match(res.stderr, /Luhn-valid card number/i);
});

test('guard-sensitive blocks hardcoded live secret tokens', () => {
  const sampleSecret = ['sk', 'live', 'demoToken12345678'].join('_');
  const res = runGuardHook({
    tool_name: 'Write',
    tool_input: {
      file_path: 'src/config.ts',
      content: `export const KEY = "${sampleSecret}";`,
    },
  });
  assert.equal(res.status, 2);
  assert.match(res.stderr, /Live secret key/i);
});

test('guard-sensitive blocks reading or editing restricted .env and raw-pci paths', () => {
  const res = runGuardHook({
    tool_name: 'Edit',
    tool_input: {
      file_path: '.env.production',
      new_string: 'PORT=3000',
    },
  });
  assert.equal(res.status, 2);
  assert.match(res.stderr, /restricted path/i);
});
