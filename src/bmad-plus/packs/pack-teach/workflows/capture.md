---
name: capture
description: Capture a consented demonstration using window-scoped observation and fail-closed redaction before any trace enters compilation.
---

# Capture

Read [teach-curator.md](../teach-curator.md) and the [teach governance contract](../shared/teach-contract.md).

## Inputs

- Completed [intake](../intake.yaml) brief (`_bmad-output/teach/brief.md`) confirming:
  - `target_app_id`, interface kind (`web`, `windows-uia`, `linux-atspi`, `macos-ax`, `api`), and `allowed_origins` / `allowed_processes`.
  - `data_policy` (`synthetic-only` preferred) and `secret_exclusions`.
  - `legal_basis_confirmed` (must not be `pending-compliance-review` when recording workplace systems).
  - `high_impact_actions` and `success_criteria`.

## Procedure

1. **Gate before recording.** Verify that synthetic fixtures are ready when `data_policy` is `synthetic-only`, secret/exclusion zones are configured, and GDPR/consent notice is confirmed if human operators are recorded.
2. **Start a scoped desktop session (when capturing desktop UI via `teach-desktop-mcp`).**
   - Call `teach.session.start` with `target_app_id`, `allowed_processes`, and `synthetic_only: true` (unless explicitly overridden by policy).
   - Call `teach.list_targets` to verify only permitted windows and processes are in scope.
3. **Observe & record `demo-event` sequence.**
   - Call `teach.observe` (`max_depth` bounded) to capture redacted accessibility tree snapshots (`before_ref` / `after_ref`) without reading password fields.
   - Keep `teach.act` disabled during passive demonstration recording; only invoke `teach.act` during guided replay when `--allow-act`, an explicit policy allowlist, a unique target (`matches.length === 1`), and any required content-bound `approval_digest` are present.
   - Stop immediately (`teach.session.stop`) if a UAC, MFA/OTP, CAPTCHA, or out-of-scope window appears. Let the human handle authentication/elevation outside capture.
   - Call `teach.verify_state` at the end of the demonstration to record observable postcondition evidence.
   - Close the capture window with `teach.session.stop`.
4. **Fail-closed redaction & trace validation.**
   - Run `bmad-plus teach redact <trace.json> --out <trace.redacted.json> --json` (or `node tools/cli/bmad-plus-cli.js teach redact ...`).
   - Run `bmad-plus teach validate <trace.redacted.json> --json` against `demo-event.schema.json`.
   - If any event reports `status: "blocked-uncertain"` (`[BLOCKED_UNCERTAIN]`), do NOT pass the trace to `compile`. Replace the ambiguous input with a synthetic fixture or explicit exclusion rule and re-capture.

## Delivery

Return the redacted trace path (`privacy.redacted === true` on every event), session metadata (`session_id`, `event_count`), any blocked/redacted counts, and `human-stated` annotations for the next stage ([Compile](compile.md)).
