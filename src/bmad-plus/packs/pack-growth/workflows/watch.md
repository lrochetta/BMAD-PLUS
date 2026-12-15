---
name: watch
description: Monthly competitive snapshot diffing and Launch Radar detection (>= 2 correlated signal categories) with optional handoff to pack-teach for repeatable monitoring.
---

# Competitive Watch & Launch Radar (`watch`)

Read [growth-strategist.md](../growth-strategist.md) and [growth-contract.md](../shared/growth-contract.md). Load `.agents/growth-context.md` and `intake.yaml`.

## Procedure

1. **Capture Current Tier 0 Snapshot (`$0`):**
   - Run `bmad-plus growth recon <target_domain> --json` and save the timestamped snapshot.
   - Locate the previous baseline snapshot for `<target_domain>` (e.g., prior monthly recon JSON).
2. **Deterministic Snapshot Diff:**
   - Run `bmad-plus growth diff <previous_recon.json> <current_recon.json> --json`.
   - Categorize observed deltas into the 7 move categories (`positioning`, `pricing`, `channel`, `product`, `seo_content`, `stack`, `legal_trust`) using `schemas/moves-log.schema.json`.
3. **Launch Radar Evaluation (`>= 2` Correlated Signal Categories):**
   - Evaluate whether observed changes span **`>= 2` distinct signal categories** within the watch window (e.g., new pricing tiers + new H1 positioning, or new ads pixel + programmatic sitemap spike, or new product subdomain + CMP/legal update).
   - Set `launch_radar.triggered = true` only when `correlated_categories_count >= 2` with `observed` backing; single isolated edits remain routine noise (`triggered = false`).
4. **Handoffs (`pack-teach` & `pack-memory`):**
   - **`pack-teach`:** When Launch Radar triggers (`>= 2` correlated signals) or the user wants recurring automated monitoring of the target's pricing/positioning/changelog endpoints, hand off the bounded target endpoints, diff thresholds, and alert postconditions to `pack-teach` so **Moreh** compiles a deterministic, evidence-gated watch procedure (without bypassing auth/CAPTCHAs).
   - **`pack-memory`:** Append dated, `observed` competitor moves to `.agents/memory/` via **Zecher** so future teardowns and landscapes start with historical continuity.

## Delivery

- Updated `moves-log.schema.json` diff output
- Launch Radar status (`triggered: true|false`, correlated signal categories, evidence refs)
- Optional `pack-teach` handoff brief for recurring monitoring.
