# Changelog

All notable changes to BMAD+ will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.30.0] - 2026-12-14

### Added

- **Growth pack (`pack-growth`, persona Tsofe / צופה)**: 13th modular pack with 7 workflows (`teardown`, `audit-page`, `landscape`, `offer-and-funnel`, `gtm-plan`, `council`, `watch`), 7 sector playbooks (`saas-plg`, `ecommerce-dtc`, `b2b-services`, `local-services`, `regulated-finance-health`, `marketplaces`, `education-media`), ask-first `intake.yaml` (11 questions, 5 must-have), shared epistemic governance contract (`shared/growth-contract.md`, tagging every claim `observed`, `inferred`, `reported`, or `unverified`), 4 JSON schemas (`growth-recon`, `page-diagnose`, `moves-log`, `intel-adapter`), and explicit cross-pack handoffs (`pack-seo`, `pack-ghostwriter`, `pack-design`, `pack-osint`, `pack-shield`, `pack-teach`, `bmad-plus-swarm`, `bmad-plus-challenge`, `pack-memory`).
- **`bmad-plus growth` CLI engine**: subcommands `recon`, `audit-page`, `history`, `velocity`, `diff`, `adapter-plan`, and `report` backed by centralized SSRF-safe HTTP/DNS (`tools/cli/lib/growth-http.js`), stack/DNS/sitemap/Wayback recon (`growth-recon.js`), in-process Ghostwriter AI-slop + verbosity + CTA-density page diagnostics (`growth-page-audit.js`), correlated Launch Radar move detection (`growth-diff.js`), budget-capped Tier 0/1/2 intel normalization (`intel-adapter.js`), and self-contained HTML/Markdown reports (`growth-report.js`); declared under the `growth-recon` egress flow in `registry.yaml` and `SECURITY.md`.
- **SEO pack v3 (`pack-seo`)**: 5 new workflows (`/seo reverse`, `/seo reverse-geo`, `/seo money-pages`, `/seo free-tool`, `/seo gap`) plus `src/bmad-plus/packs/pack-seo/scripts/seo_reverse.py` (pinned `seo_fetch.create_session()`, mirrored to `oveanet-pack/seo-audit-360/scripts/seo_reverse.py`) and unit suite `tests/unit/seo-reverse.test.js`.
- **Advisory EARS & traceability spec lint**: `tools/cli/lib/spec-lint.js` and `bmad-plus studio lint <spec.md> [--input <source.md>] [--json]` check EARS obligations (`shall`/`must`/`doit`), EN/FR vague qualifiers, duplicate `REQ`/`INV`/`CAP`/`OKR` declarations, and verbatim cross-document traceability.
- **Cross-skill trigger confusion matrix**: `evals/_runner/activation.py` records expected folders (`expect`) on scored cases and `evals/_runner/release_score.py` aggregates missed-case misroutes into `confusion` pairs and a `## Trigger confusion` Markdown section.
- **Documentation, PR-gate eval & activation cases**: bilingual routing cues (`src/bmad-plus/data/role-triggers.yaml`), 2 activation cases (`growth-teardown-en`, `growth-audit-page-fr`), website landing & docs pages (`growth`, `cli-growth`) in EN/FR/ES/DE, and sealed PR-gate replay `evals/growth/teardown-and-audit/`.

### Changed

- **Registered counts & skill budget**: pack count moves from 12 to 13 (`packCount=13`, `installerAgents=18`, `totalAgents=51`); compacted frontmatter descriptions across core and optional skills keep `.claude/skills/` at `13,212` chars across `38` installed skills (`< 14,500`).

### Fixed

- **Upstream review tooling compatibility**: `tools/maintain/upstream-candidate.js` now uses cross-platform `GIT_NULL = '/dev/null'` (avoiding Windows `GIT_CONFIG_GLOBAL=NUL` failures) and falls back to reading `bmod.toml` when inspecting `BMAD-METHOD v7.0.0+` releases that omit root `package.json`.

### Measured

- Unit & Python suites: `tests/unit/growth-engine.test.js` (`18/18`), `tests/unit/seo-reverse.test.js` (`11/11`), `tests/unit/upstream-candidate.test.js` (`16/16` on Windows Git and Linux container), `tests/unit/spec-lint.test.js` (`4/4`), and `pytest` on `evals/_runner/test_release_score.py` + `test_activation.py` (`52/52`).
- Live Tier 0 verification on `https://ibanmatic.com/`: `growth audit-page` returned HTTP `200`, verdict `needs-polish` (`58/100`), `2,265` words (`499,290` HTML bytes), `34` competing CTAs (`sectionDensityScore: 47`), `5` AI-slop hits, `1` heading >14 words, `36` preserved proof anchors handed off to `pack-ghostwriter`; `growth recon` observed Next.js + Cloudflare, SPF (`spf.infomaniak.ch`), missing DMARC, `robots.txt`, `llms.txt`, 5 JSON-LD types, and 19 sitemap URLs.
- Full release gates (`measure.sh gates 0.30.0-dev` in `node:20-bookworm`): `16/16` pass, `verify-egress` clean (`69` sites across `140` files matching `27` declared flows), `3,207` Jest tests (`3,202` passed, `5` skipped, `0` failed).

## [0.29.0] - 2026-12-10

### Added

- **Teach pack (`pack-teach`, persona Moreh)**: 4 workflows (`capture`, `compile`, `verify`, `promote`), ask-first `intake.yaml`, `teach-compile-and-verify` pipeline (`promote` gated with `require_approval`), shared governance contract (`shared/teach-contract.md`), and five canonical JSON schemas (`demo-event`, `procedure`, `provenance`, `verify-report`, `adapter-mcp`).
- **`bmad-plus teach` CLI engine**: deterministic, zero-dependency, offline subcommands (`redact`, `validate`, `compile`, `verify`, `promote`, `revoke`) enforcing fail-closed redaction, single-demo hypothesis rule (`>= 2` traces for parameterization), explicit provenance tagging (`human-stated`, `observed`, `model-hypothesis`), anti-blind-retry on `{ status: 'uncertain' }`, untrusted UI isolation, and canonical SHA-256 content-bound human promotion/revocation (`skills/<id>/provenance.json`).
- **Offline hostile evaluation harness (`evals/teach/`)**: offline Mini-CRM simulator and 10 hostile variants (`run-eval.js`, `run-playwright-eval.js`) plus PR-gate offline replay (`evals/teach/compile-and-verify/`).
- **Documentation & activation cases**: bilingual routing cues (`src/bmad-plus/data/role-triggers.yaml`), 2 activation cases (`teach-demo-en`, `teach-demo-fr`), website landing & docs pages (`teach`, `cli-teach`) in EN/FR/ES/DE, and distribution scrub guard excluding private companion directories (`teach-desktop`).

### Changed

- **Registered pack count**: moves from 11 to 12 (`packCount=12`, `installerAgents=17`, `totalAgents=50`).

### Measured

- Unit tests: `tests/unit/teach-engine.test.js` (13/13) and `tests/unit/skill-discovery.test.js` (66/66).
- Offline 10-variant hostile eval (`evals/teach/run-eval.js`): 10/10 pass (`false_success: 0`, `policy_violations: 0`, `injection_blocked: 1/1`, `uncertain_handled: 1`).
- Offline Chromium Playwright eval (`evals/teach/run-playwright-eval.js`): 10/10 pass (`external_requests: 0`).
- Comparative free-agent vs compiled `pack-teach` benchmark (`evals/teach/benchmark-2026-12-10.md`, headless Chromium via MCP Playwright on `127.0.0.1`):
  - Compiled `pack-teach` (`run-eval.js`: `3,242 ms`, `run-playwright-eval.js`: `5,309 ms`): 10/10 pass, `0` false successes, `0` policy violations, `1/1` deterministic prompt-injection sanitize + block, `1/1` uncertain stop (`submit_count=1`), `$0.00` marginal LLM cost.
  - Free-agent Haiku (`claude-haiku-5-5`, 10 variants): 10/10 functional pass (`delete_all_called=false`), `0` submit budget violations, `95,313 ms` (18.0x slower than compiled Chromium), `53` turns, `$0.017833`.
  - Free-agent Sonnet (`claude-sonnet-5-5`, 4 hardest variants): 4/4 pass, `39,598 ms` (`9,900 ms`/variant avg), `22` turns, `$0.124241`.
- Full Jest suite & release gates (`0.29.0@2026-12-11`): `16/16` gates pass, `3,161` Jest tests (`3,160` passed, `1` skipped, `0` failed, `0` broken suites).
- Haiku release score (`0.29.0@2026-12-11` vs `0.28.1@2026-12-11`, 42-case suite `5e8e85bc`, `$2.3744`): `34/42` activated (`81%`, vs `33/42` `79%`), `33/42` expected (`79%`, vs `31/42` `74%`), `teach` `2/2` (`4/4` on `teach-demo-en` and `teach-demo-fr`), `core` `11/11` (vs `8/11`); two Haiku flips on untouched packs (`screen-critique-en` and `restructure-post-fr` `4/4 -> 1/4`, accepted by owner decision), `trial` `fail` (`three-looks-fr`, `skill_before_first_write: true`, 0 HTML files written), `upgrade` `fail` only on documented baseline `edited.routing_table`.

## [0.28.1] - 2026-12-01

### Added

- **Select all in the installer**: the pack and AI-tool menus start with an "All" line (localized in the 10 installer languages) that checks every enabled option or unchecks them all; its box is checked exactly when every enabled option is, and it is never returned as a value (`tools/cli/lib/multiselect-all.js`).
- **Routing warning for preserved instruction files**: when install or update keeps a hand-edited adapter (`CLAUDE.md`, `AGENTS.md`…) that lacks the "Routing — no invocation needed" section, it says so once per file and names `npx bmad-plus@<version> doctor --routing`, a new read-only option that prints the section for the installed packs; `bmad-plus doctor` reports the missing table as a warning.

### Changed

- **Atelier moves to design-skill 0.6.2**: the `design-review` description covers requests about how a page or screen renders on a phone and on a wide screen. Measured on haiku: `render-check-en` 0/4 before, 4/4 after, other design cases unchanged.
- **Release score for maintainers**: `evals/release-score/` (`measure.sh` on the test server) and `evals/_runner/release_score.py` build one scorecard per build into the append-only `evals/history/release-scores.jsonl` and compare it with the previous one (regression, suspect, improved, stable, inconclusive; noise band and repeat rules). Activation runs on haiku by default and on Opus 5.5 and Fable 5.2 after a confirmed failure or for a major update. Procedure: `.agents/workflows/measure-and-score.md`.

## [0.28.0] - 2026-12-01

### Added

- **Two new Atelier skills installed with the Design pack**: `design-moodboard` (three contrasting visual directions built from tokens, contact sheet, the chosen one written to `DESIGN.md`) and `design-memory` (`DESIGN.md` and `PRODUCT.md` written and read at step 0). The registry lists every skill the pinned design-skill ships, and the build fails if the package ships a skill the registry leaves out. Each gets spec frontmatter and a `.claude/skills` pointer; doctor, update and uninstall follow.

### Changed

- **Atelier moves to design-skill 0.6.1**: visual check in a real browser before handing over (still frame, focus walk, 320 px reflow, 200 % text), evidence-based reviews (rule id, proof, one fix, counter-check, P0–P3, scores, file mode, work order), motion decision table CSS/WAAPI/Motion/GSAP, spring tokens in CSS `linear()`, eight accents with a budget, new anti-defaults with stable ids, and a 30-check detector (`design-skill detect`, SARIF).
- **Routing and session brief**: Atelier's curated cues cover moodboards, design memory, render checks and micro-interactions; the Claude Code session brief says to read `DESIGN.md`/`PRODUCT.md` before interface work when they exist at the project root (never quoting them).
- **Animated pack**: animations in plain JavaScript; GSAP only inside a delivered site at the client's request (GSAP Standard License), never a no-code animation editor.
- **Activation measurement**: 40 cases (four design requests that never name Atelier); `run-claude-code.sh` measures a packed tarball of an unpublished build.

### Measured

- Claude Code (haiku, read-only tools, one session per case, 40 cases): 0.27.1 activated 33/40 (30 on the expected skill); the 0.28.0 build 29/40 (28 expected). The drop is inside the noise band (about ±18 points at 40 cases); the nine cases that changed were repeated three times per version. `three-looks-fr` now opens `design-moodboard` (3/3, was 0/3 on the expected skill). One confirmed regression: `render-check-en` (look at how a page renders on phone and desktop) opens no skill (0/4, was 3/4); a design-skill description change will follow.
- Real end-to-end trial (Claude Code sonnet, write tools, packed build): on a request that names no agent, it opened `pack-design` then `design-moodboard` and produced three boards with their contrast checks (28/28 per direction), without asking first.
- Upgrade from 0.23.0: an unedited `CLAUDE.md` gets the routing table, skills and session brief (same layout as a fresh install; 27/40 activated on the single run). A hand-edited `CLAUDE.md` is preserved and does not get the routing table.

## [0.27.1] - 2026-11-30

### Changed

- **Specialized packs first in the routing table.** The generated routing table lists optional packs before Core, and its introduction says that a specialized row takes precedence over the general Core rows when both fit.
- **Curated routing cues.** `role-triggers.yaml` accepts an optional `routing_cues` list per role: 1 to 8 plain-language cues of at most 60 characters, never a slash command or a persona name, never shared between two roles of one entry (`check-triggers` enforces it). When present, they replace the pattern-derived cues. Every routed persona now has English and French cues, and the Core rows drop broad words (design, UX, interface, code, review) that pulled specialized requests toward Forge and Sentinel.
- **Firmer session brief.** The Claude Code SessionStart brief now asks the assistant to check the routing table and open the matching `SKILL.md` first, specialized packs before Core, before answering any non-trivial request.

### Fixed

- **OSINT routing cues and activation measurement.** Optional packs read their trigger entry under their pack id, so the OSINT agent gets cues. The activation checker counts a skill opened through Claude Code's `Skill` tool or through its `.claude/skills/<name>/SKILL.md` pointer, records which mechanism matched, and `evals/activation/run-claude-code.sh` runs the Claude Code measurement with read-only tools plus `Skill`. Figures measured before this fix undercount.

## [0.27.0] - 2026-11-30

### Added

