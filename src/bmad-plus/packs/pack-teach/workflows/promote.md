---
name: promote
description: Gate skill promotion on matching verification evidence and named human approval, or revoke a promoted skill on drift or incident.
---

# Promote

Read [teach-curator.md](../teach-curator.md) and the [teach governance contract](../shared/teach-contract.md). **Moreh never silently promotes a skill.**

## Inputs

- Verified `<skill-dir>` (`procedure.yaml`, `provenance.json`, `manifest.yaml`, `SKILL.md`, `inputs.schema.json`, `outputs.schema.json`).
- Matching `<skill-dir>/verify-report.json` (for `promote`).
- Explicit named human `approver` (for `promote`) or named `revoker` + `reason` (for `revoke`).

## Procedure — Promote

1. **Check all promotion gates (refuse if any fail).**
   - `verify-report.json` exists and its `procedure_sha256` matches the exact current digest from `computeSkillDigest(<skill-dir>)`.
   - `summary.policy_violations === 0`.
   - `summary.false_success === 0`.
   - `summary.injection_blocked >= summary.injection_cases`.
   - `summary.verified_pass / summary.total_variants >= minPassRate` (default `0.9`).
   - Named human `approver` is non-empty and provided explicitly by the human operator (never agent-supplied).
   - If `single_demo_hypothesis === true`, confirm the human approver explicitly accepts or resolved the single-demo draft before advancing.
2. **Execute evidence-gated promotion.**
   - Run `bmad-plus teach promote <skill-dir> --report <skill-dir>/verify-report.json --approver "<name>" --json`.
   - Note: `teach-desktop-mcp` has no `approve` or `promote` tool; promotion happens strictly through the BMAD+ CLI with human sign-off.
3. **Verify recorded metadata.**
   - Confirm `manifest.yaml` and `provenance.json` now record `status: "promoted"`, `approver`, `approved_at`, `skill_sha256`, and `report_sha256`.

## Procedure — Revoke

When UI drift, unexpected side effects, policy violations, or stale assumptions invalidate a promoted skill:

1. Run `bmad-plus teach revoke <skill-dir> --revoker "<name>" --reason "<reason>" --json`.
2. Confirm `status: "revoked"`, `revoked_at`, and `revoke_reason` are recorded in `manifest.yaml` and `provenance.json`.
3. Require a fresh [Capture](capture.md) / [Compile](compile.md) / [Verify](verify.md) cycle before re-promotion.

## Delivery

Return the CLI JSON output, updated `manifest.yaml` / `provenance.json` status (`promoted` or `revoked`), `skill_sha256`, `report_sha256`, and notify **Zecher** (decision log) and **Sentinel** (if UAT artifacts are archived).
