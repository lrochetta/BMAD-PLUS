# Release score

One score per measured BMAD+ build, kept forever in an append-only history, so that
every release can be set against the previous one and a regression is told apart
from noise. The score answers one question: does this build still do what we expect
from it, as well as or better than the last one?

| Part | Path |
| --- | --- |
| Orchestration (runs on the test server) | `evals/release-score/measure.sh` |
| Scoring, history and comparison (no model calls) | `evals/_runner/release_score.py`, tests in `evals/_runner/test_release_score.py` |
| End-to-end trial request | `evals/release-score/trial.yaml` |
| History, one JSON object per line | `evals/history/release-scores.jsonl` |
| Maintainer procedure | `.agents/workflows/measure-and-score.md` |

## What a score measures

| Dimension | Source | Pass or compare rule | Cost | Where |
| --- | --- | --- | --- | --- |
| `gates` | lint, format, build, adapters, counts, triggers, egress, action pins, publication content and candidate, review bench, website `node:test`, install contract, eval structural and scored gates | every gate exits 0 | free, about 5 min | node:20 container |
| `tests` | the full Jest run with coverage (its `--json` report) | no failure, no broken suite; a smaller total is flagged | free, about 3 min | node:20 container |
| `activation` | `evals/activation`: one read-only session per case, rate and expected rate overall, per pack and per language, one letter per case (`e` expected, `a` accepted, `m` missed, `x` error) | rate difference against the noise band (below) | about 0.65 to 0.85 USD, about 25 min (haiku, 40 sessions) | activation container |
| `stability` | the cases whose activation differs from the baseline, run again `SCORE_REPEATS` times (3) | confirms or dismisses each flip | about 0.35 to 0.50 USD for 9 cases x 3 | activation container |
| `trial` | one natural request with write tools (`trial.yaml`) in a fresh install | session ends normally, an expected skill opens before the first write, every expected file exists | about 0.45 USD, about 70 s (sonnet) | activation container |
| `upgrade` | install `SCORE_UPGRADE_FROM` (0.23.0), then update to the build, plain and with a locally edited `CLAUDE.md`; optionally the activation suite in the updated project | each check meets the expectation written next to it (`=0`, `>=1`, `>0`, `info`) | free; about 0.70 USD with the activation | activation container |

A full paid measurement costs about 2.20 to 2.50 USD and takes about an hour.

## Score format

`release_score.py build` writes `release-score.json`; the history keeps the same
object on one line.

```json
{
  "schema_version": 1,
  "id": "0.28.0@2026-12-02",
  "project": "bmad-plus",
  "label": "0.28.0",
  "measured_on": "2026-12-02",
  "source": { "commit": "94e0e58", "package": "bmad-plus-0.28.0.tgz" },
  "dimensions": {
    "gates": { "status": "pass", "passed": 16, "total": 16, "items": [{ "id": "lint", "status": "pass", "exit": 0, "seconds": 14 }] },
    "tests": { "status": "pass", "total": 3104, "passed": 3103, "failed": 0, "skipped": 1, "broken_suites": 0 },
    "activation": {
      "status": "complete",
      "suite": { "cases_sha256": "533711ed…", "cases": 40 },
      "host": "claude-code 2.1.332 (Claude Code)", "model": "haiku",
      "runner": { "tools": "Read,Glob,Grep,Skill", "max_turns": 8 },
      "overall": { "observed": 40, "activated": 29, "expected": 28 },
      "by_pack": { "core": { "observed": 11, "activated": 9, "expected": 9 } },
      "by_lang": { "fr": { "observed": 19, "activated": 14, "expected": 14 } },
      "cases": { "landing-page-en": "e", "keep-look-en": "m" },
      "cost_usd": 0.837
    },
    "stability": { "runs": 3, "cases": { "stories-fr": { "activated": 1, "runs": 3 } }, "cost_usd": 0.4845 },
    "trial": { "status": "pass", "id": "three-looks-fr", "skills_opened": ["pack-design", "design-moodboard"], "files": 12, "missing_files": [], "cost_usd": 0.4455, "duration_s": 71 },
    "upgrade": { "status": "fail", "from": "0.23.0", "variants": { "edited": { "routing_table": { "value": 0, "expect": ">=1", "ok": false } } }, "failed": ["edited.routing_table"] }
  },
  "cost_usd": 1.767,
  "notes": []
}
```

