# Workflow: `/seo reverse-geo <domain>` — Reverse-Engineer AI Search & Citation Footprint

> **Agents**: Judge (GEO Analyst + Schema Master) → Chief (citation & handoff plan)  
> **Toolkit**: `scripts/seo_reverse.py`, `scripts/seo_fetch.py`, `ref/geo-signals.md`  
> **Data Tiers**: Tier 0 (`$0` native) + optional Tier 2 (`intel-adapter`: `ai-visibility`, `dataforseo`, `openseo`)

---

## Pre-Flight & Budget Governance

1. Load `.agents/growth-context.md` and `ref/geo-signals.md`.
2. **Tier 0 (`$0`)**: Run `python scripts/seo_reverse.py <url_or_domain> --fetch --json` to audit `robots.txt` AI crawler directives, `/llms.txt`, JSON-LD schemas, and on-page passage liftability.
3. **Tier 2 pre-call quote & `$5` cap**: Before querying `ai-visibility` or SERP `ai_overview_reference` endpoints, compute planned call count and estimated cost; block if `> $5.00` (`budgetCapUsd = 5.0`) without `--approve-budget`.
4. **`unverified` rule**: Never fabricate AI Overview citation percentages, ChatGPT/Perplexity mention shares, or traffic numbers when no Tier 2 connector is present — mark `ai_overview_citations` and unmeasured platform shares as `unverified`.

---

## Pipeline Steps

### 1. Google AI Overview Citation Ratio vs Organic
- **Tier 2 (`observed` or `unverified`)**: Query target/competitor keywords filtering `resultTypes: ["ai_overview_reference"]` vs organic top-10 rankings.
- Compare **citation overlap** (pages cited in AI Overviews that sit below rank #5 organically vs pages ranking top-3 without citation) to identify where passage structure beats pure authority.

### 2. Passage-Shape Taxonomy
Classify cited passages (or top target pages under Tier 0) across the 5 extractable passage shapes:

| Passage Shape | Recognition Pattern | Best For |
|---|---|---|
| **Best-for lists** | Bullet/numbered shortlist mapping options to personas/use cases | Category & tool discovery prompts |
| **One-line definition** | `"<Entity> is..."` / `"<Term> refers to..."` in first 40–60 words | Definitional & "what is" prompts |
| **Numbered steps** | Ordered `ol` or sequential `H2/H3` steps with concrete actions | How-to & implementation prompts |
| **Pricing block** | Explicit tier names, unit pricing, limits, and free-tier boundaries | Cost & packaging prompts |
| **Comparison table** | `<table>` with clear row/column criteria and explicit verdicts | "X vs Y" & alternative prompts |

### 3. Liftability Audit (Tier 0 via `scripts/seo_reverse.py`)
Run `inspect_page_geo_signals(html, url, robots_txt, llms_txt)` on key target and competitor pages:
- **Direct answer first**: verify whether the lead paragraph answers the core query cleanly in the opening 40–75 words without preamble.
- **Freshness & authorship**: verify visible `published_date` / `updated_date` and `named_author` (HTML byline or JSON-LD `Person`).
- **Structural blocks**: verify FAQ blocks, `<table>` comparisons, and structured lists.
- **Crawler & `llms.txt` parity check**:
  - Check `robots.txt` rules for `GPTBot`, `ClaudeBot`, `PerplexityBot`, `OAI-SearchBot`, `Google-Extended`.
  - Verify `/llms.txt` (and `/llms-full.txt` if present) accurately mirrors live HTML/Markdown headings and canonical product facts (flag stale or contradictory `llms.txt` entries).

### 4. Unbranded Buyer Prompt Probes
Design 5–10 **unbranded** buyer-intent prompts reflecting the ICP's real shortlist workflow (e.g., *"best <category> for <persona> under <constraint>"*, *"<category> pricing comparison"*, *"how to <job-to-be-done>"*):
- Record which domains and passage shapes are cited (when `ai-visibility` or live search evidence is provided; otherwise mark probe outcomes `unverified` and deliver the exact probe matrix for manual/API execution).

### 5. Citation Placement Plan (Owned vs 3rd-Party)
Split recommendations into two concrete queues:
- **Owned pages**: exact pages to retrofit with direct-answer leads, comparison tables, pricing blocks, updated timestamps, named authors, Schema JSON-LD, and `/llms.txt` updates.
- **3rd-party cited pages**: external comparison articles, documentation hubs, review directories, and community threads already cited for the target buyer prompts where presence/accuracy updates earn third-party citations.

---

## Handoffs

- **Copy & passage shaping**: Route owned-page rewrites and direct-answer blocks to **`pack-ghostwriter`** (`.agents/skills/pack-ghostwriter/SKILL.md`), passing the protected facts list and target passage shape.
- **Tables, pricing & comparison UX**: Route comparison tables, pricing blocks, and scannable layout components to **`pack-design`** (`.agents/skills/pack-design/SKILL.md`).
