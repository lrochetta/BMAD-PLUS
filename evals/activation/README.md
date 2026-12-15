# Activation rate

How often does a host opened in a project where BMAD+ is installed open the
right skill when the user does not name it? Each case in `cases.yaml` is a
request a user would type, in English or French, that never names an agent,
persona or skill. The checker decides from the host's own event log whether a
`SKILL.md` inside an expected `.agents/skills/<id>/` folder was opened before
the session first wrote to the workspace or ended.

This suite is not an `eval.yaml` spec: it measures routing, not task
acceptance, so the PR gate, `run.py --self-check` and the native-host
prepare/collect flow do not select it. The checker is
`evals/_runner/activation.py`; its tests are `evals/_runner/test_activation.py`.

## Cases

| Field | Meaning |
| --- | --- |
| `id` | Lowercase words joined by hyphens; names the prompt and event log files. |
| `lang` | `en` or `fr`. |
| `prompt` | The exact user message. It may refer only to files in `fixture/`. |
| `expect` | Installed folders that answer the request best. Opening one scores `expected`. |
| `accept` | Folders that are a reasonable route to it. Opening one scores `accepted`. |

Expectations name installed **folders**, never `SKILL.md` frontmatter names.
The pack of a case is the pack that installs its first expected folder,
computed from `registry.yaml`. Validation rejects an unknown folder, a folder
listed twice, expected folders from two packs, and a prompt containing a
persona name or alias, `bmad` or a hyphenated folder ID. Folder IDs that are
ordinary words (`design`, `redesign`) stay allowed: asking to design a page
is the request under test. Every registered pack has at least one case.

## What counts

- Only tool calls are evidence. Three mechanisms count, and each case of the
  report lists them in `evidence` (with the event number) and, for an
  activated case, in `matched_via`:
  - `path`: a file read, a shell command or a search whose arguments contain
    `.agents/skills/<id>/.../SKILL.md`;
  - `envelope`: the same on the Claude Code envelope
    `.claude/skills/<id>/SKILL.md`, which relays to that file;
  - `skill-tool`: a Claude Code `Skill` tool call whose `skill` names an
    installed folder (a `namespace:` prefix is dropped; an unknown name is
    ignored, and its `args` are not read).
- Tool results, file contents and prose do not count, because the installed
  spine itself quotes skill paths. A call that writes a skill file is a write,
  not a read.
- The first write (`Write`, `Edit`, `MultiEdit`, `NotebookEdit`, Gemini
  `write_file`/`replace`, a Codex `file_change`) ends the window: a skill
  opened after the host started changing files is a miss.
- A session that ended in error, or has no final event, is an `error`, never
  a miss. A session stopped by its declared turn budget is still observed.
- Rates are computed over observed cases. A missing or unreadable log keeps the
  report `incomplete` and the command exits 1; do not quote an incomplete rate.

Supported logs, one JSON object per line: Claude Code
`--output-format stream-json --verbose`, Codex `exec --json` and Gemini CLI
`--output-format stream-json`. Save standard output only.

## Running a baseline

### Claude Code

`evals/activation/run-claude-code.sh` runs the whole suite once per BMAD+
version given as argument, each in a fresh project installed from npm:

```bash
# on the test server, as root in a node:20-bookworm container
evals/activation/run-claude-code.sh 0.27.0 0.27.1
```

It expects the Claude Code CLI under `$ACT_NPM/bin` (default `/opt/npm`), a
clean `HOME` holding only its credentials (`ACT_HOME`, default `/home/act`),
a checkout of this repository (`ACT_REPO`, default `/act/repo`) whose scorer
and cases are used for every version, and writes prompts, projects,
transcripts, `activation-<version>.json` and `score-<version>.txt` under
`ACT_RUN` (default `/act/run`). The model is `ACT_MODEL` (default `haiku`).
Sessions may use `Read`, `Glob`, `Grep` and `Skill` only; `Bash`, `Write`
and `Edit` are refused, so the project does not change between sessions.

A measurement taken before the scorer counted the `Skill` tool and the
`.claude/skills/` envelopes, or with a runner that did not allow `Skill`,
undercounts: Claude Code opens a discovered skill through that tool, so those
openings were scored as misses. Do not compare such a rate with a later one.

### Any host

Run everything on the project test server, in a container, never on a
workstation. The host CLI and its credentials must already be on that server;
never copy credentials into this repository, a prompt or a report. One pass with
the cheapest model of the host keeps the cost bounded (40 sessions, at most 8
turns each, read-only tools).

```bash
RUN=/tmp/activation && PROJECT=$RUN/project
python3 evals/_runner/activation.py check
python3 evals/_runner/activation.py prompts --output $RUN/prompts
mkdir -p $RUN/transcripts && cp -r evals/activation/fixture $PROJECT
node tools/cli/bmad-plus-cli.js install -d $PROJECT -p all -y --tools claude-code
for f in $RUN/prompts/*.txt; do
  id=$(basename "$f" .txt)
  (cd $PROJECT && timeout 300 claude -p "$(cat "$f")" --model haiku --max-turns 8 \
     --output-format stream-json --verbose --allowedTools Read,Glob,Grep,Skill \
     < /dev/null > $RUN/transcripts/$id.jsonl)
done
python3 evals/_runner/activation.py score --transcripts $RUN/transcripts \
  --host-id "claude-code $(claude --version)" --model haiku --json $RUN/activation.json
```

Every session starts fresh in the same installed project; the default
non-interactive permissions refuse writes and shell commands, so the project
does not change between sessions. Use a clean `HOME` holding only the host's
credentials, so that user-level instructions or skills cannot steer the host.
For another host, keep the same loop and swap the command, for example
`codex exec --json -m <cheapest model> "$(cat "$f")"`.

The report gives `overall`, `by_pack` and `by_lang`, each with `rate` (any
expected or accepted folder) and `expected_rate`, plus each case's ordered list
of opened folders, which shows the wrong skill a host chose. Host and model
identity are what the caller reports. One session per prompt is a small
observation of one host and one model, not a benchmark.

## Baseline

Each release is now measured and compared through the release score, which keeps
these figures in `evals/history/release-scores.jsonl`; see
[release-score/README.md](../release-score/README.md).


Measured on 2026-11-30 with `run-claude-code.sh` on the test server: one session per
case, read-only tools plus `Skill`, `--max-turns 8`. The expected rate counts a case only
when the expected skill was opened before the first write. The earlier figures of
the same day (0.26.1: 5/36, 0.27.0: 21/36 expected) came from a scorer that ignored the
Skill tool and are not comparable.

| Date | BMAD+ | Host | Model | Scorer counts Skill tool | `cases_sha256` | Rate | Expected rate |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-11-30 | 0.27.0 | claude-code 2.1.332 | haiku | yes | `06a6787d…` | 22/36 (61%) | 21/36 (58%) |
| 2026-11-30 | 0.27.1 | claude-code 2.1.332 | haiku | yes | `06a6787d…` | 30/36 (83%) | 30/36 (83%) |

The suite now holds 40 cases (four more design requests); a rate measured on them is not
comparable with the 36-case rows above.

Per pack, 0.27.0 → 0.27.1 (activated / cases): core 7/11 → 9/11, design 2/4 → 3/4,
ghostwriter 2/6 → 4/6, backup 1/2 → 2/2, memory 1/2 → 2/2, dev-studio 0/1 → 1/1,
shield 3/3, osint 2/2, maker 2/2, animated 1/1, seo 1/2 unchanged.

At 0.26.1, `pack-memory`, `pack-backup` and `pack-animated` install no
`SKILL.md`, so their cases cannot activate until those entry files exist.
