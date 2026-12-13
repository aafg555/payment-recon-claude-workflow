# Payment Reconciliation & Ledger — Claude Code Instructions

Zero-dependency Node.js / TypeScript payment ledger and batch settlement reconciler. Built to be directed via Claude Code with strict fintech invariants, PCI/secret context isolation, and line-by-line diff verification.

## Directory Map
- `src/money.ts` — Integer-cent parsing, half-even fee rounding, and largest-remainder allocation (**protected**).
- `src/redact.ts` — Luhn-valid PAN detection and secret redaction for logs, reports, and hooks.
- `src/ledger.ts` — Idempotent `capture` and `refund` ledger with cumulative refund caps (**protected**).
- `src/reconcile.ts` — Device terminal vs. processor settlement batch reconciler.
- `src/cli.ts` — Runnable end-to-end sample reconciliation report.
- `tests/` — Automated unit, edge-case, and hook security tests (`node --test`).
- `.claude/` — Permissions deny rules, `PreToolUse` / `PostToolUse` hooks, and `/spec`, `/review-diff`, `/verify` commands.

## Strict Invariants (Do Not Violate)
1. **Integer cents only:** Never perform currency arithmetic with IEEE-754 floats in ledger, fee, or reconciliation calculations. All monetary fields end in `Cents` and must be validated safe integers.
2. **Mandatory idempotency:** Both `capture()` and `refund()` require a non-empty `idempotencyKey`. Identical `(idempotencyKey + payload)` retries replay the original result (`replayed: true`); reusing an `idempotencyKey` with mutated payload fields MUST throw `IdempotencyConflictError`.
3. **Cumulative refund cap:** Total refunded cents across all partial refunds (`alreadyRefundedCents + amountCents`) MUST never exceed `capturedCents`.
4. **PCI & secret hygiene:** Never read `.env*`, `secrets/`, `fixtures/raw-pci/`, or `.pem`/`.key` files into agent context. Any Luhn-valid 13–19 digit PAN or API secret must be masked via `redactText` / `redactObject` before logging or output.
5. **Node native TS compatibility:** Keep all TypeScript syntax erasable (`import type` for types, explicit `.ts` import extensions, no `enum`, no `namespace`, no constructor parameter properties).

## Protected Files & Senior-Engineer Escalation Boundary
- **Protected files:** `src/money.ts` and `src/ledger.ts`. Do NOT modify rounding direction, idempotency conflict rules, or cumulative refund checks without an explicit written `/spec` and failing test first.
- **Stop and escalate to a senior engineer before merge** if a change alters:
  - Payment capture, refund authorization, or cumulative cap logic
  - Settlement reconciliation matching/discrepancy rules
  - PCI scope, cardholder data masking, authentication, or secret handling

## Ordered Workflow (Do Not Skip Steps)
1. **Spec first (`/spec`):** Break the requirement into scope, invariants, edge cases (rounding, retries, duplicate requests, partial refunds), and acceptance criteria before editing code.
2. **Failing test first:** Write or update a test in `tests/` capturing the edge case and observe it fail.
3. **Minimal diff:** Implement the smallest reversible change cleanly in `src/`.
4. **Verify (`/verify`):** Run `node --test tests/*.test.ts` and `node src/cli.ts`.
5. **Line-by-line review (`/review-diff`):** Inspect `git diff` manually to catch logic errors that unit tests miss.

## Exact CLI Commands
```bash
# Run full test suite (unit + edge cases + hook security tests)
node --test tests/*.test.ts

# Run sample terminal-to-processor reconciliation report
node src/cli.ts

# Direct hook verification check
node .claude/hooks/post-edit-verify.mjs --run
```
