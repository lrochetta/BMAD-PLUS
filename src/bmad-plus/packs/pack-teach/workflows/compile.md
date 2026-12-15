---
name: compile
description: Compile 1..N redacted demonstration traces into a bounded closed-DSL procedure, provenance record, SOP Markdown, and UAT spec.
---

# Compile

Read [teach-curator.md](../teach-curator.md) and the [teach governance contract](../shared/teach-contract.md).

## Inputs

- One or more redacted demonstration traces (`privacy.redacted === true` on every event, validated against `demo-event.schema.json`).
- Intake brief (`_bmad-output/teach/brief.md`) providing `human-stated` constraints: `allowed_origins`, `high_impact_actions`, and `success_criteria`.

## Procedure

1. **Verify redaction precondition.** Refuse compilation if any trace contains an unredacted event (`privacy.redacted !== true`) or unresolved `[BLOCKED_UNCERTAIN]` payload without an explicit synthetic replacement.
2. **Compile traces into a closed-DSL skill package.**
   - Run `bmad-plus teach compile <trace1.redacted.json> [<trace2.redacted.json> ...] --out <skill-dir> --json` (or via `node tools/cli/bmad-plus-cli.js teach compile ...`).
   - Confirm the output emits `procedure.yaml`, `provenance.json`, `inputs.schema.json`, `outputs.schema.json`, `manifest.yaml`, and `SKILL.md` using only `CLOSED_ACTIONS` (`navigate`, `locate`, `fill`, `invoke`, `wait`, `branch`, `approve`, `assert`, `stop`), bounded `limits.max_steps` (`1..100`) and `limits.timeout_ms` (`100..300000`), and at least one `assert` step before `SUCCEEDED`.
3. **Apply single-demo & provenance discipline.**
   - If compiled from **1 trace**, verify `single_demo_hypothesis: true` and `status: "draft"`. Do not treat single-demo literals as verified generalizations; record tentative variables as `model-hypothesis`.
   - If compiled from **>= 2 traces**, confirm differing observed inputs are parameterized as `${inputs.<name>}` and tag invariant steps as `observed`.
   - Ensure every high-impact step from the brief carries `high_impact: true` (or `action: "approve"`) and `provenance_source: "human-stated"`.
4. **Validate compiled artifacts.**
   - Run `bmad-plus teach validate <skill-dir>/procedure.yaml --json` (and validate `provenance.json`).
5. **Quick-win SOP & UAT export.**
   - When `export_sop_uat` is enabled (default `true`), verify the compiler's `renderSopMarkdown(procedure, provenance)` output (`SOP.md`) and `buildUatSpecFromProcedure(procedure)` output (`uat-spec.json`, schema `bmad-plus/uat-spec/2`).
   - Validate and optionally build an interactive human acceptance page with `bmad-plus uat validate <skill-dir>/uat-spec.json` and `bmad-plus uat build <skill-dir>/uat-spec.json` so a human tester can verify the workflow immediately without autonomous execution.

## Delivery

Return the generated `<skill-dir>` files, single-demo vs. multi-demo status (`draft` vs. `candidate`), provenance breakdown (`human-stated`, `observed`, `model-hypothesis`), and the exported SOP / `bmad-plus uat` artifacts ready for [Verify](verify.md).
