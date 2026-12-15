# Workflow: `/seo reverse <domain>` — Reverse-Engineer Competitor SEO

> **Agents**: Scout (recon & section clustering) → Judge (template & CTA bridge audit) → Chief (moves synthesis)  
> **Toolkit**: `scripts/seo_reverse.py`, `scripts/seo_crawl.py`, `scripts/seo_fetch.py`  
> **Data Tiers**: Tier 0 (`$0` native) + optional Tier 2 (`intel-adapter`: `openseo` | `dataforseo` | `ahrefs` | `semrush`)

---

## Pre-Flight & Budget Governance

1. Load `.agents/growth-context.md` (if present) for `markets`, `icp`, `connected_sources`, and `budget_cap_usd`.
2. **Tier 0 always runs first (`$0`)**: run `python scripts/seo_reverse.py <domain> --fetch --json` (or `--urls-file` from `seo_crawl.py` / sitemaps) to collect observed URL sections, template cues, `robots.txt`, and `llms.txt` signals.
3. **Tier 2 pre-call quote & `$5` cap**: If a Tier 2 `intel-adapter` is attached, compute exact planned API calls and estimated USD/credit cost BEFORE any paid call. Refuse execution above `$5.00` (`budgetCapUsd = 5.0`) unless `--approve-budget` or explicit user approval is recorded.
4. **`unverified` rule**: If no Tier 2 adapter is attached, NEVER invent traffic estimates, keyword counts, referring domains, or brand share. Mark them `unverified` in the normalized report.

---

## Pipeline Steps

### 1. Domain Sizing & Brand vs Non-Brand Split
- **Tier 0 (`observed`)**: Count sitemap/crawled URLs, subdomains, and monthly sitemap velocity (`bmad-plus growth velocity`).
- **Tier 2 / Tier 1 (`observed` or `unverified`)**: Split organic footprint into **Brand** (navigational brand + product-name queries) vs **Non-Brand** (problem, category, comparison, template queries). A high brand share (>60%) signals offline/product/PR moat rather than repeatable non-brand SEO acquisition.

### 2. URL Section Clustering
Run `cluster_urls_by_section(urls, domain)` via `scripts/seo_reverse.py`:
- **Strip locale prefixes** before bucketing (`/en/`, `/fr/`, `/us/`, `/de/`, `/es/`, `/en-us/`, etc.) so localized duplicates do not fragment structural shares.
- **Extract section bucket**:
  - Non-`www` subdomain (`subdomain:docs`, `subdomain:templates`, `subdomain:app`)
  - First path folder (`/templates/`, `/alternatives/`, `/vs/`, `/integrations/`, `/tools/`, `/glossary/`, `/blog/`, `/docs/`, `/pricing/`)
- Compute each section's share of total indexed/discovered URLs and flag candidate programmatic families.

### 3. Section Share Calculation (API Credit Optimization)
When querying a Tier 2 adapter for keyword or traffic share across sections:
- Use the **`limit: 1` + `totalCount` probe** per section URL prefix first (`domain/templates/`, `domain/alternatives/`, `domain/blog/`, `subdomain.*`) before requesting full keyword rows.
- Allocate paid row fetches only to the top 2–3 non-brand sections so total run spend remains safely under `budgetCapUsd = 5.0`.

### 4. Template & CTA Bridge Inspection
Fetch 1–3 representative URLs from each top section (`scripts/seo_reverse.py` / `scripts/seo_parse.py`) and classify:
- **Editorial**: long-form prose, named author, publication/update dates, narrative structure.
- **Programmatic data-driven**: repeatable layout, entity/comparison tables, structured parameters, schema JSON-LD, high URL count per prefix.
- **CTA bridge**: inspect how the template transitions a reader into product conversion (inline widget, interactive preview, contextual banner, sticky CTA, free-tool embed).

### 5. Link Magnets (`one_per_domain`)
If Tier 2 backlink data is connected (otherwise mark `referring_domains` as `unverified`):
- Deduplicate referring domains using **`one_per_domain`** ordered by rank/authority.
- **Exclude** homepage (`/`), redirect URLs (`3xx`), and URL shorteners.
- Group surviving target URLs to reveal the true **Link Magnets** (benchmarks, free calculators, data studies, glossaries, open datasets) driving domain authority.

### 6. Monthly Spike Check (`monthly_searches`)
- Inspect 12-month `monthly_searches` arrays on the competitor's top non-brand keywords (when Tier 2 is connected; `unverified` otherwise).
- Flag **1-month hype spikes** (PR/viral launch anomalies) separately from **durable compounding demand** so you do not build a content roadmap around fleeting spikes.

---

## Output Contract

Deliver a structured report with every claim tagged `observed`, `inferred`, `reported`, or `unverified`:

1. **Normalized Intelligence Summary** (`scripts/seo_reverse.py` schema: `tier0` + `metrics` with explicit `unverified` markers where Tier 2 is absent)
2. **Section Architecture & Share Table** (Section, URL Count, Share %, Archetype: Editorial vs Programmatic, CTA Bridge)
3. **Link Magnets** (Top non-homepage assets via `one_per_domain`, or `unverified`)
4. **Moves to Copy (3–5)** — repeatable, high-leverage plays suited to our stage and ICP
5. **What Won't Copy** — structural moats (legacy brand volume, domain age, proprietary dataset, existing distribution) we should NOT blindly imitate
