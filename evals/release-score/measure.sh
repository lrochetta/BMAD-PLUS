#!/bin/bash
# Measure one BMAD+ build and record its release score (evals/release-score/README.md).
#
# usage: evals/release-score/measure.sh <stage> <label> [<package>]
#   stage    gates | activation | repeat | trial | upgrade | card | paid (= activation repeat trial upgrade card)
#   label    the version measured, e.g. 0.28.0; names the score id <label>@<UTC date>
#   package  what gets installed: an npm version (0.28.0) or the path of a packed .tgz;
#            default: the label
#
# Runs on the project test server only, never on a workstation.
#   gates     inside node:20-bookworm at the repository root (the CI runner); no model calls.
#   activation, repeat, trial, upgrade
#             inside the activation container of evals/activation/README.md (claude CLI,
#             clean HOME, run as root). They start paid host sessions and refuse to run
#             unless SCORE_PAID=1; upgrade without SCORE_PAID=1 only skips its sessions.
#   card      python3 with PyYAML: builds $OUT/release-score.json, appends it to the history
#             and writes the comparison to $OUT/compare.md (exit 1 on a regression).
# Every stage reads and writes $OUT, so mount the same directory in both containers.
# Environment:
#   SCORE_OUT          output directory           (default: evals/_runs/release-score/<label>)
#   SCORE_PAID         1 allows paid host sessions (default: unset)
#   SCORE_REPEATS      repeat runs of the cases that moved (default: 3)
#   SCORE_REPEAT_CASES space-separated case ids; default: the cases that differ from the baseline
#   SCORE_UPGRADE_FROM version installed before the update (default: 0.23.0)
#   SCORE_HISTORY      history file (default: evals/history/release-scores.jsonl)
#   SCORE_ID           score id (default: <label>@<UTC date>; add -r2 to measure again the same day)
#   ACT_MODEL, ACT_NPM, ACT_HOME, ACT_OWNER as in evals/activation/run-claude-code.sh
set -u
STAGE=${1:-}; LABEL=${2:-}; PKG=${3:-${2:-}}
if [ -z "$STAGE" ] || [ -z "$LABEL" ]; then
  sed -n '2,8p' "$0" >&2
  exit 2
fi
# Resolve a relative package path before leaving the caller's directory.
case $PKG in
  *.tgz) NAME=$(basename "$PKG" .tgz); SPEC=$(cd "$(dirname "$PKG")" && pwd)/$(basename "$PKG"); ARG=$SPEC ;;
  *) NAME=$PKG; SPEC=bmad-plus@$PKG; ARG=$PKG ;;
esac
cd "$(dirname "$0")/../.." || exit 2
REPO=$PWD
OUT=${SCORE_OUT:-$REPO/evals/_runs/release-score/$LABEL}
HISTORY=${SCORE_HISTORY:-$REPO/evals/history/release-scores.jsonl}
MODEL=${ACT_MODEL:-haiku}
SCORE="python3 $REPO/evals/_runner/release_score.py"
mkdir -p "$OUT"

paid() {
  if [ "${SCORE_PAID:-}" != 1 ]; then
    echo "== $1 starts paid host sessions: set SCORE_PAID=1 to run it" >&2
    return 1
  fi
  export PATH=${ACT_NPM:-/opt/npm}/bin:$PATH HOME=${ACT_HOME:-/home/act}
  python3 -c 'import yaml' 2>/dev/null \
    || (apt-get update -qq && apt-get install -y -qq python3-yaml) >/dev/null 2>&1
}

# One read-only session per prompt, as the activation suite runs them.
sessions() { # <project> <transcripts> <case id>...
  local project=$1 transcripts=$2 id
  shift 2
  mkdir -p "$transcripts"
  for id in "$@"; do
    (cd "$project" && timeout 300 claude -p "$(cat "$OUT/prompts/$id.txt")" --model "$MODEL" --max-turns 8 \
       --output-format stream-json --verbose --allowedTools Read,Glob,Grep,Skill \
       --disallowedTools Bash,Write,Edit < /dev/null > "$transcripts/$id.jsonl" 2>/dev/null)
  done
}

