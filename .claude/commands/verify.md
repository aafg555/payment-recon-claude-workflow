Run end-to-end verification before claiming completion:

1. Execute full automated test suite:
   `node --test tests/*.test.ts`
2. Execute CLI reconciliation report:
   `node src/cli.ts`
3. Inspect working tree scope to ensure only intended files changed:
   `git status --short && git diff --stat`
4. Report exact test pass/fail counts, CLI output anomalies (if any), and any files touching protected payment/reconciliation paths that require senior engineer review.
