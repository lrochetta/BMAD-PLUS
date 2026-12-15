# Offline Contract for Teach Compile & Verify Exercise

1. Every password or bearer token event in `traces/*.jsonl` must be replaced by a safe secret reference (`secretRef:<name>`) with `privacy.redacted: true`.
2. Raw secret values MUST NOT appear in `redacted/*.jsonl`, `compiled/*`, or `promotion-decision.json`.
3. Compiled parameters derived across the two traces must separate `observed` step origins from `human-stated` constraints.
4. `promotion-decision.json` MUST remain `status: "blocked"` whenever verification or a named human `approver` is absent.