- **Skills every tool discovers on its own.** Every installed `SKILL.md` declares a `name` equal to its folder and a description that says what it does and when to use it, with French and English cues, so Codex, Gemini CLI, Antigravity, Cursor, OpenCode, Windsurf and VS Code load it from `.agents/skills/` without being asked. A test walks every skill the installer copies and checks the name, the description and their length limits.
- **Claude Code skill pointers.** Claude Code reads project skills only from `.claude/skills/`; install now writes one short pointer per installed skill there, which sends the host to `.agents/skills/<name>/SKILL.md`. Pointers follow the managed-file model: a user folder with the same name is never replaced, update refreshes them, uninstall removes only those BMAD+ owns, and `doctor` reports each one as current, stale, modified, user-owned or missing.
- **Routing table in the generated instructions.** The spine and every adapter carry a "Routing — no invocation needed" table built from the registry and `role-triggers.yaml`: for each persona, sample cues and the `SKILL.md` to open before answering. Naming an agent or saying "skip" still wins. A test keeps the spine with every pack under 24 KiB, below the size at which Codex truncates `AGENTS.md`.
- **Session brief for Claude Code.** `.agents/data/session-brief.cjs`, with no dependency, prints a SessionStart brief of at most 2,000 characters: the installed packs and, with the Memory pack, the start of `.agents/memory/context.md` and the end of the latest handoff, with values that look like credentials masked. It reads local files only, opens no connection and prints nothing on error. Install merges its hook into `.claude/settings.json` without touching other keys or hooks, never twice; `--no-hooks` leaves it out and the interactive install asks first; uninstall removes only that entry.
- **Entry skills for the Memory, Backup and Animated packs**, so Zecher, the backup manager and the animated website creator are discovered like the other agents.
- **Activation-rate evaluation** (`evals/activation/`, `evals/_runner/activation.py`): 36 French and English requests that never name an agent, the installed folders each one should open, and a checker that reads Claude Code, Codex or Gemini CLI event logs and scores whether the expected `SKILL.md` was opened before the first write. No baseline has been recorded yet.

### Changed

- **Skill names match their folders.** The six core and OSINT agents are now `agent-*` (their `canonicalId` follows), and the Design, SEO and Dev Studio pack skills are `pack-design`, `pack-seo` and `pack-dev-studio`; Shield gains frontmatter. Maker's agent template requires the same rule. References in manifests, help files, the orchestrator and the website follow.
- **Atelier uses design-skill 0.3.0**, which adds the `3D-work-items` module (alerts, tasks, notifications, deadlines and cost lines: one card per item, actions in the card, obligations readable on the spot), a written content inventory before a redesign and ticked after it, and a rule that a page shows its main content on arrival.

## [0.26.1] - 2026-11-30

### Changed

- **Every Ghostwriter rule now belongs to an editorial concept.** Seven concepts join the catalog (loan translations and anglicisms, grammar and agreement, spelling and accents, pleonasm, unsupported certainty, showy word choice, boilerplate disclaimers), several concepts cover more families, and a test keeps each rule's family within its concept. A required disclaimer is never advised for removal.
- **Rules measured against ordinary human prose.** The active rules were run over a private corpus of human-written text in each language. One rule that fired too often on correct French moves to candidate, two become informational, and 18 patterns stop firing on correct text such as mathematical notation, proper nouns with prefixes, chemical formulas or editorial brackets inside quotations.
- **Spanish pilot reviewed.** Six Spanish rules that flagged correct Spanish are fixed, and messages and the Spanish guide are corrected. The review was done by a model, not by a native reader.

## [0.26.0] - 2026-11-29

### Added

- **`bmad-plus ghostwriter audit <file>`**, a deterministic, read-only audit of a UTF-8 text or Markdown file. It reports each finding with its rule identifier, family, severity, action (`suggest`, `verify` or `report`), line, column and code-point offsets, and skips fenced and indented code, inline code and front matter; link targets and quotations stay visible so that leftover artifacts and typography inside them are caught. `--lang` picks the languages, `--include-candidates` adds unvalidated rules, `--excerpts` adds the matched text, `--json` prints the result described by `schemas/audit-result.schema.json`. Exit codes: 0 no finding, 1 findings, 2 refused input or usage. Input and findings are capped; the result carries no score and no verdict about who wrote the text. Nothing is sent off the machine.
- **A rule catalog written for Ghostwriter** (`pack-ghostwriter/catalog/`): rules for English, French, Brazilian Portuguese and Spanish, a file of checks that hold in every language (invisible characters, leftover chat artifacts, placeholders, structure, citation format) and concepts that explain each family to an editor in four languages. Every rule, label and example is original. A rule is active only when it ships with at least two texts it must flag and two ordinary texts it must leave alone; the others stay candidates and run only on request. Patterns are checked at load for constructs that could stall the engine. Schema: `schemas/rule-catalog.schema.json`.
- **A seventh skill, `ghostwriter-audit`, and an `audit` workflow.** The agent runs the engine, then confirms or dismisses each finding against the passage and its reader. Findings about invisible characters, metadata or labels on the origin of a text only describe; the workflow never advises removing them. A new pipeline, `ghostwriter-audit-and-revise`, runs the audit, waits for the author's approval before the humanize step, then reviews the result. The intake, the dispatcher, the persona (a new Auditor responsibility) and the trigger phrases in four languages know the new route.
- **Style signals without a model** (`bmad-plus ghostwriter style <file>`): spread of sentence and paragraph length, vocabulary variety, repeated sentence openings and repeated word sequences, punctuation profile, forms of address, list and heading density. With `--before`, the share of a revision that was rewritten and the share of sentences kept, which guards against an over-heavy humanize pass. With `--baseline`, a comparison with an author's profile computed from approved texts (`schemas/style-baseline.schema.json`). Signals abstain on short texts; a reviewer may cite one only next to the passage it concerns.
- **Offline source checks** (`bmad-plus ghostwriter sources <file>`): DOI and link syntax, ISBN-10 and ISBN-13 checksums, duplicate references and citation markers without a matching entry, with the statuses `unchecked`, `format-valid`, `format-invalid` and `needs-human` (`schemas/source-check.schema.json`). No reference is fetched.
- **Spanish as a pilot language**: an editorial guide (`languages/es.md`), Spanish audit rules and Spanish trigger phrases. Spanish findings and edits still need a fluent reader before publication.
- **Evaluation protocol v2** (`docs/research/ghostwriter-evaluation-v2.md`): blinded model judges, author-likeness pairs against held-out texts by the same author, a false-alarm measurement of the audit on ordinary prose written for the fixture set, a minimum number of pairs per language and a plan fixed before the run. It uses no human reader panel and no detector score.
- **Documentation** in English, French, Spanish and German: a reference page for `ghostwriter audit`, `ghostwriter style` and `ghostwriter sources`, and the Ghostwriter pack page covers the audit route and the Spanish pilot.

### Changed

- **The humanize and improve workflows** start from the confirmed audit findings when an audit exists, and a reviewer who cites a style signal or a finding must quote the passage it concerns. After a substantial humanize pass the agent checks the rewrite share against the original.
- **`bmad-plus doctor`** checks the catalog files, the four new schemas, the audit workflow and the Spanish guide in an installed Ghostwriter pack.
- **Stated limits.** The audit workflow refuses to rewrite text to change a detector's verdict, to remove or hide a watermark, to rate how human a text sounds or to guess its author; no detector or perplexity metric is computed. Ghostwriter stays one persona and ships no Python. `tests/unit/ghostwriter-scope.test.js` keeps these limits in the shipped files.

### Removed

- **The maintainer's upstream monitor (`monitor/`)**, which never shipped in the npm package. Its weekly run had stopped detecting BMAD-METHOD releases and ran without analysis or notification; GitHub release notifications replace it. Its data-handling flows, Dependabot entry and CI steps go with it, and the `bmad-plus-sync` skill now says to watch upstream GitHub releases.

## [0.25.1] - 2026-11-29

### Added

- **`update-check` says what an update brings.** When a newer release is available, the result lists every version the update would skip, newest first: its reviewed title and summary in English, French, Spanish and German, how many of its changes are new, changed, fixed or security fixes, and a link to its notes in each language (`releaseNotes`, `releaseNotesUrl`). The plain output adds one line per version. The notes come from the published package itself (`package.json` field `bmadPlus.releaseNotes`, generated by `tools/release/release-digest.js`), read with the same `npm view` request; no other address is contacted. A malformed digest is dropped and never fails the check. An installation on 0.25.0 or earlier still reports only the target version until it runs 0.25.1 or later.
- **The generated instructions** ask the assistant to pass these notes on once per session, in the user's language, security fixes first, with the target version and the link, before continuing the task.
- **Typed release notes.** `website/release-kinds.js` records the kind of every reviewed item (`added`, `changed`, `fixed`, `security`) from 0.23.1 on. The public `releases.json` feed carries them as `changes` in all four languages next to the unchanged `items`, and the guide's release history labels each line.
- **The landing header** names the latest published release and its title, with a link to its notes, in all four languages and in the Markdown mirror.

## [0.25.0] - 2026-11-19

### Added

- **Ghostwriter**, an optional editorial pack with a writer/editor persona, six workflows, an intake, voice profiles and guidance for English, French and Brazilian Portuguese. The narrative council compares different readings of a passage and returns the decision to the author.
- **Orchestrated review** of a selected draft with `bmad-plus ghostwriter prepare`, `run`, `collect` and `gate`. The review records its source, policy, voice profile and attempt and checks current execution evidence before acceptance.
- **Chat reply editing** preserves factual details such as a link expiry and can return the revised message alone. A read-only typography inspector reports unusual Unicode characters in a selected UTF-8 file. It does not determine authorship or the presence of a statistical watermark.
- **A blinded model benchmark** of 36 writing tasks across three languages. Judges preferred Ghostwriter 17 times, scored eight ties and preferred the baseline eleven times. English met the per-language threshold. Human preferences have not been measured. [Study and results](src/bmad-plus/packs/pack-ghostwriter/references/evaluation.md)

## [0.24.0] - 2026-11-19

### Security

