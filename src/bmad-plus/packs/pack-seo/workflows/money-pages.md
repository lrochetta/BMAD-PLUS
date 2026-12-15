# Workflow: `/seo money-pages <domain>` — Commercial BoFU Demand & Conversion Pages

> **Agents**: Chief (prioritization & spec) + Judge (proof, schema & E-E-A-T checks)  
> **Toolkit**: `scripts/seo_reverse.py`, `scripts/seo_parse.py`  
> **Data Tiers**: Tier 0 (`$0` native) + optional Tier 2 (`intel-adapter`: `openseo` | `dataforseo` | `ahrefs` | `semrush`)

---

## Pre-Flight & Budget Governance

1. Load `.agents/growth-context.md` for `product_name`, `category`, `icp`, `markets`, `connected_sources`, and `budget_cap_usd`.
2. **Tier 0 (`$0`)**: Run `python scripts/seo_reverse.py <domain> --fetch --json` to inventory existing commercial sections (`/pricing`, `/vs/`, `/alternatives/`, `/solutions/`, `/use-cases/`) and identify missing BoFU coverage.
3. **Tier 2 pre-call quote & `$5` cap**: If a Tier 2 adapter is connected, quote planned calls for CPC, search volume, and SERP composition before calling; enforce `budgetCapUsd = 5.0`.
4. **`unverified` rule**: Never invent CPC, search volume, or keyword difficulty. When Tier 2 is absent, mark `cpc`, `search_volume`, and `serp_difficulty` as `unverified` and prioritize using verified product/ICP/SERP structure cues.

---

## Pipeline Steps

### 1. Commercial Bottom-of-Funnel (BoFU) Demand Inventory
Map candidate pages across the 4 high-intent money-page patterns:

| Pattern | URL Convention | Buyer State | Mandatory Proof Blocks |
|---|---|---|---|
| **Alternative to X** | `/alternatives/<competitor>` | Actively looking to switch | Migration path, honest trade-offs, comparison table, customer proof |
| **X vs Y** | `/vs/<competitor>` | Shortlisting 2–3 finalists | Side-by-side criteria matrix, pricing clarity, "choose X if / choose Y if" |
| **X Pricing** | `/pricing` & `/<competitor>-pricing` | Evaluating budget & TCO | Transparent tier math, hidden-cost breakdown, calculator or estimator CTA |
| **Category for Persona** | `/solutions/<persona>` or `/<category>-for-<persona>` | Validating domain/role fit | Role-specific workflow, compliance/integration badges, tailored case study |

### 2. Commercial Intent × Page-1 SERP Winnability Prioritization
Score and rank every candidate page using:
- **Commercial intent**: proximity to purchase (pricing/alternative/vs > persona > broad category), informed by Tier 2 CPC when verified (`unverified` otherwise).
- **Page-1 SERP winnability**: inspect top-10 SERP composition (owned vendor pages vs review aggregators vs forum threads vs bloated enterprise guides). Flag SERPs dominated by niche/forum/outdated results as high-winnability quick wins.
- Exclude cannibalizing overlaps with already-ranking URLs discovered in Tier 0.

### 3. Per-Page Build Brief
For each top-ranked money page (top 5–10), produce:
- Target primary query + secondary modifiers
- Required **passage shapes** (one-line verdict, comparison table, transparent pricing block, FAQ)
- **Protected factual claims** (only `observed` or `reported` product capabilities/prices — zero invented competitor flaws)
- **CTA bridge** (primary conversion action + low-friction fallback)
- Target locales from `.agents/growth-context.md` (default 4-language scope when international: `fr`, `en`, `es`, `de`)

---

## Direct Handoffs

1. **Editorial drafting & 4-language localization (`pack-ghostwriter`)**:
   - Hand off each money-page brief + protected facts table to `.agents/skills/pack-ghostwriter/SKILL.md` (`draft` + `localize` + `agent-output-review`), enforcing factual accuracy and zero fabricated competitor claims.
2. **Conversion UX & layout (`pack-design`)**:
   - Hand off comparison matrices, pricing calculators/tables, trust bars, and above-the-fold CTA hierarchy to `.agents/skills/pack-design/SKILL.md` (`design` / `redesign`).
