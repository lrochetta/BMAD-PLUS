# Workflow: `/seo gap <site> <competitors...>` — Competitor & Buyer-Question Gap Clustering

> **Agents**: Chief (clustering & build queue) + Scout (sitemap/section diff)  
> **Toolkit**: `scripts/seo_reverse.py`, `scripts/seo_crawl.py`  
> **Data Tiers**: Tier 0 (`$0` native) + optional Tier 2 (`intel-adapter`: `openseo` | `dataforseo` | `ahrefs` | `semrush`)

---

## Pre-Flight & Budget Governance

1. Load `.agents/growth-context.md` for `markets`, `icp`, `connected_sources`, and `budget_cap_usd`.
2. **Tier 0 (`$0`)**: Run `python scripts/seo_reverse.py` across `<site>` and each `<competitor>` URL/sitemap list to build a structural section diff before spending any API credit.
3. **Tier 2 pre-call quote & `$5` cap**: If a Tier 2 adapter is connected, compute exact call count and USD/credit estimate across `<site>` + `<competitors...>`; refuse execution above `$5.00` (`budgetCapUsd = 5.0`) unless `--approve-budget` is granted.
4. **`unverified` rule**: Without Tier 2, NEVER invent search volumes, keyword difficulties, or traffic gaps. Deliver structural/topic gaps from Tier 0 and mark volume/KD fields `unverified`.

---

## Pipeline Steps

### 1. Structural Section Gap (Tier 0)
Run `cluster_urls_by_section` on `<site>` vs each `<competitor>`:
- Strip locale prefixes (`/en/`, `/fr/`, `/us/`, `/de/`, `/es/`, etc.).
- Compare section presence and URL counts across `/vs/`, `/alternatives/`, `/templates/`, `/integrations/`, `/tools/`, `/glossary/`, `/blog/`, and subdomains.
- Flag **whole missing families** (e.g., competitor has 45 `/integrations/` pages and `<site>` has 0).

### 2. Keyword & Buyer-Question Gap Extraction (Tier 2 if connected)
- Collect non-brand keywords where `>= 1` competitor ranks top 20 and `<site>` is absent or >20 (`unverified` if Tier 2 absent).
- Extract **buyer-question modifiers** (`how to`, `best`, `vs`, `alternative`, `pricing`, `template`, `calculator`, `checklist`) aligned with the ICP.

### 3. Monthly Spike & Anomaly Check (`monthly_searches`)
- Inspect the 12-month `monthly_searches` series for top gap clusters (when Tier 2 is connected; `unverified` otherwise).
- Separate **1-month search volume anomalies** (event/news spikes) from **steady or growing baseline demand** so editorial effort targets compounding queries.

### 4. Cluster into Buildable Page Families
Group raw keywords/topics by shared SERP intent (1 cluster = 1 canonical URL or 1 programmatic template) and explicitly separate into two tracks:

| Track | Criteria | Execution Model |
|---|---|---|
| **Quick Editorial Wins** | High-intent standalone guides, comparisons, buyer-question posts, or listicles (1–15 pages) | Individual briefs → `pack-ghostwriter` + `pack-design` |
| **Programmatic Families** | Repeatable entity/parameter matrices (`/integrations/<x>`, `/templates/<y>`, `/alternatives/<z>`) | Shared template + data schema + unique value per row → `Forge` + `Atelier` |

### 5. Prioritized Build Queue
Rank every cluster by:
1. Commercial proximity to `<site>`'s core product
2. Verified winnability (or Tier 0 structural gap strength when volume/KD is `unverified`)
3. Reuse/compounding potential (internal linking + GEO liftability)

Output a numbered backlog table with `Cluster`, `Track` (`editorial` | `programmatic`), `Target URL Pattern`, `Competitors Covering`, `Volume/Trend` (`observed` or `unverified`), and `Next Agent Handoff`.