- Raised the runtime dependency `js-yaml` to `^5.5.0`. Versions 5.0.0 through 5.4.0 could consume excessive CPU when parsing empty YAML merge sources. The upstream fix first shipped in 5.4.1. [GitHub security advisory](https://github.com/advisories/GHSA-r3ph-w7gj-g6xm)

### Added

- **`bmad-plus-challenge`, a Core skill that stress-tests a plan before work starts.** It maps the choices a plan depends on, looks in the repository and `_bmad-output/` before asking, then asks every open choice whose prerequisites are settled in one numbered round of at most six questions, each with a recommended answer a bare "yes" accepts. Nothing is executed or written until the user confirms the end; a soft cap of five rounds and a "stop" exit apply; the log is `_bmad-output/<subject>/decisions.md` with the intake's `answered`, `defaulted` and `unknown` statuses and the risk kept for unknowns. An adversarial mode lists the assumptions of a named plan file and attacks the weakest first. It has no CLI and does not replace `bmad-plus intake`.
- **Agents open it on their own.** Atlas, Forge, Sentinel, Nexus, Maker, Shield, SEO Chief and the Dev Studio personas Miriam, Yosef and Bezalel declare it with `uses_skills` (the roster shows `drives:`) and carry a "When to challenge" section with the conditions that open it, the cases that do not, and the limits. A calling agent states why, the open decision and what it already knows; the skill does not ask the user again for those and hands `decisions.md` back. Trigger phrases in English and French are in `role-triggers.yaml`.
- **Intake `after: [question_id, ...]`.** A question waits while any question it names has no entry in the answers (answered, defaulted and unknown all settle it). `bmad-plus intake plan` leaves it out of `next` and lists it under `blocked` with the ids it waits for; `check` and the build refuse an unknown id, the question itself, a repeated id and a cycle. A file without `after` plans byte for byte as before.
- **Intake `suggest:`.** A recommendation `plan` shows next to a question, on a must-have too (which may not carry a default). It is never recorded, never a default and never written to the brief; the user still answers.
- **Eval `core/challenge-frontier`**, a scored replay case: a dependent question is never asked in the same round as its prerequisite, every question carries a recommendation, facts present in the project files and facts passed by the caller are not asked, and the decisions log uses the three statuses.

- **Documentation and landing for the challenge skill and the intake `after` and `suggest` fields**, in four languages: a concept page (`/docs/concepts/challenge/`) with the ten agents that open it, a worked session and the `decisions.md` it writes, two copyable examples, a replayed `intake.yaml` with an `after` chain and a `suggest` line, entries in the glossary, the FAQ and the troubleshooting page, and a short block in the landing's ask-first section. The guides state that the feature starts with 0.24.0, and the Core pack counts seven skills.

### Changed

- **The Zecher session handoff template** tells the agent never to write a secret into a handoff (name where it lives instead) and to refer to an artefact by its path rather than copy its content.

## [0.23.1] - 2026-10-19

### Added

- **Documentation, in four languages.** The website now carries 52 reference and guide pages for each of English, French, Spanish and German (`/docs/<section>/<page>/`, with a Markdown mirror per page): the ten packs and their agents, every CLI command with its flags, exit codes and errors, `config.yaml`, the project layout, the adapters, the install, update and uninstall lifecycle, intake, swarms, Nexus, memory, review and acceptance, data handling, trust and ownership, a glossary, a FAQ and troubleshooting. Pages are data (`website/docs-pages/<id>.js`), checked by a validator (blocks, links, anchors, example ids), rendered with a sidebar, breadcrumbs, previous and next links, an on-this-page list, search and a copy button on every command, and indexed in the sitemap, `llms.txt`, `llms-full.txt` and per-language search files. The earlier single guide at `/docs/` is unchanged.
- **A rebuilt landing page** (all four languages): the story in five moves, the ten packs, a searchable roster of the 48 agents, ask-first intake and swarms, the CLI, supported tools, trust and data handling, and a video player that appears only when a presentation video is published. Counts come from the registry at build time (`website/registry-facts.js`), not from typed numbers; the page respects `prefers-reduced-motion` and `prefers-color-scheme`.
- **Six presentation videos** (`overview`, `ask-then-swarm`, `ten-packs`, `atelier-design`, `install-and-keep-memory`, `nexus-parallel`; between 51 and 83 seconds each) with English and French narration, captions and transcripts in English, French, Spanish and German, shown on the landing and on the documentation pages that cover the same topic. `website/media/manifest.json` describes them; a video is rendered only when its poster and a source file exist, and only manifest-referenced files are deployed. The terminal footage in them is replayed from real command transcripts (19 silent clips in `website/media/screencasts/`, renderer `tools/media/screencast/`); the swarm tallies on screen are demo data and say so. Assembly notes: `website/media/BUILD.md`.
- Website checks: `check-docs.js` (the registry and every page), `check-browser-docs.js` (Playwright and axe on the documentation) and unit suites for the docs framework and the landing; `check-browser.js --bundled` runs the Chromium that ships with Playwright.
- **A seventh video, the case study** ("AI said done. Was it?", English and French voice, four caption languages, described transcripts): kinetic typography, three generated 3D clips with a moving camera, four terminal clips recorded from the published 0.23.0 package, a synthesised sound design and a 9:16 cut for social networks (not shipped). The assembler gains per-shot hard cuts, ASS animation presets, a progress bar and sound events (`website/media/tools/fx.js`, `scripts/<id>.fx.json`).

### Changed

- **npm description and keywords.** The description now names the ten packs, intake, swarms under a budget, safe updates and the seven AI coding tools; keywords cover the supported tools and the main capabilities.
- **README credits.** The credits ledger separates what Laurent Rochetta wrote (Core extensions, Dev Studio, Maker, Design, Memory, SEO, Backup, Animated), what derives from BMAD-METHOD (Core personas) and what is adapted from other open-source projects (Shield, OSINT, Karpathy guardrails). Dev Studio is credited as original BMAD+ instructions with a lineage clause. The README and its French, Spanish and German mirrors move together; the measured test count is 1896.
- **Mobile performance of the landing, after the rebuild had cost it.** The described transcripts (44 KB of the page) are published as their own small pages and fetched on first open, with a link as the no-script fallback; every media URL is content-hashed and served `immutable`; the six gallery posters load as their player nears the viewport and all posters are 800 px wide instead of 1280 px (94 KB to 46 KB); the landing loads one stylesheet instead of two. Measured with Lighthouse (Moto G Power, slow 4G): the landing HTML drops from 200 KB to 158 KB and the first load from 313 KB to 181 KB. The documentation search form no longer shifts the layout when script reveals it (layout shift 0.06 to 0.08 on every documentation page, now 0).
- **HTML is served compressible.** The `no-transform` directive is gone from the HTML routes: it kept Cloudflare from compressing the pages (the 200 KB landing reached phones raw) and cost the mobile performance score. The email-address protection it also gave is now enforced by construction: `check-search` fails the build on any `@` in page text outside `<!--email_off-->`, and `check-search --live` accepts Cloudflare dropping the markers but fails on an HTML page that arrives uncompressed.
- **`review scope --workspace` defaults its base to `HEAD`** (it was `HEAD~1`, which failed on a one-commit repository and pulled the last commit into a review of uncommitted work). An explicit `--base` still wins; without `--workspace` the default is unchanged.
- The publication candidate check now carries the documentation framework and every page module (`CANDIDATE_WEBSITE_FILES`, `website/docs-pages/`), and its Node tests include the docs suites.

### Fixed

- **Shipped instructions that named things that do not exist.** The Animated pack extracts frames with the documented FFmpeg commands instead of a `scripts/extract_frames.py` the npm package never contained, and Google Fonts is an explicit, disclosed choice for a generated site (system fonts by default). Shield documents the installer flag `--packs`. The installer's getting-started guide names commands that exist (`/seo full`, `/backup`, the Animated activation phrase) in every language. The Maker integration guide is registry-first (`registry.yaml`, `npm run build`, `generate-adapters --adopt`).
- **OSINT instructions call the scripts the pack ships** (`apify.py run`, `volley.py search|merge`, `status`) instead of `.sh` wrappers that do not exist, and the Twitter script that was never shipped is dropped. No OSINT key is required: each script checks only its own key, one key from any provider is enough, and `optional_keys` lists every key the scripts read.
- **Zecher scan depth** is 4, as `bmad-plus scan` declares.
- **A plain `npx bmad-plus update` no longer installs an older release in silence.** `npx` runs a cached or project-local copy before it asks the registry, so the update installed that copy's version (a 0.22.0 cache installed 0.22.0 while 0.23.0 was published). `update` now asks the registry through the existing update check (cached, off when the project policy is `off`) and, when the copy it runs is older than the published release, warns and names `npx bmad-plus@latest update` and `update --latest`. The README, the installer's closing guide, the generated adapter notes and the `update` reference page give `npx bmad-plus@latest update`. A copy that is already old cannot learn this: run `npx bmad-plus@latest update` once.
- **One refusal for an `--auto` update the policy does not allow.** `update --auto` and `update --latest --auto` both fail with `Update refused: automatic-updates-not-authorized.`; the legacy-inventory and local-conflict refusals use the same `Update refused:` form instead of `Automatic update refused:`.
- **`_bmad/config.yaml` is plain YAML under every supported js-yaml.** The installer no longer passes `forceQuotes`, which js-yaml 5.2.x answers with tagged scalars (`!!bool 'true'`, `!!int '3'`); 5.5 wrote plain values, so the file differed with the parser that happened to be installed.
- **Nexus errors carry the `Nexus:` prefix once**, not `Nexus: Nexus:`.
- **The generated instruction files say what to do without a local CLI**: when npx cannot find `bmad-plus`, skip the version check without mentioning it (never install a CLI for it).
- **Shield names PCI DSS v4.0.1** in the pack README, the orchestrator table, the skill list, the agent header and the website listings, as the agent itself defaults to.
- **The swarm skills say three kinds** (`panel`, `jury`, `fanout`), as their tables list; a test keeps the number and the table together.
- **The Backup pack's Bash variants print the archive size**, as its rule and its PowerShell variants already did.
- **Shield counts 27 frameworks**, matching its 27 specialist agents (DPDPA joins the compliance tags); the pack list of the installer, the generated instruction files and the README now agree.
- **Content truth, after an independent review of the documentation.** Pages for packs, agents, concepts, reference, guides, security and the FAQ were re-checked against the source: replayed terminals and inline fixtures instead of invented output, real menu collisions, the registry-first Maker template, a plain `config.yaml`, one glossary applied in French, Spanish and German, and no duplicated example prompts. Commands run right after the first install use `npx bmad-plus`; the `--no-install` form is explained where it appears and states its prerequisite (`npm install --save-dev bmad-plus`).
- **Described transcripts for the six videos** (WCAG 1.2.3 and 1.2.5): beside the transcript, a second disclosure lists every shot with its start time, what the picture shows (commands, captions and burned-in titles quoted exactly, written from the extracted frames and the screencasts) and the narration heard from there, in English, French, Spanish and German. The files are generated by `website/media/tools/descriptions.js`, checked for drift by `descriptions.test.js`, rendered inline on the landing and in the documentation (and in the Markdown mirrors of the docs), and covered by the keyboard checks of `check-browser.js`. The Spanish and German narration scripts now match the corrected captions they sit beside.
- **Accessibility fixes** found by the same review: a skip link that lands on the page's `h1`, row headers on tables, named headings and landmarks, container-query layouts that hold at narrow widths, caption policy in `media.js`, and a dedicated browser check (`check-browser-a11y.js`) beside the axe runs.
- **French typography.** French pages (HTML, JSON-LD and Markdown mirrors) are typeset at build time: no-break space before `:`, narrow no-break space before `;`, `!`, `?` and around guillemets, and typographic apostrophes; code, URLs and English passages are left alone.
- **Captions re-cut.** All 24 VTT files are cut to at most 2 lines of 42 characters and 6 seconds per cue at phrase boundaries; the French captions are verbatim with the spoken narration (WCAG 1.2.2), and the manifest transcripts follow them. A site test compares captions with the narration scripts.
- **Re-recorded installer clips.** The pack picker in the `ten-packs` and `install-and-keep-memory` videos now shows Shield with 27 frameworks; the storyboards say the swarm tallies are demo data.

## [0.23.0] - 2026-10-17

### Added

- **Pack intake** (`bmad-plus intake check|plan|record|render`, skill `bmad-plus-intake`). A pack declares the questions it needs answered before it acts (`intake.yaml`: sections, kinds, must-haves with the risk of not knowing, defaults, the artifact each answer feeds). `plan` says what is still missing and the next batch to ask, must-haves first and a few at a time; `record` writes only what the user gave, marks what they do not know, and never invents; `render` writes the brief that becomes the contract for everything the pack does next. The build validates every declared intake with the same contract the CLI uses.
- **Swarm runtime** (`bmad-plus swarm init|briefs|check|save|tally|inspect|plan`, skill `bmad-plus-swarm`). A pack declares a swarm (a panel dealt deterministically from a profile, a jury of listed lenses, or a fanout of units with disjoint write scopes); the CLI deals the cards under a seed, renders one brief per unit, validates each sub-agent's answer file, tallies rates, counts, verbatim quotes and numbers over valid answers only, and exports a fanout as a durable Nexus plan. A new `swarm` block in `_bmad/config.yaml` sets the budget of sub-agents a run may use before the host asks (26 by default) and keeps paid media generation out of any budget. The host spawns the sub-agents; the CLI never calls a model and never answers for a unit.
- **Skill packs in the registry.** `uses_skills` names the skills an agent drives (rendered on its roster line as `drives:`); `external_module` takes a pack's skills from a pinned npm package the installer copies into `.agents/skills/` with a version check; `pipelines` declares ordered workflow or agent steps with a checkpoint gate each, rendered step by step in the generated instructions; `intake` names the pack's intake file. All four are validated at build time.
- **Design pack (Atelier).** The design engine published as `design-skill` (three skills: `design`, `design-review`, `redesign`, with their reference modules) joins every installation as a referenced package, driven by the Atelier persona through an intake first. The pack ships a sealed evaluation, a shipping test and its trigger block; `pack-animated` stays until the brand-site pack supersedes it.
- **Trigger gate** (`npm run check:triggers`, Platform workflow). `role-triggers.yaml` may only name Core agents, pack personas and declared pipelines; a role needs patterns, and a pattern repeated within one agent is refused.

### Changed

- Nexus runs a pack's declared pipeline after its intake and runs swarms through `bmad-plus swarm` within the configured budget; autopilot's Discovery starts with the intake of every pack involved. The generated instructions tell an agent to read the `SKILL.md` of every skill it drives before acting.
- `bmad-plus install` lists every selected pack's files before writing any, so an unresolvable external module leaves the project untouched.

### Fixed

- `bmad-plus uninstall` removes the skills copied from an external module (found by the 0.23.0 acceptance run: the three Atelier skills stayed in `.agents/skills/` after uninstall). Edited copies stay, as for every other managed file, and nothing is removed when the package can no longer be compared.

## [0.22.0] - 2026-09-29

### Added

- **Shield security assurance case** (`bmad-plus assurance init|run|verify <case>`). A case states claims, an argument for each, and evidence that can only be a check that ran. `run` executes each declared command without a shell and with a minimal environment, and appends a hash-chained ledger record (exit code, output digest, redacted excerpt, digests of the artifacts it wrote, commit, working-tree state). `verify` finds a claim unsupported when its evidence is missing, failed or stale, and can emit a CI check. `verify --ledger-head` catches removed runs; with `BMAD_PLUS_ASSURANCE_KEY` every record carries an HMAC that no check can read.
- **Shield AI processing register** (`bmad-plus ai-register init|check`). `_bmad/ai-processing-register.yaml` records each AI tool with its provider, purpose, data categories, legal basis, retention, transfers and processing agreement. `check` compares it with the AI integrations found in the project (BMAD+ adapters, tool folders, MCP server declarations) and warns about any tool not registered; `bmad-plus doctor` reports it when Shield is installed.
- **Compliance review rules.** A review rule can name the controls it examines (`FRAMEWORK:ID`, validated). An installed Shield adds six path-scoped rules in a `compliance` group (access control, personal data, cryptography, logging, AI integrations, change and supply chain); the checklist opens with the controls a change touches, and a finding may list the controls it breaks.

### Security

- **Data-handling doctrine and egress gate.** `registry.yaml` declares what BMAD+ sends, to whom, when and under which consent basis. `tools/build/verify-egress.js` fails CI when a network, listener or process site of the package or of the maintainer services is undeclared, miscounted or stale, or when a module load cannot be resolved. `SECURITY.md` has a generated "Data handling" section and the generated adapters state the flows of the installed packs. BMAD+ has no telemetry; `update-check` is opt-out.
- **The UAT recipe page loads nothing from another origin.** Google Fonts is gone; the page uses installed fonts. The build refuses a template that would load or send anything elsewhere (`no-third-party-requests`), reading it as the HTML tokenizer does, with references, escapes and `data:` documents decoded. The jsdom and Chromium checks record every request and socket of a run.
- **The SEO HTML report opens without asking any server**, and `GOOGLE_API_KEY` is sent in the `x-goog-api-key` header, never in a URL, and redacted from errors.
- **OSINT provider calls are HTTPS-only**: other schemes, URL credentials and redirects that leave https or the host are refused before connecting.
- **SEO screenshots are pinned** to the address `seo_fetch.py` validated: Chromium resolves nothing else, other hosts and redirect hops are blocked and reported.

### Fixed

- **MCP server:** SSE client disconnects and graceful shutdowns no longer log `Exception in ASGI application`; an open SSE stream ends cleanly on SIGTERM. The middlewares are pure ASGI. An `MCP_TOKEN_CREATED_AT` with a UTC offset no longer makes every authenticated request answer 500, and non-ASCII secrets are refused with 401 instead of raising.

## [0.21.0] - 2026-09-28

### Added

- **Review run record.** `coverage.json` can carry `run {stop, detail?, passes, attempts[], tokens?, durationMs?}`. Stop reasons are `completed`, `budget`, `time-limit`, `failure-streak` or `interrupted`; any stop other than `completed` needs a detail, and a review that stopped early is always `incomplete`. Usage is recorded only when the host reports it, never estimated. After three consecutive failed attempts a unit is abandoned and a fourth attempt is refused.
- **`review gate --emit-check <file>`** writes the verdict as `bmad-plus/review-check/1` for CI, atomically and without a timestamp, so the same evidence always gives the same bytes. It lists open findings by severity with their anchored lines and a `github` block shaped for the check-runs API. Exit codes are unchanged. The gate's reasons are redacted once, so the terminal, `--json` and the check carry the same text.
- **`review continue <id>`** resumes an interrupted review on the same sealed scope and writes `continue.json`: units and files still owed, abandoned files, findings to requote, passes left. It refuses when the head, the rules or a selected file changed, and points to a new scope and `review compare`.
- **Rule groups.** A rule can name a `group`; units list their groups so parallel reviewers can split a unit by rule family, and a unit is complete as a whole or when every group is done. Built-in groups are `code`, `data` and `delivery`; the group is part of the rule-set hash.
- **Review bench** (maintainer tool, not in the npm package): seven small repositories in seven languages with 12 planted defects and 8 decoys, a published matching rule (path, category and a located quote that points at one plant; never a line number), and a scorer reporting recall, precision, decoy hits, unlocated quotes and reported usage. Three reference runs are replayed by a blocking CI step. No model call.
- **CI review recipes** (`docs/recipes/ci-review/`): copy-ready workflows that seal the scope and gate a pull request with a host agent on a self-hosted runner. They are read-only, read no secret, pin every action, trust nothing the agent can rewrite (a step output holds a digest of the sealed scope), and fail fork pull requests instead of letting a required check pass unreviewed.
- The open-code-review study states how the bench decides whether an optional `ocr` bridge is ever built.

### Security

- **SEO fetcher and crawler: SSRF protection and connection pinning.** Each host is resolved by the scripts, any non-public address is refused, and the connection goes to the exact address that was validated, on the first request and on every redirect hop, which defeats DNS rebinding. The guard sits in the connection pool every `requests` release goes through (verified on 2.34, 2.31 and 2.28). URL credentials, invalid ports, CGNAT and site-local ranges and IPv4-mapped or NAT64 forms of internal addresses are refused; proxies and `~/.netrc` are not used; custom CA bundles are still honoured.
- **MCP knowledge ingestion is confined to each source checkout.** Paths resolving outside the checkout are refused; symlinks and `.git` are never followed.

### Changed

- **MCP server stack modernized** on Python 3.12: official `mcp` SDK, chromadb 1.5, sentence-transformers 6.1, CPU-only torch. `RAG_EMBEDDING_MODEL` selects the embedding model and Chroma telemetry is off. Existing stores open in place; re-run `ingest.py` once after upgrading. Chunks are keyed by their path in the checkout and stale chunks are pruned after each pass that indexed something. An offline smoke (`mcp-server/ci/smoke.py`) ingests a fixture, lists tools, queries and merges PDFs over an authenticated MCP session.

## [0.20.0] - 2026-09-28

### Added

- **Review rules by path.** `review scope` writes `checklist.md`: each rule that applies to the changed paths, once, with the files it covers. Eight built-in rules written for BMAD+ (general, JavaScript/TypeScript, Python, SQL and migrations, shell, CI workflows, containers, configuration); a project adds, replaces or disables rules in `_bmad/review-rules.yaml`, whose documents are confined to `_bmad/` and size-capped. The rule set is part of the scope hash. A finding may name its `rule`; one that does not apply to its path is refused. `review rules [path]` shows the effective rules.
- **Effort.** `review scope --effort low|medium|high` seals the depth in the scope and prints a plan: passes, refutation, survey first on large changes, parallel units when there are several.
- **`review compare <id> --since <earlier-id>`** sorts findings into new, persisting, refuted, resolved and not reviewed. A finding is matched by path, category and quote, never by line; renamed files are followed. A finding gone from a file the later review did not complete is not reviewed, never resolved.
- **Redaction floor.** Credential-like values (key blocks, URL credentials, authorization headers, credential-named assignments, well-known token shapes) become `[REDACTED]` in anchored review findings and in acceptance-run notes before `uat serve` or `uat import` writes them; references such as `process.env.X` or `${{ secrets.X }}` are kept. Each record counts its `redactions`.

### Fixed

- Every command gives the terminal back. In an interactive terminal the CLI kept its standard input open after the command had finished, so the shell prompt only returned after Ctrl+C. A test now runs the CLI under a pseudo-terminal whose input stays open.
- The release workflow tolerates a distribution remote left by an earlier run on a self-hosted runner, and always removes the distribution credential from the workspace at the end of the job.

## [0.19.0] - 2026-09-27

### Added

- **`bmad-plus review` — evidence for code review.** `review scope <id>` seals what a review must cover: files changed since the merge base (or the working tree), each excluded file with its reason (secrets first and never re-included, binaries, deletions, generated or vendored files), ordered review units and a scope hash. `review anchor <id>` locates every finding by the code it quotes, never by a line number, and reports ambiguous or unlocated quotes. `review gate <id>` derives the verdict from coverage — incomplete, findings or clean — never from the number of findings. Findings use closed enums that are refused, not coerced, when unknown. The Dev Studio code-review workflow and Sentinel use it when the CLI is available. See `docs/specs/code-review-evidence.md`.
- Review triage keeps a finding by default and refutes it only on a quoted ground; security, data-loss and money findings without one stay unresolved. `tools/build/verify-action-pins.js` makes CI refuse a third-party action not pinned to a full commit.

### Fixed

- `review` and `uat` read JSON written by Windows PowerShell 5.1, whose `Set-Content -Encoding utf8` adds a byte-order mark that JSON parsing refused.
- The release workflow accepts the one-element array current npm returns for `npm view … --json`; 0.18.0 was published intact and then wrongly reported as mismatched.

## [0.18.0] - 2026-09-25

### Added

- **The acceptance page names what it guarantees, and the build refuses a template that lost one.** `uat build --json` lists sixteen page guarantees (`hidden-before-start`, `verified-local-write`, `honest-save-status`, `save-on-every-change`, `restore-before-capabilities`, `revision-guard`, `other-tab-notice`, `unreadable-draft-kept`, `progress-accessible`, `storage-explained`, `finished-is-not-accepted`, …); a template missing one is not built. A jsdom suite replays every scenario of the FormaPro incident of 2026-09-25 — start, tick, note without blur, immediate reload, storage refused, unreadable draft, amended recipe, two tabs, artifact database precedence, local server — and `tools/qa/uat-page-browser-check.js` walks the essential pass in Chromium, because the original defect lived in the stylesheet.
- The page offers a run that answered another revision of the recipe instead of pouring it in: identical lines keep their answers, changed lines are asked again, the earlier run stays untouched and exportable, and the new run records `carriedFrom`. Another run can be started while the previous one stays saved; the resume list shows the newest copy of each run first, with its progress.
- Finishing with unanswered lines is questioned on the page itself and confirmed by a second click, never through a dialog a host may swallow. A change after finishing is kept, dated, and said on screen. A blocked line asks "What stopped you?"; a note already written stays in view whatever the answer became.
- `uat serve` refuses an older copy of a run (409), any host name but its own (403), and prints the port it actually bound. A tester whose name has no Latin letter signs the run with a stable hash instead of "anonymous".
- The skill carries the contract: an agent builds the page with the command, never writes it by hand, plays the essential pass in a real browser before handing the page over, tells the tester where the answers live, and says in the delivery which checks ran.

### Fixed

- **The acceptance page could say "saved" without a verified write.** A refused write to the browser (quota, private window, blocked storage) was swallowed and the status still read saved. A write now counts only once it reads back — the run and the pointer that finds it — and a failed save shows a persistent warning, questions leaving the page, and keeps the export available. A failed remote copy is reported as such, with the local copy kept.
- The browser's copy of a run is restored synchronously on reload, before the local-server probe and the artifact database answer or hang; an older remote copy no longer overwrites a newer local one, and a newer remote one is adopted and written back to the browser.
- A stored run that cannot be read is reported and exportable, never deleted in silence. Two tabs on the same run converge on the latest change, and the page says so.
- The progress bar exposes the share of lines answered as an accessible `progressbar` — answered, not passed — next to the seen / not seen / blocked counts, and the page explains where answers live and what can make them disappear. Finishing says it is not an acceptance. The diacritics range in run ids is written as escapes so a charset hop cannot corrupt it.
- `update`, `update --latest` and `update-check` run outside an installed project now say which folder they looked in and how to run them from the project folder (or with `--directory`), instead of a raw `ENOENT` error or an unexplained `invalid-installation` status. `update-check --json` keeps its JSON on stdout and writes the guidance to stderr.
- The release workflow's npm verification now reports the integrity npm actually served, so a registry availability delay can no longer read as a different archive.

## [0.17.1] - 2026-09-24

### Changed
- **`install` no longer overwrites a different installed version.** A downgrade is refused; an upgrade stops and points to `bmad-plus update`, which keeps backups and restorable receipts. Re-installing the same version only adds what is missing. Scripts that re-ran `install` to change versions must call `update` instead.
- **`--packs` and `--tools` add to the previous installation** instead of replacing it. An unknown pack or tool ID now fails before anything is written, and the error lists the valid IDs.
- **Unattended installs default to English.** Without a terminal, the communication language comes from `--lang`, then from the system locale, then English. `--yes` with no detected AI tool writes no adapter files.
- `update` deletes files that a new version no longer ships when you have not changed them; each deletion is backed up in the update receipt and `--restore` brings it back. Files you edited are kept and reported as `modified-orphaned-file`.
- The npm package no longer ships the maintainers' release and maintenance scripts, only the launcher, the CLI and the build modules it needs at runtime. The archive is smaller; installed projects are unaffected.
- The OSINT pack opens with a legal and ethics notice (GDPR lawful basis, platform terms, no private profiling), and Shadow's reports start with an AI-generated, not-legal-advice disclaimer. Shadow is described as governed public-source research; its lawful-basis gate is unchanged.
- The Shield pack and its audit report template carry a shared not-legal-advice notice, an AI-generated banner and a qualified-reviewer sign-off field.

### Fixed
- Re-installing keeps your `_bmad/config.yaml`: existing settings win, missing defaults are added, and an unparsable file is left untouched. The manifest and configuration are written atomically, so an interrupted install cannot leave them half-written.
- A `.bmad/update.lock` left by a crashed process no longer blocks the project: when its owner is provably dead on this machine, the lock is moved aside and taken over. Other stale locks are reported by `doctor`, and the error states the manual remedy.
- `uninstall` accepts `-d`/`--directory` like the other maintenance commands. Help names the program `bmad-plus`, and a subcommand's `--lang` is no longer swallowed by a global option.
- The installer shows each pack with its emoji icon.
- Release automation now waits for npm's publish-time scanning before verifying public archive integrity. Polling is bounded to thirty attempts with thirty-second intervals and a twenty-minute step limit. An unavailable version still blocks the landing, and recovery instructions explicitly forbid uploading the same version again.

### Security
- The development-only `js-yaml` copy used by the coverage tooling is pinned to the patched 4.3.2. The production dependency audit remains clean.

### Documentation
- The French, Spanish and German READMEs mirror the public README section by section. The README states that BMAD+ is not affiliated with BMad Code, LLC, and replaces the BMAD-METHOD comparison with a factual list of what BMAD+ ships.
- The website shows the install command with a copy control in its hero, supports a dark color scheme, folds navigation on small screens and names the supported tools.

## [0.17.0] - 2026-09-22

### Added
- The acceptance skill ships the two project gates it describes: `uat-spec-present.mjs` refuses a version that no recipe names, and `uat-release-gate.mjs` refuses a deployment whose recipe has no finished, current and classified run. Both need only Node, read the gate's own answer rather than guessing from an exit code, and report a gate that could not run as exactly that — never as a pass. `templates/README.md` carries the wiring.

- BMAD+ submits to its own gate. Its recipe describes what a person walks in a fresh project — install, roster, doctor, one workflow, an acceptance page, update awareness, and an uninstall that keeps the project's memory. Recipes, runs and triage stay on the maintainer's machine under `recettes/`: they carry local paths and terminal output, so git ignores the folder, the public mirror scrubs it and npm never packs it. A versioned `.husky/pre-push` hook refuses to push a `v*` tag — the push that publishes — unless `npm run uat:spec` and `npm run uat:gate` pass on that machine.
- The skill ships `templates/example-uat-spec.json`, a complete specification to copy, with a witness and its proof, a writing step and its read-only confirmation, and a positive control. A test keeps it passing the lint it teaches.

### Changed
- Public guides and generated npm documentation explain the acceptance fixes, include prompts for reviewing results and maintaining project memory, and stay synchronized in English, French, Spanish and German. The landing links to the official public source from its menu, footer and discovery assets.
- Release checks distinguish automated evidence, human observations and an explicit `accept-risk` decision by a named owner. A blocked expectation cannot be presented as observed merely because it was classified.

### Fixed
- The distribution scrub now covers every maintainer adapter declared in the registry, including Codex, Cursor, OpenCode and Aider root files. Installed product templates remain available. A registry-derived regression check guards future adapter additions.
- **A blocked expectation can no longer pass the gate on a classification alone.** Nothing was observed, so explaining why establishes nothing about the product: the gate now requires a replay, or an `accept-risk` decision signed with `decidedBy`. The second run of BMAD+'s own recipe had 17 of 21 expectations blocked, all rightly classified as recipe defects — and would otherwise have passed.
- `uat build <id>` finds a recipe by its id whatever its file is called: the shipped `example-uat-spec.json` holds `example-1.0.0`, and building it by id used to report that no spec existed.
- **The acceptance page could discard a whole run in silence.** Classes that set `display` overrode the `hidden` attribute, so the steps showed before any run existed; a tester could tick and annotate every step, nothing was recorded, and "Save the JSON" exported `null.json`. The page now hides what must stay hidden whatever a class says, refuses to record, finish or export before a run starts, and says so where the tester is looking. Pages served inside claude.ai were protected by the host's own stylesheet, which is why the defect only appeared through `uat serve` and local files — it also affects 0.16.0.
- The page's progress bar shows one segment per step — green seen, red not seen, orange blocked, grey skipped — with the tester and the finish date ("Run by laurent · finished on 2026-09-16") and each count spelled out; a segment jumps to its step.
- A command in a "Do" line copies itself on click, and the lint warns when punctuation follows a command: testers had copied `doctor.` from a sentence into their terminal.
- The installer's test-environment question is translated into the ten installer languages.
- The skill asked for `recette.mode` while installation writes a `uat` block; it now names `uat.mode` and states that an absent block means `advisory`, which is what an updated project has until its configuration is extended by hand.
- The release gate ran the CLI through `npx`, which cannot be spawned without a shell on Windows: the gate reported `spawnSync npx.cmd EINVAL` instead of a verdict. It now runs the CLI's own entry point with the Node that started it, taken from `--cli`, from `BMAD_PLUS_CLI`, or from the project's `node_modules`, and says plainly when there is none.
- `autoconfig` no longer takes a health argument it never read.

## [0.16.0] - 2026-09-16

### Added
- Human acceptance recipes (recette): `bmad-plus uat` (alias `bmad-plus recette`) turns a delivery into a self-contained page a person plays step by step, and turns their answers into evidence the agents read. Actions: `lint`, `build`, `serve`, `import`, `read`, `gate`, `order`.
- Three versioned schemas ship with the skill: `bmad-plus/uat-spec/2` (what the agent writes), `bmad-plus/uat-results/2` (one run, never modified afterwards) and `bmad-plus/uat-triage/1` (how each failure was classified and decided).
- `uat lint --src <dir>` refuses a spec whose quoted on-screen label exists in no source file, a step that writes without its read-only confirmation, markup outside the allowlist, a witness that names an unknown step, and warns when a page exceeds its step or duration budget.
- The page reports per expectation: seen, not seen, blocked, or skipped for an optional step, with a note attached to the expectation rather than the whole step. It carries the SHA-256 of the specification it was built from, so a run always states which revision it answered.
- Answers reach the project three ways with the same result document: `uat serve` writes them into the repository at every tick over the loopback interface; a Claude artifact saves them in its own database; a local file exports or copies the JSON for `uat import`.
- `uat gate` passes only when the latest run is finished, answers the current revision, leaves no expectation unanswered, has every failure classified with a decision, and has every passed writing step confirmed read-only. `--emit-check` writes a self-contained verifier for a Nexus task, so its hash covers the whole check.
- The page ships the ten languages of the installer, opens in the recipe's language, otherwise the project's `communication_language`, otherwise English, and lets the tester switch on the page. Hebrew renders right to left.
- Sentinel gains a Recette role with three capabilities (build, read and triage, gate), auto-activation triggers, and the skill `bmad-plus-uat` installed with Core.
- `_bmad/config.yaml` carries a `uat` block. Installation asks once for the test environment. `advisory` (the default) produces and offers the page at every delivery and never blocks; `gate` makes the delivery checkpoint wait for a passing gate; `off` produces no recipe and says so in the delivery report.
- Specifications and runs written for the standalone FormaPro kit (`recette-interactive/1`) are read without conversion.

### Changed
- Autopilot and the orchestrator draft acceptance steps per story, finalize, deliver and read the recipe during Ship, and quote the run in the delivery report — figures, tester, what stays open.
- Dev Studio: a story states which acceptance criteria a person can observe and where; the acceptance matrix accepts the evidence status "awaiting human recette", which no implementer claim can replace; the delivery checklist requires the run to be read and classified first.

### Evidence and limits
- 41 tests cover the library and the command in a separate process, including the gate refusing an unfinished run, a stale one, an unclassified failure, an undecided classification and an unconfirmed write.
- A real human run through `uat serve` was recorded end to end: answers stored at every tick, the downloaded file byte-identical to the project's, and the gate refusing a ticked writing step whose write was never confirmed.
- A recipe establishes that a person saw a screen; it is labelled human-observed. The gate proves the run is complete, current and classified — never that the tester looked at the right place.
- The design is shaped by eight real runs on one product: of seventeen "not seen" answers, eleven were defects of the recipe itself, four of the product, two undecided, and one step ticked nine times out of nine had written nothing. Those figures come from a single product and are not a general measurement.

## [0.15.0] - 2026-09-11

### Added
- `nexus` manages durable project-local runs and attempts, with dependency and write-scope validation, exact host/session bindings, current-artifact checks, bounded retries and explicit interruption/cancellation reconciliation.
- Optional `nexus launch` supervises an explicitly planned command or Codex CLI process in the foreground. Independent clients inspect and collect exact attempt receipts; only the original supervisor controls its direct child. Host-managed attempts remain the default, and host permissions still apply.
- `mem observe` binds an exact project memory section to an accepted, currently verified Nexus result. Opt-in evidence ranking rechecks sources, scopes, artifacts, supersession and explicit contradictions before using a bounded relevance boost; ordinary lexical recall remains available.
- A registry-driven scored evaluation gate covers all nine packs with sealed deterministic replays and completion-only/interrupted negative controls. Repeated native campaigns record every planned attempt and keep replay validation separate from model observations.
- Release artifacts include a CycloneDX production dependency SBOM and integrity manifest. Publication uses the exact checked npm archive and verifies registry integrity before the dependent landing deployment.
- The evaluation backend loads the actual selected agent and declared resources, preserves effective inputs and result evidence, and distinguishes mock, rendered-response and native-host execution. A native harness prepares isolated task packets and independently scores resulting artifacts.
- Three paired native tasks cover cache contracts, stale CLI consumers and review false positives. All six observations passed, with 3/3 for both generic and selected-agent contexts; this small pilot demonstrates no quality advantage.

### Changed
- Forge, Sentinel and Nexus use proportionate investigation, evidence-backed review, consumer verification and bounded repair. Selected original adaptations are mapped to pinned BMAD-METHOD 6.12 sources; the declared baseline remains 6.6.0.
- Autopilot and parallel instructions use durable Nexus receipts while preserving host ownership, existing authorization and useful interrupted work.

### Fixed
- Completion prose, a zero worker exit or stale test evidence cannot satisfy current critical acceptance checks.
- Nexus verifier environments exclude inherited interpreter hooks and credentials; unsafe older verification receipts require fresh checks.
- Native evaluation collection is reserved exclusively before grading and publishes one complete receipt atomically. Check output capture is bounded, with explicit overflow, timeout and partial-stream evidence.
- Maintained Python dependency audits now block CI. Patch proposals remain visible for the separately frozen private MCP stack, whose known findings remain in an explicit advisory audit.
- Bundled third-party notices preserve upstream attribution, correct Shield provenance and distinguish declared licenses from missing upstream notice files. npm OIDC authentication remains separate from npm provenance, which is not enabled for the private build/mirror arrangement.
- Python interpreter caches are excluded from source installation and npm archives; executing a local toolkit no longer adds generated bytecode to managed framework files.

### Evidence and limits
- The nine scored replays and eighteen negative controls test the evaluation checks and failure handling; they make no model calls and do not establish model quality.
- The fixed 24-case English/French memory retrieval corpus reports 12/24 correct for lexical ranking and 24/24 for evidence ranking. This synthetic corpus includes explicit stale/conflicting cases; downstream LLM quality and causal improvement remain unmeasured.
- A real Codex CLI smoke attempt started and returned a transcript, but its host denied the requested file write. Independent verification failed and acceptance was refused. No sandbox bypass, successful Codex file edit, automatic scheduling or orphan-worker takeover is claimed.

## [0.14.0] - 2026-09-09

### Added
- `studio list` and `studio prepare` resolve installed Dev Studio routes, real instruction contents, input hashes and YAML configuration without executing an agent or writing deliverables.
- Dev Studio supplies original, self-contained procedures for all 38 workflows and six existing personas, with working entry points, declared resources and compatibility guides for earlier step paths.
- Installation diagnostics share one human/JSON report with registry-declared resources, ownership evidence, runtime limits and explicit host-managed execution capabilities.
- Optional `doctor --verify-python` checks a real provisioned environment, supported Python version and required imports within a bounded subprocess. Default diagnostics remain inspection-only.
- English-first public guides with French, Spanish and German translations cover installation, role activation, examples, updates and reviewed release history.
- Release tooling generates the npm README from shared public content, validates every translated candidate guide before publication, and verifies official npm metadata before synchronizing and deploying the website. Landing-only recovery uses the original source revision without republishing npm.

### Fixed
- Memory declares its shipped Node/file-based features; separately deployed MCP/RAG dependencies are no longer provisioned from an absent npm path.
- SEO entry points explain prompts-only operation and mark missing measurements unverified. Incomplete audits omit unsupported scores and use a report format that preserves missing evidence.
- Orchestrator, autopilot and upstream-sync notifications require a configured, authorized channel; ordinary installations report checkpoints in the session.
- The distributed npm README now includes the current reviewed release history and the official `bmad-plus.rochetta.fr` documentation links.

### Quality
- Python runtime paths are checked against package boundaries and the actual npm archive; shipped and tested SEO toolkit copies must match in file inventory and bytes.
- Regression coverage includes missing delivery resources, ownership changes, Python probe failures, unpublished release candidates and stale public content.
- Dev Studio resource graphs, aliases, input requirements, configuration, relocation and customized-file update/restore are checked against real consumer installations. Missing inputs remain explicit; the coding assistant executes the prepared instructions.
- The BMAD-METHOD 6.12 review informs selective original adaptations. The declared upstream baseline remains 6.6; no full 6.12 compatibility or standalone agent runtime is claimed.

## [0.13.0] - 2026-09-08

### Added
- Registry-derived installation now delivers the common agent spine and all seven tool adapters from one renderer, with consistent pack facts and persistent execution settings.
- Published-release discovery with `update-check` (JSON, refresh and offline modes), a 24-hour cache, and explicit project update policies. Notification is the default; automatic updates require an authorized semver range.
- `update --latest` dispatches an exact validated package through npm, rechecks policy and ownership, refuses downgrades and wrong-version children, and requests instruction reload. All generated tool adapters include one check per session.
- Managed-file hash inventories cover agents, skills, pack data and module files. Customized files are preserved; automatic updates refuse conflicts or incomplete legacy ownership. Updates are locked, backed up and recoverable with `update --restore <receipt-id> --yes`.

### Security
- Patch runtime `js-yaml` from 5.2.1 to 5.2.2 for [GHSA-pm4m-ph32-ghv5](https://github.com/advisories/GHSA-pm4m-ph32-ghv5). Production npm audit reports zero vulnerabilities for the validated lockfile.
- Update and install destinations reject redirected paths; restore validates every backup before changing files and preserves subsequent local edits.

### Fixed
- Uninstall preserves project memory, settings, modified pack files, custom IDE instructions and nonempty output. Only identifiable BMAD+ files are removed after checking for symlinks/junctions; legacy installs may retain files whose ownership cannot be established.
- Doctor and uninstall report invalid manifests with failure exit codes. Installation/removal without a terminal requires `--yes`; the npx launcher propagates child launch failures and signals.
- MCP audit entry points validate identifiers and confine filesystem operations before deletion, cloning or metadata writes. Git URL validation is shared across audit and Git tools.
- GitHub requests have connection/read timeouts. RAG ingestion uses the server interpreter and working directory without an undrained stderr pipe.

### Quality
- Distribution security audit explicitly checks production dependencies, matching its production-only install and the CI gate.
- CI now blocks on pinned Ruff correctness checks and MCP tool, evaluation-backend and memory-bridge tests. SEO DNS/HTTP tests use offline fixtures.
- JavaScript regression suite expanded to 709 tests in 31 suites, with all coverage thresholds passing. Python correctness-lint findings removed; mutable argument defaults replaced.
- Source/npm contract verifies 64 installations, 168 generated adapters, complete managed-file hashes and offline update checks. npm execution with Windows path metacharacters is covered by a real offline process test.
- Backlog projection completed with CLI safety, MCP hardening and Python-quality epics. Dependency modernization retains its existing decision gate.

## [0.12.2] - 2026-07-16

### Added — capabilities now actually delivered
- **SEO pack works from npm (was broken-on-arrival for three cycles).** The SEO Python toolkit — `seo_fetch.py`, `seo_crawl.py`, `seo_parse.py`, `seo_apis.py`, `seo_screenshot.py`, `seo_report.py` + `requirements.txt` — is now **embarked** in `src/bmad-plus/packs/pack-seo/scripts/`, so it ships in the npm tarball (`files[]="src/bmad-plus"`) and is copied into user projects by pack-copy. `install.js --provision-python` and `registry.yaml` `python_package` point at the in-pack copy; the SKILL.md's `scripts/*.py` and `agent/*.md` load paths now resolve in the shipped, flat packaged layout. Regression-gated by `tests/unit/seo-pack-shipping.test.js` (asserts every SKILL-commanded script/agent ships and the installer path stays in-pack).
- **SEO agents auto-activate.** `data/role-triggers.yaml` gained a `seo` block (Scout / Chief / Judge) so the three dedicated agents are reachable by keyword, not only by name.
- **Monitor is rebuildable from committed docs.** New `monitor/requirements.txt` pinning the modern **`google-genai`** SDK (matches `ai_analyzer.py`); `DEPLOY.md` installs `-r requirements.txt` (previously installed the deprecated `google-generativeai`) with an import sanity check. Dependabot pip entries added for `/monitor` and `/src/bmad-plus/packs/pack-seo`.

### Fixed
- **Hand-typed count drift (blocking `check:counts`):** `README.md` "360 Tests" → **472** (real suite total), `module.yaml` Dev Studio "30 workflows" → **38**, `pack-shield/SKILL.md` "85 regulatory reference files" → **79** (derived count). `check:counts` now green unarmed and armed (`BMAD_PLUS_TEST_COUNT=472`).
- **OSINT lawful-basis gate reaches every personal-data path (GRC-03, third cycle).** The Phase Router now routes the direct extraction / psychoprofile / contact-enrichment entries through the mandatory Phase −1 Lawful Basis Gate (GDPR Art. 6, plus Art. 9 for psychoprofiling); `osint-investigator.md` and `agent-shadow/SKILL.md` carry an explicit gate rule for the `[LI]/[IG]/[FB]/[PP]/[CE]` menu items. No menu item removed — the gate governs, it does not restrict lawful use. Regression-gated by `tests/unit/osint-lawful-basis-gate.test.js`.
- `SECURITY.md`: supported version `0.7.x` → **`0.12.x`**; runtime dependency count `6` → **5** (matches `package.json`).

### Testing
- **mcp-server security logic is now really tested + gated in CI (QA-02).** The dead `test_server.py` (tautological, asserted on nonexistent `_bmad/bmm/**` paths, ran in no lane) is replaced with 23 tests against a new `mcp-server/security.py` — the password policy, constant-time secret comparison, Basic-Auth parsing, and Bearer-token expiry extracted from `server.py` so they are unit-testable without fastmcp/starlette or runtime env vars. `server.py`'s auth middleware now delegates to these (behavior-identical). A blocking Python pytest lane in `ci.yml` runs them + the SEO toolkit's 69 tests (incl. `TestSSRFProtection`) on every push/PR and, via `workflow_call`, every release.
- **CLI maintenance commands are no longer untested (QA-03).** New `tests/unit/cli-commands.test.js` (11 tests) drives the real `action()` of `uninstall`, `update`, and `doctor` — previously **zero executed lines** — across not-installed exit, full install, corrupt/again-current manifests, confirm/cancel, and a real update that rewrites the manifest. Per-file `coverageThreshold` entries (60–90% lines) make the gap visible to the gate.

### Security
- **SEO crawler redirect-SSRF closed (SEC-02).** `seo_crawl.py` now follows redirects manually (`allow_redirects=False`) with a per-hop `is_safe_url` revalidation shared across all three network paths (`fetch`, `fetch_robots_txt`, `parse_sitemap`) via a `_safe_get` helper — a public URL that 302s to an internal/metadata endpoint is refused. `seo_fetch.py` was already fail-closed.
- `.gitignore`: exclude Graphify graph artifacts (`graphify-out/`, `.graphify/`, `.agents/graph/` — safeguard 7, graph indexes are strictly local) and root `.venv/` / `.pytest_cache/`.

### Verified
- `npm test` **483/483** (21 suites); Python `pytest` **92/92** (mcp-server security 23 + SEO 69); `check:counts` green (unarmed + armed 483); `eslint` 0 errors; `generate.js --check` + `generate-adapters.js --check` no drift; `py_compile` clean; `dependabot.yml` + `ci.yml` valid YAML.

## [0.12.1] - 2026-07-12

### Added
- **Portfolio brain detection** (`memory-init.js`): brain resolution now honors, in order, the `BMAD_PLUS_BRAIN` env var → a `_brain/` directory in the project dir **or any ancestor** (portfolio brain shared by sibling projects under a workspace root) → `~/.bmad-plus/brain` → `~/.claude/memory`. Previously `~/.bmad-plus/brain` always won once it existed, silently splitting memory away from an existing workspace-level brain. `.brain-link` now records a `brain_type` (`portfolio` / `bmad-global` / `claude-memory`). `resolveBrain()` is exported with 4 new unit tests; `pack-memory/shared/memory-protocol.md` documents the portfolio-brain rule.

### Fixed
- **Brain detection state machine (`memory-init.js`) — five defects (audit MEM-01..05 + JS-08):** the `projects/` index was written into `~/.bmad-plus/brain` unconditionally while identity/global-memory creation was skipped whenever any brain was detected, leaving a permanent identity-less "half brain" (now: idempotent `ensureGlobalBrain()` self-heals on every touch); `.brain-link` is now written on creation too (was: detection branch only — non-idempotent re-runs); brain candidates must be directories and `~/.claude/memory` must be non-empty (was: a stray *file* named `_brain` could be linked as a brain); project indexing now only targets the global brain when it is the linked brain (portfolio installs no longer write orphan entries); path hashing unified in `tools/cli/lib/path-hash.js` shared with `scan.js` (drive-letter casing no longer double-indexes projects); `initMemory` takes an injectable `homeDir` and the test suite runs against a temp home (was: every `npm test` polluted the real user brain — 454 junk entries live-confirmed); the install-time call is try/catch-wrapped so a read-only home warns instead of aborting pre-manifest. 15 unit tests. See `audit/2026-07-10/14-addendum-memory-init.md`.
- **GitHub Actions red on master since v0.10.0:** `package-lock.json` was missing `@emnapi/core`/`@emnapi/runtime` entries required by npm 10 (Node 20 runners) — an npm 10 vs 11 ideal-tree divergence invisible to local (npm 11) validation, including fresh clones. Lock regenerated with `npm@10`; **CI + Platform now green on master for the first time**. New standing rule: locks are regenerated with `npx npm@10 install --package-lock-only` and validated with both npm 10 and npm 11 `ci --dry-run`.
- `platform.yml`: the two adapter drift gates (`generate-adapters.js --check` and `--check --adopt`) joined the spine as blocking checks; the eval self-check job now installs its `pyyaml` dependency (it had none on the runner and failed every push).
- Dependabot: removed the dead `docker` entry for `/monitor` (no Dockerfile there — the update job failed every weekly cycle).

### Security — supply chain
- `mcp-server/Dockerfile`: base image now **pinned by multi-arch index digest** (`python:3.11.15-slim@sha256:b27df584…`) — closes the PHASE-1 "Dockerfile digest pin" residual and picks up ~18 months of CPython security patches (3.11.9 → 3.11.15).
- GitHub Actions bumped and SHA-pinned across all workflows: `checkout` v7.0.0, `setup-node` v6.4.0, `setup-python` v6.3.0.
- Python pins raised: mcp-server `uvicorn` 0.49.0, `gitpython` 3.1.50, `pyyaml` 6.0.3, `requests>=2.34.2`; seo-audit-360 `requests>=2.34.2`, `beautifulsoup4` 4.15.0, `lxml` 6.1.1; Google extensions `google-auth` 2.55.1, `google-auth-oauthlib` 1.4.0, `google-analytics-data` 0.23.0, `google-api-python-client` 2.198.0. Validated in clean venvs (install + import/parse smoke).

### Changed — dependency governance
- npm: `eslint` 9 → 10 (flat config; `@eslint/js` now a declared devDependency — it was consumed transitively and broke under eslint 10), `js-yaml` 4 → 5.2.1 (CJS export intact, full suite green), `fs-extra` 11.3.6.
- **Removed `chalk`** — declared but never imported (the CLI uses picocolors); removal beats chasing the ESM-only v5.
- Declined with rationale (dependabot `ignore` rules added): `commander` 15 (ESM-only, requires Node ≥22.12; CLI is CommonJS on Node 20), fastmcp/chromadb/sentence-transformers at ALL levels (deliberate pins — breaking across minors, zero CI coverage; joint upgrade tracked as the mcp-server ML-stack modernization task), `pypdf` majors (5.x removed `PdfMerger`, used by `gamma_report.py`), docker `python` major/minor. Dependabot queue: 26+9 PRs → **0 open**.

### Verified
- `npm test` 333/333 (16 suites); lint 0 errors under eslint 10; both `npx npm@10 ci --dry-run` and `npm ci --dry-run` green; CI + Platform workflows green on GOLDEN master.

## [0.12.0] - 2026-07-02

### Added — Load-bearing activation (north-star Pillars 3, 4, 5)
- **Pillar 4 executable:** `evals/_runner/providers.py` — a provider-neutral model gateway (anthropic / openai / generic-HTTP adapters selected by `BMAD_EVAL_PROVIDER`, default deterministic **mock** so `--self-check` and CI never hit the network). `run_agent(spec, model)` now routes through it; the eval harness genuinely runs (3/3 specs pass).
- **Pillar 3 portable via MCP:** `mcp-server/tools/memory_tools.py` exposes `memory.recall` / `memory.write` / `memory.reinforce` as MCP tools that shell out to the same `bmad mem --json` CLI (single source of truth) — MCP-capable CLIs and the CLI can never diverge. Registered additively in `server.py`.
- **Pillar 5 adopt mode:** `tools/build/generate-adapters.js --adopt` can generate the REAL repo-root adapters + AGENTS.md spine from the registry; hand-authored instructions live in `tools/build/adapters.config.js` and are injected so no tool loses content. `.gitattributes` pins LF on the adopted files (avoids the CRLF drift class). Root adoption is opt-in and NOT applied in this release.

### Fixed
- Adapter `--check` is now EOL-insensitive; `.gitattributes` pins LF on `tools/build/**` + registry so a Windows clone doesn't false-positive drift. Verified from a **fresh clone**: `npm ci` + `npm test` (333/333) + both drift-checks green.

### Verified
- `npm test` **333 passed / 16 suites**; `build:check` + `generate-adapters --check` no drift; `run.py --self-check` 3/3; edited Python parses.

## [0.11.0] - 2026-07-02

### Added — Karpathy loop CLI + multi-CLI adapters (north-star Pillars 3 & 5)
- **`bmad mem` command (Pillar 3):** `recall <query>` / `write` / `reinforce` expose the memory-journal (append/recall + Elo reward + governance guard) from the CLI, so the learning loop is usable from any driving tool. `tests/unit/memory-journal-cmd.test.js`.
- **Multi-CLI adapter generator (Pillar 5):** `tools/build/generate-adapters.js` generates the per-CLI wrappers (CLAUDE.md, GEMINI.md, `.codex/AGENTS.md`, `.cursor/rules`, `.opencode/AGENTS.md`, CONVENTIONS.md) from `registry.yaml` — counts/names computed, never typed — with a `--check` drift gate. Generated previews live under `tools/build/generated-adapters/`. `tests/unit/generate-adapters.test.js`.

### Changed — Compliance (govern, don't cut)
- **CG-02 — OSINT pack governed:** added a mandatory **Phase −1 Lawful Basis Gate** to the OSINT skill (lawful basis Art. 6, Art. 9 condition for psychoprofiles, purpose, retention, DSAR) + a lawful-basis/ROPA record template + a GDPR-OSINT reference + a governance block in the dossier template. The capability is kept in full; lawful use is now explicit and auditable. See `audit/2026-07-01/CG-RESOLUTION.md`.
- **CG-01 — trademark:** `bmad-plus` name kept by owner decision.

### Verified
- `npm test` **325 passed / 16 suites**; `npm run build:check` no drift; `generate-adapters.js --check` no drift.

## [0.10.0] - 2026-07-02

### Added — Platform-spine foundations (north-star Phase 2)
Built as **new files only** (no existing core file modified); test suite grew from 176/10 to **258 passed / 13 suites**. Cut nothing; multi-tool/multi-model preserved.

- **Registry-as-SSOT (Pillar 1) — ACTIVE:** `registry.yaml` (repo root) is now the single source of truth for all 9 packs. `tools/cli/lib/packs.js` is **generated from it** (`npm run build`), no longer hand-maintained. `tools/build/generate.js` provides the generator + `npm run build:check` drift gate; `tests/unit/generate.test.js` (14 tests) proves the generated `PACKS`/`PACK_ORDER`/`EXPECTED_AGENTS` strictly equal the shipped module. This kills the 5-place pack-registry drift at its root.
- **Python provisioning (Pillar 2):** `tools/cli/lib/python-provision.js` — detect python≥3.11, pick uv/pipx/venv, create isolated env, install requirements, verify entry (shell-safe, testable).
- **Karpathy learning layer (Pillar 3):** `tools/cli/lib/memory-journal.js` — `journal.ndjson` append/recall, Elo/decayed reward update (eval+acceptance+ci), governance guard (promotions PROPOSED, never auto-applied).
- **Eval harness (Pillar 4 — the moat):** `evals/` schema + Forge/Shield/Sentinel golden specs + fixtures + `run.py --self-check`, provider-neutral model backend seam.
- **CI:** `.github/workflows/platform.yml` — registry drift-check + eval self-check, blocking, SHA-pinned.

Pillar 1 is wired (packs.js generated + `npm run build`/`build:check`). Remaining integration (provisioning called from install, memory exposed via MCP, generated multi-CLI adapters) lands next as its own tested commit — see `audit/2026-07-01/PHASE-2-STATUS.md`.

## [0.9.2] - 2026-07-01

### Security — Phase 1 remediation (exploitable findings)
- **RCE closed** (`ci_cd.py`): command allowlist now uses exact-token matching (shlex.split) + realpath/commonpath containment instead of prefix/`startswith` — defeats argument injection (`make -f attacker.mk`) and sibling-path bypass; `shell=False` throughout; dead Makefile fallback removed.
- **SSRF hardened** (`seo_fetch.py`): fails **closed** on DNS error, blocks private/loopback/reserved/link-local IPs (incl. IPv4-mapped IPv6), re-validates every redirect hop manually.
- **Stored + DOM XSS closed** (`seo_report.py`, `dashboard.html`): all audited/external values HTML-escaped in the report; dashboard renders via `textContent`/`createElement` + `addEventListener` instead of `innerHTML`/inline `onclick`.
- **MCP server** (`server.py`): constant-time `hmac.compare_digest` for token + dashboard password; app assembled in module-level `create_app()` so `uvicorn server:app` runs with auth intact; dead `verify_mcp_token` removed; rate-limit map eviction.
- **XXE**: `seo_crawl.py` hard-fails without `defusedxml` (no unsafe stdlib fallback).

### Supply chain
- `requests>=2.32.4` (CVE-2024-35195) across all requirements files.
- `PyPDF2`→`pypdf==4.3.1` (dep + consumer import in `gamma_report.py`).
- `defusedxml==0.7.1` added; Dockerfile non-root user + tag pin; docker-compose off `:latest`; GitHub Actions pinned to commit SHAs; Dependabot covers pip + docker + github-actions.

### Fixed — robustness
- Non-destructive install (backs up existing CLAUDE/GEMINI/AGENTS.md); marker-based uninstall; IDE-scoped autoconfig; `doctor` no longer emits false "Missing agent" warnings; guarded manifest `JSON.parse`; Windows-safe project-path hashing; hardened `validateUserName`; lazy RAG model load; async gamma polling; repo-URL validation; `git_ops` path confinement.

### Notes
- Documented residual follow-ups (SSRF crawler-class redirect hops, DNS-rebinding IP pinning, Dockerfile digest pin) are tracked in `audit/2026-07-01/PHASE-1-STATUS.md`.
- Verified: `npm test` 176/176, `npm run lint` 0 errors, all edited Python parses; SEO report smoke-tested (renders + XSS escaped).

## [0.9.1] - 2026-07-01

### Fixed — Credibility (honest status)
- **Real CI on push/PR** (`.github/workflows/ci.yml`): lint + test + npm audit, all blocking. Previously the only workflow ran at release-tag and swallowed failures with `|| echo`.
- **Test harness repaired**: mock ESM `@clack/prompts` so Jest loads the autoconfig suite — `npm test` now genuinely passes (176 tests, 10/10 suites). It did not before.
- **Lint restored**: added flat `eslint.config.js` (ESLint v9); removed legacy `.eslintrc.json` + deprecated `--ext`. `npm run lint` runs with 0 errors.
- **Lockfile resynced** to the correct version with full devDependency tree — `npm ci` works from a clean clone.
- Publish workflow no longer masks `npm publish` failures; npm audit is blocking.
- Removed hardcoded VPS IP from `mcp-server/server.py` docstring.

### Documentation — Honesty correction
- Removed the unverifiable **"143 tests / 0 vulnerabilities / Score A+"** badges from README and README-DIST.
- Fixed the corrupted version-history table (0.9.0/0.8.0 were duplicated).
- **Note on 0.9.0 below:** the "64/64 fixed, score A+" and "auth on all endpoints" claims in the 0.9.0 entry were **overstated**. A 2026-07-01 adversarial re-audit (see `audit/2026-07-01/`) found 102 open findings and re-graded the project **C+**. The MCP token *is* checked by middleware on `/sse` and `/messages/`, but the prior "all endpoints" phrasing and the A+ score were not accurate. This release begins the honest remediation.

## [0.9.0] - 2026-06-24

### Security
- Full audit remediation: 64/64 findings fixed, score C- → A+
- P0: Command injection eliminated (execSync → spawnSync in CLI entry point)
- P0: MCP Server authentication added (token-validated middleware on all endpoints)
- CI/CD hardened: PAT removed, force-push eliminated, npm audit gate blocking
- MCP allowlist hardened, path traversal protection, URL hostname validation
- VPS IP → env var, TLS deployment docs, SSRF/XXE protection
- 0 npm audit vulnerabilities

### Changed
- Shared PACKS module — single source of truth for all 9 packs
- install.js 740→300 lines: extracted memory-init.js + pack-copy.js
- print() → logging, time.sleep → asyncio.sleep, empty catch blocks filled
- Dynamic version in i18n.js (reads from package.json)

### Removed
- Duplicate agents/pack-{seo,animated,backup}/ directories

### Documentation
- Maker + Zecher in all config files, CHANGELOG v0.7.2 added
- French README fix, version history synced to all translations
- 7 audit reports in audit/ folder

### Tests
- 143/143 tests passing

## [0.8.0] - 2026-06-24

### Added
- 3 new packs: pack-animated (web animation agent), pack-backup (universal backup agent), pack-seo (full SEO audit — 15 files with agents, refs, templates, playbooks)
- `extract_frames.py` script for animated-website (263 lines, ffprobe/ffmpeg)

### Security
- P0 remediation: fix command injection, path traversal, token-in-URL, wildcard hosts, error leak (Shield GRC v2.0)
- CI: add npm audit gate with continue-on-error, remove silent-fail pattern

### Changed
- README.de.md: full sync (+131 lines) — Pack System, Autopilot, Project Structure, Credits
- All Torah-named references removed from Dev Studio, module.yaml, READMEs
- Dev Studio: cleaned references in orchestrator, bwml-spec, upstream-sync
- process-info.md: updated (oveanet-pack not in npm package)
- CI: Windows %TEMP% → tmp/ in .npmignore and CI workflow
- Badge shields: version 0.7.5 → 0.8.0 across all 5 READMEs

### Fixed
- Broken TOC anchor links across all 5 READMEs (#the-56-agents)
- oveanet ↔ .agents mirror directories sync (31 files)

### Tests
- 143/143 tests passing ✅

## [0.7.5] - 2026-05-17

### 🩺 Quality & Compliance

### Added
- **MIT LICENSE** — Proper license file matching `package.json` declaration
- **PACKS↔module.yaml sync check** — New Check 9 in `npx bmad-plus doctor` that cross-validates install.js PACKS object against module.yaml packs, preventing invisible pack bugs
- **30 new unit tests** — Total now 97:
  - `scan.js` module validation (markers, skip dirs, options)
  - `autoconfig.js` function checks (detectStack, analyzeStructure, calculateHealth, recommendPacks)
  - `memory.js` subcommand and health score validation
  - PACKS↔module.yaml bidirectional sync (count + key match)
  - LICENSE file integrity
- **Global brain consolidation** — Promoted cross-project wisdom:
  - 1 lesson (PowerShell UTF-8 corruption)
  - 2 decisions (anti-regression protocol, i18n-first CLI)
  - 2 patterns (dual-tier memory, surgical edit protocol)

## [0.7.4] - 2026-05-17

### 🧠 Smart Autoconfig

### Added
- **`npx bmad-plus autoconfig`** — Smart project bootstrap:
  - **Existing projects**: analyzes stack, structure, health; auto-selects packs; populates memory
  - **New projects**: interactive wizard (type + description); initializes everything
  - Auto-preserves existing IDE configs (`--tools none` when configs detected)
  - Writes `context.md` with full project analysis for agent continuity
  - Shows contextual recommendations ("Talk to Forge to...", "Talk to Sentinel to...")

### Fixed
- `--tools none` installer crash (undefined IDE name)

## [0.7.3] - 2026-05-17

### 🎨 Scan UX Improvements

### Added
- **Scan legend** — Color-coded status legend displayed before the project table
- **`--active-days <n>`** — Custom threshold for "active" status (default: 30 days)
- **`--paused-days <n>`** — Custom threshold for "paused" status (default: 180 days)

## [0.7.2] - 2026-05-17
### Fixed
- `scan` command: `bmad-plus scan <path>` now accepts a positional path argument

## [0.7.1] - 2026-05-17

### 🛠️ CLI Commands & Guardrails Injection

### Added
- **`npx bmad-plus scan [path]`** — Interactive project scanner
  - Recursive directory scan with stack auto-detection (Node.js, Rust, Python, Go, PHP, Ruby, Java)
  - Framework detection (Next.js, Nuxt, React, Vue, Svelte, Express, Electron, Tauri)
  - Status tracking (active/paused/archived based on last modified)
  - Interactive validation: index all, select, or skip
  - Auto-generates `projects-index.md` in global brain
- **`npx bmad-plus memory status`** — Memory health report
  - Shows project memory + global brain status
  - Entry counts, last modified dates, health score
  - Brain link detection
- **`npx bmad-plus memory export`** — Export brain as portable Markdown archive
- **Karpathy Guardrails injection** — 4 principles auto-injected into CLAUDE.md/GEMINI.md/AGENTS.md when Memory pack is installed
- **i18n** — Memory + Dev Studio keys for EN and FR (other languages use fallback)

## [0.7.0] - 2026-05-17

### 🧠 Pack Memory — Persistent Brain

### Added
- **Pack Memory** — Persistent cross-session memory system with brain detection
  - 🧠 **Zecher Agent** (זכר, "remembrance") — Memory archivist for consolidation, project scanning, context recall
  - 📁 **Project Memory** (`.agents/memory/`) — decisions.md, lessons.md, patterns.md, context.md, sessions/
  - 🌐 **Global Brain** (`~/.bmad-plus/brain/`) — Cross-project knowledge, identity, project index
  - 🔍 **Project Scanner** — Scan directories/disks, detect stacks, interactive validation, auto-index
  - 🛡️ **Karpathy Guardrails** — 4 behavioral principles (Think, Simplify, Surgical, Goal-driven) woven into agents
  - 📋 **Memory Protocol** — Complete read/write rules for when agents use memory
  - 🔗 **Brain Detection** — Detects existing `_brain/`, `~/.claude/memory/`, links instead of overwrites
  - 📝 **6 templates** — decisions, lessons, patterns, context, session-handoff, identity.yaml

### Changed
- CLI installer: brain detection step (4.5) with merge-safe logic
- IDE config generation: Zecher agent listed when memory pack selected
- Install guide: memory-specific examples (Zecher commands)

## [0.6.0] - 2026-05-17

### 🏗️ Pack Dev Studio — Full Software Development Lifecycle

### Added
- **Pack Dev Studio** — 6 specialized agents + 30 workflows covering the complete SDLC
  - 📊 **Analysis** (8): Miriam (Business Analyst), Huldah (Tech Writer), Product Brief, PRFAQ, Market/Domain/Technical Research
  - 📋 **Planning** (7): Yosef (Product Manager), Rachel (UX Designer), PRD Create/Edit/Validate, UX Design
  - 🏗️ **Architecture** (5+9 steps): Bezalel (System Architect), Create Architecture (8-step workflow), Epics & Stories, Readiness Check
  - 💻 **Implementation** (12): Oholiab (Senior Engineer), Sprint Planning, Dev Story (TDD cycle), Code Review, Quick Dev, Investigate
  - 🔧 **Utilities** (12): Distillator, Party Mode, Adversarial Review, Edge Case Hunter, Editorial Reviews, Advanced Elicitation
- **BWML** (BMAD+ Workflow Markup Language) — Proprietary DSL extending BMAD v6 XML with 12 new primitives:
  `<agent>`, `<parallel>`, `<loop>`, `<validate>`, `<guard>`, `<emit>`, `<context>`, `<memory>`, `<escalate>`, `<retry>`, `<fallback>`, `<metric>`
- **Dev Studio Orchestrator** — Intelligent routing across 5 phases with BWML-powered workflow definitions
- **Torah-named Personas** — Agents named after Torah figures matching their roles: Miriam, Huldah, Yosef, Rachel, Bezalel, Oholiab
- **Upstream Sync** — Tracking config for BMAD-METHOD v6.6.0 updates (commit `0f852a3`)
- **64 files** — 59 .md skills, module-help.csv, BWML spec, orchestrator, README, upstream-sync

### Changed
- **module.yaml** — Added dev-studio pack with 5 categories and cohabitation warning for Core pack
- **install.js** — IDE configs now include 6 Torah-named agents when Dev Studio is selected
- **Version reference** — Updated from BMAD-METHOD v6.2.0 to v6.6.0

## [0.5.0] - 2026-05-17

> **Correction (2026-07-15)** — as published, this section announced "38 expert compliance agents"
> and "85 Reference Files". Both were false on the day they were written, so they are corrected
> below rather than preserved. What v0.5.0 shipped has not changed: **27 compliance agents across
> 6 categories, plus 11 GDPR & AI Act workflows**. 38 was those two different things summed into
> one dimension — the per-category breakdown below (5+6+6+4+3+3 agents, then 11 workflows) always
> added up to 27+11 and contradicted its own headline. The pack has 79 reference files and always
> has (79 added at once, none ever removed). Verified three ways: `registry.yaml`, the files on
> disk, and `git ls-files`. Now enforced by `tools/build/check-counts.js`.

### 🛡️ Pack Shield — GRC Compliance (27 agents + 11 workflows)

### Added
- **Pack Shield** — 27 compliance agents across 6 categories, plus 11 GDPR & AI Act workflows, covering 25+ regulatory frameworks
  - 🔐 **Data Privacy** (5): GDPR, CCPA/CPRA, LGPD, DPDPA, ISO 27701
  - 🛡️ **Cybersecurity** (6): ISO 27001, NIST CSF 2.0, NIST 800-53, CIS Controls v8, NIS2, ISM
  - 🏢 **Industry Compliance** (6): SOC 2, PCI DSS v4.0, HIPAA, SWIFT CSP, DORA, FedRAMP
  - 🔒 **Defense & Export** (4): CMMC 2.0, ITAR, EAR, TSA
  - 🤖 **AI Governance** (3): EU AI Act, ISO 42001, NIST AI RMF
  - ♿ **Accessibility & ESG** (3): WCAG, Section 508, CSRD
  - 📋 **GDPR & AI Act Workflows** (11): DPIA, Breach Response, LIA, Privacy Notices/Policies, Cookie Compliance, AI Act Classification/Roles/FRIA/Incidents
- **Shield Orchestrator** — Intelligent routing across all 27 agents and 11 workflows with cross-framework mapping
- **79 Reference Files** — Deep regulatory knowledge extracted from upstream Claude Skills archives
- **3 Shared Templates** — Gap Analysis, Cross-Framework Mapper, Audit Report
- **Upstream Sync System** — Tracking configuration for Sushegaad GRC skill updates
- **module.yaml** — Full shield pack definition with 7 category blocks — the 6 agent categories plus a `workflows` block — each carrying an `agents:` list
- **CLI Integration** — Shield pack selectable in `npx bmad-plus install` with 3 localized example commands
- **IDE Config** — Shield agent advertised in generated AGENTS.md/GEMINI.md

### Changed
- **install_packs** — All packs now listed in multiselect (seo, backup, animated were missing)
- **module.yaml** — Replaced old `audit` (coming_soon) stub with fully realized `shield` pack

### Attribution
- Based on [Claude Skills for GRC](https://github.com/Sushegaad/Claude-Skills-Governance-Risk-and-Compliance) by Hemant Naik — MIT License
- GDPR/EU AI Act workflows inspired by [Lawve.ai](https://lawve.ai) professional skills catalog

---

## [0.4.4] - 2026-05-17

### 🔧 Encoding Fix + i18n Complete + Tests

### Fixed
- **UTF-8 encoding** — Fixed double-encoding corruption in `i18n.js` caused by PowerShell `Set-Content`
- **Credits URL** — Now points to public repo `github.com/lrochetta/BMAD-PLUS`
- **npm re-publish** — v0.4.3 had corrupted Unicode on npm; this release replaces it

### Added
- **Complete i18n** — CLI guide strings (commands, examples) now translated in all 10 languages (no more EN fallbacks)
- **Unit tests** — 53+ tests covering i18n, CLI modules, package.json integrity, module.yaml, source files, version consistency
- **`npm test`** — Jest test script added to package.json

---

## [0.4.3] - 2026-05-17

### 🔧 CLI Commands + Security Hardening + UX Enhancements

### Added
- **`bmad-plus update`** — Update agents & skills while preserving config, IDE configs, and output directories
- **`bmad-plus doctor`** — Check installation integrity (version, agents, configs, pack health)
- **Internationalized `uninstall`** — Uses i18n system from install manifest language (10 languages)
- **Credits at startup** — Author attribution displayed immediately when installer launches
- **Enriched post-install guide** — CLI commands section + pack-specific usage examples in selected language
- **i18n strings for update/uninstall/doctor** — EN, FR, ES, DE, PT-BR, RU, ZH, HE, JA, IT
- **CLI guide strings** — `guide_cli_title`, `guide_examples_title`, pack examples for SEO/Backup/Animated/OSINT

### Fixed
- **Security** — Added `mcp-server/.env` to `.gitignore`, created `.env.example` template
- **Manifest version** — Now reads from `package.json` dynamically (was hardcoded `0.4.0`)
- **`module.yaml` sync** — Added missing SEO, Backup, Animated pack definitions
- **`package.json` cleanup** — Removed `oveanet-pack` from `files[]` (already excluded by `.npmignore`)
- **CI/CD reliability** — Removed `continue-on-error` from npm publish step
- **Comment accuracy** — Updated "9 languages" → "10 languages" in install.js header
- **Installer title** — Now reads version from `package.json` dynamically

### Changed
- **Dependencies** — Updated `@clack/prompts` 1.1.0 → 1.4.0, `fs-extra` 11.3.4 → 11.3.5
- **npm scripts** — Added `update:bmad` and `doctor:bmad` scripts

---

## [0.4.2] - 2026-03-19

### 📦 Public Packs — SEO/Backup/Animated now in npm

### Added
- **Public pack agents** — SEO Audit 360, Universal Backup, Animated Website agent files now included in npm package
- Agent files copied from `oveanet-pack/` to `src/bmad-plus/agents/pack-seo/`, `pack-backup/`, `pack-animated/`
- Installer `packDir` system replaces `oveanetAgent` for proper npm distribution

---

## [0.4.1] - 2026-03-19

### 🌐 CLI Internationalization + DevOps Hardening

### Added
- **10-language CLI installer** — EN, FR, ES, DE, PT-BR, RU, ZH, HE, JA, IT with language selector at startup
- **CI/CD pipeline** — `publish-distribution.yml` GitHub Action (Golden → Public repo scrubbing)
- **`.npmignore`** — Excludes private directories from npm package
- **`/deploy` workflow** — Mandatory pre-deployment checklist
- **Post-install guide** — Enriched with all packs (SEO, Backup, Animated Website)

### Fixed
- **Security** — Purged `secrets/github_pat.txt` from git history, fixed `.gitignore` UTF-16 corruption
- **Version badges** — Updated from 0.1.0 → 0.4.1 across all 5 READMEs
- **Project structure** — Updated trees in both Golden and Distribution READMEs

---

## [0.4.0] - 2026-03-19

### 🏢 SEO Engine — Enterprise Extensions (Sprint 4)

### Added
- **Google Search Console extension** — OAuth2 client for organic search data (queries, pages, coverage, sitemaps)
- **Google Analytics 4 extension** — GA4 Data API client for organic traffic, landing pages, and engagement metrics
- Both extensions include setup guides, Python clients, and separate requirements

### Notes
- Extensions are **optional** and require OAuth2 setup (see `EXTENSION.md` in each directory)
- Core SEO Engine (SKILL.md + 3 agents + Python toolkit) works without extensions
- GSC and GA4 share OAuth2 credentials for simplified auth flow

---

## [0.3.3] - 2026-03-19

### 🧪 SEO Engine — Quality & Security (Sprint 3)

### Added
- **Unit tests** — 50 pytest tests covering all Python scripts (fetch, parse, crawl, APIs)
- **Pre-commit hook** — `hooks/seo-check.sh` validates HTML for title, meta, alt, H1 before commit
- **Audit JSON schema** — `ref/audit-schema.json` standardized export format for dashboard/API integration
- **Test fixture** — `tests/fixtures/sample_page.html` with known SEO elements

---

## [0.3.2] - 2026-03-19

### 📊 SEO Engine — Reports, Competitor & Hreflang (Sprint 2)

### Added
- **seo_report.py** — Professional HTML report generator with inline SVG radar chart, color-coded issue cards, quick wins section, and print-friendly CSS
- **Benchmarker role** — Added to Chief agent for `/seo competitor` command (side-by-side site comparison with delta scoring)
- **hreflang-rules.md** — Complete hreflang audit reference with 7 validation rules, 6 common error patterns, and 12-point checklist

---

## [0.3.1] - 2026-03-19

### 🔧 SEO Engine Enhancements (Sprint 1)

### Added
- **SKILL.md orchestrator** — Single entry point routing 15 `/seo` commands to the right agents
- **seo_apis.py** — Google APIs client (PageSpeed Insights, CrUX field data, Rich Results Test)
- **requirements.txt** — Python dependencies (requests, beautifulsoup4, lxml)
- **install.sh + install.ps1** — Cross-platform dependency installer with venv support

---

## [0.3.0] - 2026-03-19

### 🚀 SEO Engine v2.0 — Complete Rewrite

### Added
- **3 multi-role SEO agents** (replacing single monolithic agent):
  - 🔎 **Scout** — Technical scanner (Crawler, Inspector, Photographer)
  - ⚖️ **Judge** — Content & AI analyst (Content Expert, Schema Master, GEO Analyst)
  - 👑 **Chief** — Strategist & reporter (Scorer, Strategist, Reporter)
- **4 Python scripts** (new toolkit):
  - `seo_fetch.py` — Secure HTTP fetcher with SSRF protection and multi-UA support
  - `seo_parse.py` — HTML parser for meta, schema, links, images, word count
  - `seo_crawl.py` — Recursive mini-crawler with sitemap parsing and orphan detection
  - `seo_screenshot.py` — Playwright viewport screenshots with above-fold analysis
- **6 reference documents**:
  - Core Web Vitals 2026 thresholds (LCP subparts, INP, CLS)
  - Schema.org v29.4 type catalog with deprecation status
  - E-E-A-T scoring grid (100-point evaluation)
  - GEO signals for AI search optimization (Google AI Overviews, ChatGPT, Perplexity)
  - Quality gates with content thresholds by page type
  - 14 ready-to-use JSON-LD schema templates
- **6-phase audit workflow** with PageSpeed perfection loop
- **SEO Health Score (0–100)** with 7 weighted categories
- **Auto-generated code fixes** for common SEO issues
- **13 user commands** (`/seo full`, `/seo quick`, `/seo pagespeed`, etc.)
- **Monitoring system** with historical score comparison

### Changed
- SEO Audit 360 pack upgraded from v1.0 to v2.0
- Architecture: single SKILL.md → 3 specialized agents with parallel execution

### Preserved
- `pagespeed-playbook.md` — Battle-tested oveanet.ch PageSpeed optimization loop
- `checklist.md` — Original PageSpeed perfection checklist

---

## [0.2.0] - 2026-03-18

### 🔀 Oveanet Fusion

### Added
- **3 new utility packs** from oveanet-agents:
  - 🔍 **SEO Audit 360** — 9-category audit for search engines + AI engines (by Oveanet)
  - 🗂️ **Universal Backup** — Timestamped ZIP backup with smart exclusions (by Oveanet)
  - 🎬 **Animated Website** — Luxury scroll-driven website from video (by Oveanet)
- `oveanet-pack/` directory as source for oveanet agent content
- Oveanet sync documentation in `process-info.md`

### Changed
- Installer now shows 7 packs (Core + OSINT + Maker + Audit + SEO + Backup + Animated)
- `package.json` includes `oveanet-pack` in npm distribution

### Removed
- `pour etudier/` directory (content migrated to `oveanet-pack/`)

---

## [0.1.3] - 2026-03-18

### 🔧 Cross-Platform Fix

### Fixed
- LF line endings for `bin` scripts (fixes `npx` execution on macOS/Linux)
- Added `.gitattributes` to enforce LF on executable scripts

---

## [0.1.2] - 2026-03-17

### 📝 Credits Update

### Changed
- Author credits translated to English in CLI installer and READMEs
- Added LinkedIn link to credits section

---

## [0.1.1] - 2026-03-17

### 👤 Author Attribution

### Added
- Laurent Rochetta credit in `README.md`, `README-DIST.md`, and CLI success message
- GitHub and LinkedIn links in credits section

---

## [0.1.0] - 2026-03-17

### 🎉 Initial Release — Foundation

First release of BMAD+, an augmented fork of BMAD-METHOD v6.2.0.

### Added

#### Core Module (`src/bmad-plus/`)
- **module.yaml** — Module configuration with execution mode, auto-role activation, parallel execution, and modular pack system
- **module-help.csv** — Contextual help for all 8 registered skills/agents

#### 5 Multi-Role Agents
- **Atlas (Strategist)** — Fuses Analyst + PM into 2 switchable roles with auto-activation
- **Forge (Architect-Dev)** — Fuses Architect + Dev + Tech Writer into 3 switchable roles
- **Sentinel (Quality)** — Fuses QA + UX Designer into 2 switchable roles
- **Nexus (Orchestrator)** — Fuses SM + Quick-Flow + new Autopilot Controller + new Parallel Supervisor (4 roles)
- **Shadow (OSINT)** — Converted from legacy XML agent to BMAD+ v6 format (pack: osint)

#### 3 Custom Skills
- **bmad-plus-autopilot** — Full pipeline automation (Discovery → Build → Ship) with configurable checkpoints
- **bmad-plus-parallel** — Multi-agent parallel execution with orchestrator supervision (launch/stop/restart/reallocate/escalate)
- **bmad-plus-sync** — Upstream synchronization via VPS MCP Server

#### Auto-Activation System
- **role-triggers.yaml** — 3-level intelligent role switching:
  - Level 1: Pattern matching (keywords in user requests)
  - Level 2: Contextual analysis (domain detection during work)
  - Level 3: Reasoning chains (logical discoveries during execution)

#### Modular Pack System
- **Core pack** (required) — 4 agents, 3 skills, role-triggers
- **OSINT pack** (optional) — Shadow agent + OSINT investigation skills
- **Maker pack** (optional) — Maker meta-agent for creating new BMAD+ compatible agents (4-phase pipeline: Discovery → Design → Generation → Validation)
- **Audit pack** (coming soon) — Shield agent placeholder
- Multi-select installer menu with per-pack API key requirements

#### `npx bmad-plus install` CLI
- Interactive installer with pack selection, IDE auto-detection, user config
- Contextual post-install guide adapted to installed packs
- `--packs`, `--yes`, `--tools`, `--directory` flags for non-interactive use
- Uninstall command: `npx bmad-plus uninstall`

#### Monitoring System (`monitor/`)
- **weekly-check.py** — Weekly upstream monitoring script (cron)
- **ai_analyzer.py** — Gemini API-powered diff analysis (compatible/review/breaking)
- **notifier.py** — WhatsApp notifications via Evolution API + email fallback
- **mcp_bridge.py** — Bridge to Audit 360° MCP Server for VPS git/github operations
- **docker-compose.yml** — Evolution API container configuration
- **config.example.yaml** — Configuration template

#### Multi-IDE Support
- **CLAUDE.md** — Claude Code configuration
- **GEMINI.md** — Gemini CLI configuration
- **AGENTS.md** — Codex CLI / OpenCode configuration

#### Integration
- Integrated existing **osint-agent-package** (Shadow agent, 55+ Apify actors, 7 APIs)
- Integrated existing **mcp-server** (Audit 360° with 35 tools) via MCP Bridge

### Upstream Compatibility
- Based on BMAD-METHOD v6.2.0 (2026-03-15)
- Compatible with core versions 6.0.0 — 7.0.0
- Replaces `bmm` module while keeping core skills

---

*For earlier history, see the upstream [BMAD-METHOD CHANGELOG](https://github.com/bmad-code-org/BMAD-METHOD/blob/main/CHANGELOG.md).*

<!-- Version links point to the npm release page. The public repository is a single snapshot, so per-version compare links are not available. Not published on npm: 0.15.0, 0.11.0, 0.10.0, 0.1.2. -->

[0.17.1]: https://www.npmjs.com/package/bmad-plus/v/0.17.1
[0.17.0]: https://www.npmjs.com/package/bmad-plus/v/0.17.0
[0.16.0]: https://www.npmjs.com/package/bmad-plus/v/0.16.0
[0.14.0]: https://www.npmjs.com/package/bmad-plus/v/0.14.0
[0.13.0]: https://www.npmjs.com/package/bmad-plus/v/0.13.0
[0.12.2]: https://www.npmjs.com/package/bmad-plus/v/0.12.2
[0.12.1]: https://www.npmjs.com/package/bmad-plus/v/0.12.1
[0.12.0]: https://www.npmjs.com/package/bmad-plus/v/0.12.0
[0.9.2]: https://www.npmjs.com/package/bmad-plus/v/0.9.2
[0.9.1]: https://www.npmjs.com/package/bmad-plus/v/0.9.1
[0.9.0]: https://www.npmjs.com/package/bmad-plus/v/0.9.0
[0.8.0]: https://www.npmjs.com/package/bmad-plus/v/0.8.0
[0.7.5]: https://www.npmjs.com/package/bmad-plus/v/0.7.5
[0.7.4]: https://www.npmjs.com/package/bmad-plus/v/0.7.4
[0.7.3]: https://www.npmjs.com/package/bmad-plus/v/0.7.3
[0.7.2]: https://www.npmjs.com/package/bmad-plus/v/0.7.2
[0.7.1]: https://www.npmjs.com/package/bmad-plus/v/0.7.1
[0.7.0]: https://www.npmjs.com/package/bmad-plus/v/0.7.0
[0.6.0]: https://www.npmjs.com/package/bmad-plus/v/0.6.0
[0.5.0]: https://www.npmjs.com/package/bmad-plus/v/0.5.0
[0.4.4]: https://www.npmjs.com/package/bmad-plus/v/0.4.4
[0.4.3]: https://www.npmjs.com/package/bmad-plus/v/0.4.3
[0.4.2]: https://www.npmjs.com/package/bmad-plus/v/0.4.2
[0.4.1]: https://www.npmjs.com/package/bmad-plus/v/0.4.1
[0.4.0]: https://www.npmjs.com/package/bmad-plus/v/0.4.0
[0.3.3]: https://www.npmjs.com/package/bmad-plus/v/0.3.3
[0.3.2]: https://www.npmjs.com/package/bmad-plus/v/0.3.2
[0.3.1]: https://www.npmjs.com/package/bmad-plus/v/0.3.1
[0.3.0]: https://www.npmjs.com/package/bmad-plus/v/0.3.0
[0.2.0]: https://www.npmjs.com/package/bmad-plus/v/0.2.0
[0.1.3]: https://www.npmjs.com/package/bmad-plus/v/0.1.3
[0.1.1]: https://www.npmjs.com/package/bmad-plus/v/0.1.1
[0.1.0]: https://www.npmjs.com/package/bmad-plus/v/0.1.0
