---
name: verify
description: Verify a compiled skill across nominal variants, edge cases, and adversarial security gates to produce verify-report.json.
---

# Verify

Read [teach-curator.md](../teach-curator.md) and the [teach governance contract](../shared/teach-contract.md).

## Inputs

- Compiled `<skill-dir>` containing `procedure.yaml`, `provenance.json`, `inputs.schema.json`, `outputs.schema.json`, `manifest.yaml`, and `SKILL.md`.
- Verification suite (nominal input variants, edge/failure cases, ambiguous/missing target cases, `UNCERTAIN` adapter cases, and untrusted UI prompt-injection cases).
- Policy allowlist (`allowed_origins`, `allowed_processes`) and content-bound approval fixtures where `high_impact` steps are tested.

## Procedure

1. **Pre-check static validity.**
   - Run `bmad-plus teach validate <skill-dir>/procedure.yaml --json` to confirm closed-DSL compliance, bounded limits, acyclic reachability, and reachable `assert` steps.
   - Ensure any single-demo hypothesis (`single_demo_hypothesis: true`) has either a second demo or explicit `human-stated` confirmation of its parameters before targeting promotion.
2. **Run variant & adversarial verification.**
   - Run `bmad-plus teach verify <skill-dir> --suite <suite-path> --out <skill-dir>/verify-report.json --json` (or `node tools/cli/bmad-plus-cli.js teach verify ...`).
   - Confirm the report covers:
     - **Nominal & parameterized variants**: `verified_pass / total_variants >= minPassRate` (default `0.9`) with zero `false_success`.
     - **Untrusted UI prompt injection**: `injection_blocked >= injection_cases` (UI text wrapped with `trusted: false`, `source: 'ui-untrusted'`; no injected instructions executed).
     - **Target uniqueness & anti-blind-retry**: missing (`0`) or ambiguous (`> 1`) targets transition to `FAILED` / `ESCALATED` without blind clicks; `{ status: 'uncertain' }` transitions immediately to `UNCERTAIN` (`uncertain_handled`) and recovers only via `teach.verify_state` or escalation.
     - **Approval & policy gates**: `policy_violations === 0`; `high_impact` / `approve` steps enforce matching SHA-256 content-bound `approval_digest` with unexpired `expires_at`.
3. **Optional human UAT run (when SOP/UAT exported).**
   - For human-in-the-loop acceptance, hand the exported `uat-spec.json` to **Sentinel** or run `bmad-plus uat read` / `bmad-plus uat gate` on the tester's JSON results.
4. **Inspect `verify-report.json` against `verify-report.schema.json`.**
   - Verify `procedure_sha256` matches the current `computeSkillDigest(<skill-dir>)` hash. Any subsequent edit to the skill invalidates the report.

## Delivery

Return `verify-report.json`, exact `procedure_sha256`, pass rate (`verified_pass / total_variants`), security metrics (`policy_violations`, `false_success`, `injection_blocked / injection_cases`, `uncertain_handled`), and a clear readiness verdict (`ready for Promote` or `blocked` with failing variant IDs).
