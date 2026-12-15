---
name: council
description: Convene a 7-lens clean-room strategic council (6 archetypes plus 1 mandatory designated dissenter) orchestrated via bmad-plus-swarm with explicit simulation disclosure.
---

# Clean-Room Strategic Council (`council`)

Read [growth-strategist.md](../growth-strategist.md) and [growth-contract.md](../shared/growth-contract.md). Load the `bmad-plus-swarm` skill before executing.

## Clean-Room & Anti-Impersonation Rule

- **NEVER impersonate living people** (founders, investors, authors, or real customers).
- **Mandatory simulation disclosure:** Every council tally and report MUST carry the `bmad-plus-swarm` simulation disclosure on line 1 stating that these are simulated analytical lenses, not empirical customer or executive validation.

## The 7 Strategic Lenses (`jury` kind)

Run as a 7-unit `jury` in `bmad-plus-swarm`:

1. **`distribution-architect`** — Evaluates channel mechanics, acquisition loops, CAC ceiling, and platform dependency.
2. **`positioning-editor`** — Evaluates category framing, ICP sharpness, messaging differentiation, and proof credibility.
3. **`unit-economics-cfo`** — Evaluates pricing power, gross margin, payback period, and capacity-vs-return tradeoffs.
4. **`buyer-skeptic`** — Evaluates switching friction, buyer inertia, internal objections, and why the ICP would ignore or reject the offer.
5. **`plg-product-operator`** — Evaluates time-to-value, activation friction, retention hooks, and operational feasibility.
6. **`compliance-risk-counsel`** — Evaluates GDPR/ePrivacy, EU AI Act, sector regulations (`pack-shield`), and reputational risks.
7. **`designated-dissenter`** *(mandatory)* — Adversarial steelman lens tasked exclusively with exposing hidden `unverified` assumptions, single-point failures, and why the consensus plan could fail.

## Procedure

1. **Assemble Context Pack:** Provide the draft strategy (`gtm-plan`, `offer-and-funnel`, or `teardown` synthesis) and `.agents/growth-context.md` with provenance tags intact so jurors do not treat `unverified` estimates as facts.
2. **Orchestrate via `bmad-plus-swarm`:**
   - Initialize a 7-unit `jury` (`bmad-plus swarm init --definition ... --context strategy=... --json`).
   - Render briefs (`bmad-plus swarm briefs`), launch the 7 sub-agents (within `swarm.budget`, default 26), validate JSON answers (`bmad-plus swarm check`), and aggregate via `bmad-plus swarm tally`.
3. **Synthesize & Escalate:**
   - Present the tally with the simulation disclosure first, highlighting convergence points and the **`designated-dissenter`** objections.
   - Route unresolved blocking risks to `bmad-plus-challenge` before committing resources, and persist final decisions via `pack-memory` (Zecher).

## Delivery

- Swarm `tally.md` (with simulation disclosure on line 1)
- Synthesis of consensus recommendations, mandatory dissenter challenges, and open decisions to settle before execution.
