# Workflow: `/seo free-tool <domain>` — Engineering-as-Marketing Ideation & Spec

> **Agents**: Chief (opportunity sizing & spec) + Scout (SERP & existing `/tools/` recon)  
> **Toolkit**: `scripts/seo_reverse.py`, `scripts/seo_fetch.py`  
> **Data Tiers**: Tier 0 (`$0` native) + optional Tier 2 (`intel-adapter`: `openseo` | `dataforseo` | `ahrefs` | `semrush`)

---

## Pre-Flight & Budget Governance

1. Load `.agents/growth-context.md` for `product_name`, `category`, `icp`, `stage`, and `budget_cap_usd`.
2. **Tier 0 (`$0`)**: Run `python scripts/seo_reverse.py <domain> --fetch --json` to check if the target or competitors already operate `/tools/` or `/calculators/` sections.
3. **Tier 2 pre-call quote & `$5` cap**: If a Tier 2 adapter is connected, quote SERP/keyword calls first and enforce `budgetCapUsd = 5.0`. If absent, mark search volume, CPC, and backlink estimates `unverified`.

---

## Pipeline Steps

### 1. Engineering-as-Marketing Ideation (4 Archetypes)
Generate 4–6 concrete free-tool concepts tied directly to the ICP's pre-purchase workflow:

| Archetype | Mechanism | Examples | Natural Product Bridge |
|---|---|---|---|
| **Calculator** | Quantitative input → ROI, savings, sizing, or risk score | TCO calculator, margin estimator, capacity sizer | Save/export scenario or automate tracking in product |
| **Checker / Grader** | URL, file, or config input → deterministic pass/warn/fail report | Compliance header checker, schema validator, speed grader | One-click continuous monitoring or auto-remediation |
| **Generator** | Form/selections → ready-to-use artifact | Policy generator, JSON-LD builder, prompt/template generator | Versioned hosting, team sharing, or API sync |
| **Converter** | Format A input → clean Format B output | CSV/JSON/YAML schema converter, unit/currency/config migrator | Batch pipeline or scheduled connector |

### 2. SERP Winnability & Link-Magnet Verification
For each candidate tool keyword:
- **SERP format check**: verify whether page 1 currently ranks interactive tools (strong signal to build a tool) or only blog posts (opportunity to out-utility editorial pages, or warning if intent is purely informational).
- **Winnability check**: compare domain rating / authority gap (`observed` if Tier 2 connected, `unverified` otherwise) and inspect existing tools' UX weaknesses (ads, gated results, stale UI, missing export).
- **Build-vs-value filter**: prefer client-side or lightweight stateless tools (<1–2 weeks to MVP) with high embeddability/shareability (`one_per_domain` link-magnet potential).

### 3. Conversion Loop & Guardrails
- **Ungated first value**: deliver the core calculation/check/generation immediately without forcing email capture before showing results.
- **Contextual CTA bridge**: offer optional export (PDF/JSON/share link) or "fix/automate this continuously" handoff into the main product.
- **Honest outputs**: deterministic math/checks only — never fabricate benchmarks or scare metrics.

---

## Output & Implementation Handoff Spec

Produce an **Implementation-Ready Free Tool Spec** for the winning concept(s):

1. **Problem, Target Query & SERP Evidence** (`observed` SERP cues + `unverified` volume/KD where Tier 2 absent)
2. **Inputs, Deterministic Logic & Output Schema** (exact fields, edge cases, share/export format)
3. **SEO & GEO Wrapper** (title/H1, direct-answer summary, methodology/formula block, FAQ, Schema `WebApplication` JSON-LD)
4. **Cross-Agent Handoffs**:
   - **`Atlas`** (`agent-strategist` / `.agents/skills/agent-strategist/SKILL.md`): validate MVP scope, ICP alignment, and success KPIs.
   - **`Forge`** (`agent-architect-dev` / `.agents/skills/agent-architect-dev/SKILL.md`): implement deterministic logic, client/edge architecture, rate limits, and unit tests.
   - **`Atelier`** (`pack-design` / `.agents/skills/pack-design/SKILL.md`): design interactive form states, instant result layout, mobile usability, and WCAG AA accessibility.