A dimension that was not measured is absent. Counts are kept, never percentages, so
that the band below can be computed again from the history.

## Which models measure

- **Default: haiku.** Every measurement (activation, repeats, upgrade) runs on haiku: it is the cheapest model and the most sensitive to routing gaps.
- **Escalate to the two large models** (Opus 5.5 `claude-opus-5-5` and Fable `claude-fable-5-2`, or their current successors) in two cases:
  1. a confirmed regression or failure on haiku (a case that flips after repeats, a failed trial or upgrade): run the same activation suite on both large models, for the baseline and the new build, to tell a routing defect (it fails on every model) from a small-model limit (only haiku fails);
  2. every major update (a minor or major version bump, or a change to routing, skills or the installer layout): run the full suite on both large models before publishing, even when haiku is clean.
- Each model is its own series: a run is compared only with a run on the same model (`activation-<label>.json` per model directory, e.g. `ACT_RUN=/act/run/m-<model>`). Announce the cost before launching: at list price about 0.66 USD per session on Opus 5.5 and 1.33 USD on Fable 5.2 (40 cases x 2 versions = 80 sessions per model).

## Comparison rules

`release_score.py compare` sets a score (default: the last one) against a baseline
(default: the latest earlier score whose activation run is comparable) and writes a
Markdown table, plus JSON with `--json`. Each finding is one of `regression`,
`suspect`, `evolution`, `noise`, `stable` or `info`.

- **Comparable activation.** Two activation runs are compared only when both are
  complete and share the case suite (`cases_sha256`), the model and the runner
  (tools and turn budget). Otherwise the finding says why, and nothing is concluded.
  Changing `cases.yaml` therefore starts a new series: measure the previous release
  again on the new suite before comparing.
- **Overall rates.** The band is 1.96 x sqrt(p(1-p)(1/n1 + 1/n2)) around the pooled
  rate p. A drop beyond it is a `regression`, a gain beyond it an `evolution`, the
  rest `stable`. With 40 cases the band is about 18 points: one run detects only
  large moves, which is why cases are repeated.
- **Cases that flip.** A case that went from activated to missed is `suspect` until
  each side has at least 3 observations (the main run plus the repeats). It is then a
  `regression` when its activation frequency fell by more than half (4/4 to 1/4, 3/4
  to 0/4), and `noise` otherwise (4/4 to 2/4). Gains follow the same rule.
- **Gates and tests.** A gate that passed and now fails is a `regression`; one that
  still fails is `suspect`. A failing test is a `regression`, fewer tests than the
  baseline is `suspect`.
- **Trial and upgrade.** Pass to fail is a `regression`; a failure without a
  baseline is `suspect`.
- **Cost.** A stage (activation, repeats, trial) that costs more than 1.5 times its
  baseline is `suspect`. Totals are not compared: they change whenever a stage is
  added.

The verdict is `regression` if any finding is one, else `suspect`, else
`improved`, else `stable`; `inconclusive` when nothing could be compared.
`compare` exits 1 on a regression. A `regression` blocks the release until it is
fixed or the owner records why it ships anyway (see below).

## Running it

Everything runs on the test server, never on a workstation. Paid stages refuse to
start without `SCORE_PAID=1`. Use one output directory for all stages.

