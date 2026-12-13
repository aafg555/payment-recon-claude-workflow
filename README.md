# Payment Reconciliation & Claude Code Guardrails

Zero-dependency **Node.js / TypeScript** showcase built around an AI-native engineering workflow: strict project instructions (`CLAUDE.md`), reusable slash commands (`.claude/commands/`), tested context/PCI guardrails (`.claude/hooks/` & `.claude/settings.json`), automated verification (`node --test`), and CI (`.github/workflows/ci.yml`).

## Quickstart (< 10 seconds, zero npm install required)

Requires **Node.js >= 22.18** (verified on Node v26 with native TypeScript stripping):

```bash
# 1. Run all unit, fintech edge-case, and hook security tests
node --test tests/*.test.ts

# 2. Run the sample terminal ledger & batch settlement reconciliation CLI
node src/cli.ts
```

## Architecture

| Module | Responsibility |
| --- | --- |
| [`src/money.ts`](src/money.ts) | Strict decimal-string to integer-cent parser (no float math), deterministic half-to-even fee rounding, and largest-remainder cent allocation |
| [`src/redact.ts`](src/redact.ts) | Luhn-valid 13–19 digit PAN detection/masking and secret redaction for logs and discrepancy reports |
| [`src/ledger.ts`](src/ledger.ts) | Idempotent `capture()` and `refund()` ledger with payload-mutation conflict checks and cumulative refund caps |
| [`src/reconcile.ts`](src/reconcile.ts) | Reconciles device terminal captures against processor settlement rows (`DUPLICATE_SETTLEMENT`, `AMOUNT_MISMATCH`, `FEE_DISCREPANCY`, `MISSING_IN_PROCESSOR`, `UNEXPECTED_IN_PROCESSOR`) |
| [`src/cli.ts`](src/cli.ts) | Sample end-to-end run simulating retries, partial refunds, fee verification, and missing settlements |

## Claude Code Setup & Guardrails

| File | Role in Workflow |
| --- | --- |
| [`CLAUDE.md`](CLAUDE.md) | Defines integer-cent & idempotency invariants, protected files (`src/money.ts`, `src/ledger.ts`), ordered workflow, and PCI escalation rules |
| [`.claude/settings.json`](.claude/settings.json) | Denies agent reads on `.env*`, `secrets/**`, `fixtures/raw-pci/**`, and `.pem`/`.key` files; wires `PreToolUse` & `PostToolUse` hooks |
| [`.claude/hooks/guard-sensitive.mjs`](.claude/hooks/guard-sensitive.mjs) | Deterministic `PreToolUse` gate (exit `2`) blocking writes/commands containing Luhn-valid PANs, live API keys, or restricted PCI paths |
| [`.claude/hooks/post-edit-verify.mjs`](.claude/hooks/post-edit-verify.mjs) | `PostToolUse` verification prompt / runner after editing `src/*.ts` |
| [`.claude/commands/spec.md`](.claude/commands/spec.md) | `/spec` template forcing edge-case identification before any code edit |
| [`.claude/commands/review-diff.md`](.claude/commands/review-diff.md) | `/review-diff` checklist hunting logic errors that unit tests can miss |
| [`.claude/commands/verify.md`](.claude/commands/verify.md) | `/verify` end-to-end test + demo + diff scope audit |

## Bugs Caught by Line-by-Line Diff Review (That Passed Initial Tests)

When directing an AI coding agent on payment logic, "tests pass" is never enough on its own:

1. **Cumulative partial-refund cap vs. per-request cap (`src/ledger.ts`):** An initial happy-path refund test only issued a single partial refund (`600c` on `1000c`), which passed when checking `req.amountCents <= capture.amountCents`. Line-by-line review of `refund()` caught that two sequential `600c` partial refunds would slip through unless cumulative `alreadyRefunded + req.amountCents <= capture.amountCents` was enforced.
2. **Idempotency key reuse with mutated payload (`src/ledger.ts`):** Checking only `if (this.#captureByKey.has(key))` silently returned the cached `1500c` capture even if a caller mistakenly reused `cap-key-1` for a `2100c` charge. Storing a request fingerprint and throwing `IdempotencyConflictError` prevented silent amount corruption on retries.