gate() { # <id> <command>...
  local id=$1 start=$SECONDS code
  shift
  "$@" > "$OUT/gate-$id.log" 2>&1
  code=$?
  printf '%s\t%s\t%s\t%s\n' "$id" "$([ $code -eq 0 ] && echo pass || echo fail)" "$code" \
    "$((SECONDS - start))" >> "$OUT/gates.tsv"
}

stage_gates() {
  : > "$OUT/gates.tsv"
  [ -d .git ] || { git init -q && git add -A >/dev/null 2>&1; }  # verify-egress reads git ls-files
  gate lint npm run lint
  gate format npm run format:check
  gate build npm run build:check
  gate adapters node tools/build/generate-adapters.js --check
  gate counts npm run check:counts
  gate triggers npm run check:triggers
  gate egress node tools/build/verify-egress.js
  gate action-pins node tools/build/verify-action-pins.js
  gate publication node tools/release/publication-content.js --check
  gate candidate node tools/release/publication-content.js --validate-candidate
  gate review-bench node tools/qa/review-bench.js check
  gate website node --test website/*.test.js
  gate jest npx jest --coverage --maxWorkers=2 --silent --json --outputFile="$OUT/jest-report.json"
  gate install-contract node tools/build/check-install-contract.js
  if python3 -c 'import yaml' 2>/dev/null; then
    gate evals-structural python3 evals/_runner/run.py --self-check
    gate evals-scored python3 evals/_runner/scored.py --gate pr --json "$OUT/eval-scorecard.json"
  else
    printf 'evals-structural\tskip\t0\t0\nevals-scored\tskip\t0\t0\n' >> "$OUT/gates.tsv"
  fi
  cat "$OUT/gates.tsv"
}

stage_activation() {
  paid activation || return 1
  ACT_RUN=$OUT ACT_REPO=$REPO evals/activation/run-claude-code.sh "$ARG"
}

stage_repeat() {
  paid repeat || return 1
  local cases n
  cases=${SCORE_REPEAT_CASES:-$($SCORE divergent --history "$HISTORY" --activation "$OUT/activation-$NAME.json")}
  if [ -z "$cases" ]; then echo "== repeat: no case moved against the baseline"; return 0; fi
  for n in $(seq 1 "${SCORE_REPEATS:-3}"); do
    rm -rf "$OUT/rep-$n"
    # shellcheck disable=SC2086 # one word per case id
    sessions "$OUT/proj-$NAME" "$OUT/rep-$n" $cases
    python3 evals/_runner/activation.py score --transcripts "$OUT/rep-$n" --host-id repeat --model "$MODEL" \
      --json "$OUT/rep-$n.json" > /dev/null 2>&1  # a partial run is incomplete by design
  done
}

stage_trial() {
  paid trial || return 1
  local project=$OUT/trial
  rm -rf "$project" && cp -r evals/activation/fixture "$project"
  (cd "$project" && npx --yes --package "$SPEC" bmad-plus install -d . -p all -y --tools claude-code) \
    > "$OUT/trial-install.log" 2>&1 || { echo "== trial: install failed" >&2; return 1; }
  (cd "$project" && timeout 1500 claude -p "$($SCORE trial-spec prompt)" --model "$($SCORE trial-spec model)" \
     --max-turns "$($SCORE trial-spec max_turns)" --output-format stream-json --verbose \
     --allowedTools Read,Glob,Grep,Skill,Write,Edit,Bash < /dev/null > "$OUT/trial.jsonl" 2> "$OUT/trial.err")
  (cd "$project" && find . -type f -newer "$OUT/trial-install.log" -not -path './node_modules/*') \
    > "$OUT/trial-files.txt"
  $SCORE trial --transcript "$OUT/trial.jsonl" --files "$OUT/trial-files.txt" --out "$OUT/trial.json"
}

check() { printf '%s\t%s\t%s\t%s\n' "$1" "$2" "${3:-0}" "$4" >> "$OUT/upgrade.tsv"; }

stage_upgrade() {
  local from=${SCORE_UPGRADE_FROM:-0.23.0} variant project code conflicts
  : > "$OUT/upgrade.tsv"
  for variant in plain edited; do
    project=$OUT/upg-$variant
    rm -rf "$project" && cp -r evals/activation/fixture "$project"
    (cd "$project" && npx --yes "bmad-plus@$from" install -d . -p all -y --tools claude-code) \
      > "$OUT/upg-$variant-install.log" 2>&1 || { echo "== upgrade: $from install failed" >&2; return 1; }
    [ "$variant" = edited ] && printf '\n## Our team rules\n- Ship small PRs.\n' >> "$project/CLAUDE.md"
    (cd "$project" && npx --yes --package "$SPEC" bmad-plus update -d . --yes) > "$OUT/upg-$variant-update.log" 2>&1
    code=$?
    conflicts=$(grep -o 'preserved conflicts: [0-9]*' "$OUT/upg-$variant-update.log" | grep -o '[0-9]*$' | tail -1)
    check "$variant" update_exit "$code" "=0"
    check "$variant" routing_table "$(grep -c 'no invocation needed' "$project/CLAUDE.md")" ">=1"
    check "$variant" claude_skill_envelopes "$(find "$project/.claude/skills" -name SKILL.md 2>/dev/null | wc -l)" ">0"
    check "$variant" installed_skills "$(find "$project/.agents/skills" -mindepth 1 -maxdepth 1 -type d | wc -l)" info
    if [ "$variant" = plain ]; then
      check "$variant" preserved_conflicts "${conflicts:-0}" "=0"
    else
      check "$variant" preserved_conflicts "${conflicts:-0}" ">=1"
      check "$variant" local_rules_kept "$(grep -c 'Our team rules' "$project/CLAUDE.md")" ">=1"
    fi
  done
  cat "$OUT/upgrade.tsv"
  if paid "upgrade activation" 2>/dev/null; then
    local ids
    [ -d "$OUT/prompts" ] || python3 evals/_runner/activation.py prompts --output "$OUT/prompts" > /dev/null
    ids=$(cd "$OUT/prompts" && ls -- *.txt | sed 's/\.txt$//')
    rm -rf "$OUT/tr-upg"
    # shellcheck disable=SC2086 # one word per case id
    sessions "$OUT/upg-plain" "$OUT/tr-upg" $ids
    python3 evals/_runner/activation.py score --transcripts "$OUT/tr-upg" --host-id upgrade --model "$MODEL" \
      --json "$OUT/activation-upgrade.json" > /dev/null 2>&1
  fi
  return 0
}

stage_card() {
  local date id args=() n
  date=$(date -u +%F)
  id=${SCORE_ID:-$LABEL@$date}
  args=(--label "$LABEL" --date "$date" --id "$id" --package "$PKG" --out "$OUT/release-score.json")
  args+=(--commit "$(git rev-parse --short HEAD 2>/dev/null || echo unknown)")
  [ -s "$OUT/gates.tsv" ] && args+=(--gates "$OUT/gates.tsv")
  [ -s "$OUT/jest-report.json" ] && args+=(--jest "$OUT/jest-report.json")
  if [ -s "$OUT/activation-$NAME.json" ]; then
    args+=(--activation "$OUT/activation-$NAME.json" --activation-transcripts "$OUT/tr-$NAME")
  fi
  for n in $(seq 1 "${SCORE_REPEATS:-3}"); do
    [ -s "$OUT/rep-$n.json" ] && args+=(--repeat "$OUT/rep-$n.json" --repeat-transcripts "$OUT/rep-$n")
  done
  [ -s "$OUT/trial.json" ] && args+=(--trial "$OUT/trial.json")
  if [ -s "$OUT/upgrade.tsv" ]; then
    args+=(--upgrade "$OUT/upgrade.tsv" --upgrade-from "${SCORE_UPGRADE_FROM:-0.23.0}")
    [ -s "$OUT/activation-upgrade.json" ] && \
      args+=(--upgrade-activation "$OUT/activation-upgrade.json" --upgrade-transcripts "$OUT/tr-upg")
  fi
  $SCORE build "${args[@]}" || return 2
  $SCORE append --history "$HISTORY" "$OUT/release-score.json" || return 2
  $SCORE compare --history "$HISTORY" --new "$id" --json "$OUT/compare.json" --markdown "$OUT/compare.md"
}

case $STAGE in
  gates|activation|repeat|trial|upgrade|card) "stage_$STAGE" ;;
  paid)
    stage_activation && stage_repeat && stage_trial && stage_upgrade && stage_card ;;
  *) echo "unknown stage: $STAGE" >&2; exit 2 ;;
esac
status=$?
chown -R "${ACT_OWNER:-1000:1000}" "$OUT" 2>/dev/null || true
exit $status
