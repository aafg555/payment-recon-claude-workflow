import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

function runTests() {
  try {
    execFileSync(process.execPath, ['--test', 'tests/*.test.ts'], { stdio: 'inherit' });
    return 0;
  } catch (err) {
    return typeof err?.status === 'number' ? err.status : 1;
  }
}

function main() {
  if (process.argv.includes('--run')) {
    process.exit(runTests());
  }

  const rawStdin = fs.readFileSync(0, 'utf8').trim();
  if (!rawStdin) process.exit(0);

  let payload;
  try {
    payload = JSON.parse(rawStdin);
  } catch {
    process.exit(0);
  }

  const target = String(payload?.tool_input?.file_path ?? payload?.tool_input?.path ?? '');
  if (/[\\/]?(src|tests)[\\/].*\.ts$/i.test(target)) {
    process.stdout.write(
      `[post-edit-verify] Edited "${target}". Run "node --test tests/*.test.ts" and check /review-diff before finalizing.\n`,
    );
  }

  process.exit(0);
}

main();
