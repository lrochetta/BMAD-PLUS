#!/bin/bash
# Activation-rate measurement with Claude Code: one fresh session per case, per BMAD+ version.
#
# usage: evals/activation/run-claude-code.sh <version|package.tgz> [...]
#   e.g. evals/activation/run-claude-code.sh 0.27.0 0.27.1
#   A packed build (npm pack) is named after its file: bmad-plus-0.28.0.tgz -> bmad-plus-0.28.0.
#
# Runs on the project test server inside a disposable container, never on a workstation.
# Environment (defaults match the support-dev layout: node:20-bookworm as root):
#   ACT_MODEL   model passed to claude --model           (default: haiku)
#   ACT_REPO    BMAD+ checkout holding the cases/scorer  (default: /act/repo)
#   ACT_RUN     output directory                         (default: /act/run)
#   ACT_NPM     prefix whose bin/ holds the claude CLI   (default: /opt/npm)
#   ACT_HOME    clean HOME holding only host credentials (default: /home/act)
#   ACT_OWNER   uid:gid to hand the outputs back to      (default: 1000:1000)
# Sessions are read-only: Read, Glob, Grep and Skill are allowed; Bash, Write and Edit are not.
set -u
if [ $# -eq 0 ]; then
  echo "usage: $0 <version> [<version>...]" >&2
  exit 2
fi
MODEL=${ACT_MODEL:-haiku}
REPO=${ACT_REPO:-/act/repo}
R=${ACT_RUN:-/act/run}
OWNER=${ACT_OWNER:-1000:1000}
export PATH=${ACT_NPM:-/opt/npm}/bin:$PATH HOME=${ACT_HOME:-/home/act}
TOOLS=Read,Glob,Grep,Skill

python3 -c 'import yaml' 2>/dev/null \
  || (apt-get update -qq && apt-get install -y -qq python3-yaml) >/dev/null 2>&1
mkdir -p "$R"
cd "$REPO" || exit 2
python3 evals/_runner/activation.py check || exit 2
rm -rf "$R/prompts"
python3 evals/_runner/activation.py prompts --output "$R/prompts" >/dev/null || exit 2
HOST="claude-code $(claude --version)"

for spec in "$@"; do
  case $spec in
    *.tgz) v=$(basename "$spec" .tgz); pkg=$(cd "$(dirname "$spec")" && pwd)/$(basename "$spec") ;;
    *) v=$spec; pkg=bmad-plus@$spec ;;
  esac
  P=$R/proj-$v; T=$R/tr-$v
  rm -rf "$P" "$T"; mkdir -p "$T"; cp -r evals/activation/fixture "$P"
  if ! (cd "$P" && npx --yes --package "$pkg" bmad-plus install -d . -p all -y --tools claude-code >/dev/null 2>&1); then
    echo "== $v: install failed" >&2
    continue
  fi
  for f in "$R"/prompts/*.txt; do
    id=$(basename "$f" .txt)
    (cd "$P" && timeout 300 claude -p "$(cat "$f")" --model "$MODEL" --max-turns 8 \
       --output-format stream-json --verbose --allowedTools "$TOOLS" --disallowedTools Bash,Write,Edit \
       < /dev/null > "$T/$id.jsonl" 2>/dev/null)
  done
  python3 evals/_runner/activation.py score --transcripts "$T" --host-id "$HOST" --model "$MODEL" \
    --json "$R/activation-$v.json" > "$R/score-$v.txt" 2>&1
  echo "== $v"; cat "$R/score-$v.txt"
done
chown -R "$OWNER" "$R" "$HOME" 2>/dev/null || true
echo ACT_DONE
