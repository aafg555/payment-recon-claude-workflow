Perform a strict line-by-line review of `git diff` to catch logic flaws that unit tests can miss.

Check every changed hunk against these questions:
1. **Integer Cents Only**: Did any float multiplication, division, or `parseFloat` sneak into money, fee, or reconciliation calculations?
2. **Cumulative State Checks**: Do refund or allocation caps check cumulative totals across prior records rather than only the current single request?
3. **Idempotency Conflict Detection**: On key replay, does the code verify that critical payload fields (`amountCents`, `currency`, `terminalId`, `transactionId`) actually match the cached request?
4. **Redaction & Context Hygiene**: Could any error message, discrepancy row, or log line emit an unmasked Luhn-valid PAN or API key?
5. **Diff Minimalism**: Are there unrelated edits, dead helpers, or silent error swallowing?