```bash
# 1. Free: gates and Jest, in the CI container, at the repository root.
docker run --rm -v ~/bmad-plus-ci/repo:/work -v ~/score:/score -w /work --user "$(id -u):$(id -g)" \
  -e HOME=/tmp -e SCORE_OUT=/score/0.28.0 node:20-bookworm \
  bash -c 'npm ci --no-audit --no-fund >/dev/null && bash evals/release-score/measure.sh gates 0.28.0'

# 2. Paid: activation, repeats, trial, upgrade, then the score, in the activation
#    container (Claude Code under /opt/npm, a clean HOME holding only its credentials).
docker run --rm -v ~/activation/repo:/act/repo -v ~/activation/npm:/opt/npm -v ~/activation/home:/home/act \
  -v ~/score:/score -e SCORE_OUT=/score/0.28.0 -e SCORE_PAID=1 node:20-bookworm \
  bash /act/repo/evals/release-score/measure.sh paid 0.28.0 /score/bmad-plus-0.28.0.tgz
```

`card` appends to the history of the checkout it runs in. Copy
`evals/history/release-scores.jsonl` back into the release branch and commit it with
the release; keep `compare.md` for the memory step. Stages can be run one by one
(`activation`, `repeat`, `trial`, `upgrade`, `card`); `card` uses whatever the
output directory holds. To score files measured by hand, call `release_score.py build`
with the matching options (`--help` lists them).

The history is append-only. A score is never edited or removed: a correction is a new
measurement under a new id (`SCORE_ID=0.28.0@2026-12-02-r2`) with a note.

## Recording the outcome (Zecher)

After `card`, the outcome goes to the project memory, following the Memory pack
protocol (`src/bmad-plus/packs/pack-memory/shared/memory-protocol.md`):

| File (`.agents/memory/`) | When | What |
| --- | --- | --- |
| `context.md` | every score | one line under the current state: score id, verdict, activation and expected rate, trial, upgrade, cost |
| `sessions/YYYY-MM-DD-release-score-<label>.md` | every score | the `compare.md` table and what was decided about the release |
| `lessons.md` | a confirmed regression, or a measurement that surprised (incomplete run, suite drift, cost jump) | context, impact, the rule for next time |
| `decisions.md` | a rule, threshold, suite or trial changes, or a release ships despite a regression | ADR entry with the owner's reason |

The tracked history is the record of numbers; the memory holds the reasons. Knowledge
about BMAD+ alone stays in this repository; only a lesson that holds for several
projects goes to the portfolio brain.

## Seeded history

The first five scores were rebuilt on 2026-12-01 from the measurements kept on the
test server (`~/activation/run`), read without changes.

| Id | Activation | Expected | Suite | Other | Note |
| --- | --- | --- | --- | --- | --- |
| `0.26.1@2026-11-30` | 5/36 | 4/36 | `06a6787d` | | runner without the Skill tool: not comparable |
| `0.27.0@2026-11-30` | 22/36 | 21/36 | `06a6787d` | | README baseline |
| `0.27.1@2026-11-30` | 30/36 | 30/36 | `06a6787d` | Jest 3103/3104 | totals only (transcripts replaced) |
| `0.27.1@2026-12-01` | 33/40 | 30/40 | `533711ed` | 9 cases x 3 repeats | 40-case suite |
| `0.28.0-rc@2026-12-01` | 29/40 | 28/40 | `533711ed` | 9 cases x 3 repeats, trial pass, upgrade fail | packed candidate |

0.27.0 to 0.27.1 is an `evolution` (+22 points, band 21). 0.27.1 to 0.28.0-rc is a
`regression` on one case only: `render-check-en` activated 3 times in 4 on 0.27.1 and
0 in 4 on the candidate; the overall drop (-10 points) stays within the band, and
three other flips are noise. The upgrade fails one check: a project whose
`CLAUDE.md` was edited keeps it, so the routing table never reaches it.

## Limits

One session per case is a small observation of one host and one model; host and
model identity are what the runner reports. The trial is a single request. Costs are
what Claude Code reports in its logs.
