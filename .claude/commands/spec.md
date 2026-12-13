Draft an implementation spec BEFORE editing any source files.

For the requested feature or bug fix, output these exact sections:

1. **Scope & Files**: Which files will change, and confirm whether protected files (`src/money.ts`, `src/ledger.ts`) are affected.
2. **Invariants**: Verify integer-cent arithmetic, idempotency key guarantees, and PCI/secret redaction boundaries.
3. **Fintech Edge Cases**:
   - Rounding / remainder cent allocation
   - Network retries & exact duplicate requests
   - Idempotency key reuse with mutated payload (must reject)
   - Cumulative partial refunds vs. total captured amount
4. **Acceptance Criteria**: Concrete test cases to add in `tests/` BEFORE coding.
5. **Escalation Check**: Explicitly state whether changes touch payments, refunds, reconciliation, or PCI scope (requires senior engineer line-level review before merge).
