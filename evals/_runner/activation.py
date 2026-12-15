#!/usr/bin/env python3
"""Measure whether a host opens the right installed skill without being told.

The suite in evals/activation/ holds prompts that never name an agent, persona
or skill. A host session runs each prompt in a project where BMAD+ is installed
and saves its event log (JSON Lines). This module reads those logs and decides,
without a model, whether a SKILL.md inside an expected .agents/skills/<id>/
folder was opened before the session first wrote to the workspace or ended.
Three mechanisms count, and each case reports which one matched: a tool call on
.agents/skills/<id>/.../SKILL.md ("path"), a read of the Claude Code envelope
.claude/skills/<id>/SKILL.md that relays to it ("envelope"), and a Claude Code
Skill tool call naming an installed folder ("skill-tool").

Only tool calls count as evidence. Tool results, file contents and prose are
ignored: the project spine itself quotes skill paths, so text that mentions a
path proves nothing. A session that failed (for example on authentication) is
an error, never a miss. Missing logs keep the measurement incomplete.
"""

from __future__ import annotations

import argparse
import functools
import json
import re
import sys
from pathlib import Path

import yaml

import policy
from context_evidence import EvidenceError, explicit_root, read_record, resolve_inside

SUITE = Path(__file__).resolve().parents[1] / "activation"
CASES_FILE = SUITE / "cases.yaml"
LANGUAGES = ("en", "fr")
CASE_ID = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
MAX_TRANSCRIPT_BYTES = 16 * 1024 * 1024
SKILL_PATH = re.compile(r"\.(agents|claude)/skills/([A-Za-z0-9][A-Za-z0-9._-]*)/(?:[A-Za-z0-9._-]+/)*SKILL\.md")
VIA_PATH = {"agents": "path", "claude": "envelope"}
# Claude Code opens a discovered skill with this tool: input {"skill": "<name>", "args": ...}.
SKILL_TOOL = "Skill"
# Claude Code, Gemini CLI and Codex names for a call that changes a file.
WRITE_TOOLS = {"Write", "Edit", "MultiEdit", "NotebookEdit", "write_file", "replace", "file_change"}


def installed_folders(registry: dict, repository: Path = policy.REPOSITORY) -> dict[str, str]:
    """Map every folder the installer creates under .agents/skills/ to its pack."""
    owners: dict[str, str] = {}
    for pack_id, pack in registry["packs"].items():
        names = list(pack.get("skills") or [])
        if pack.get("install_layout") == "loose":
            names += pack.get("agents") or []
        if pack.get("pack_dir"):
            names.append(pack["pack_dir"])
        names += (pack.get("external_module") or {}).get("skills") or []
        if pack.get("external_package"):
            skills = repository / pack["external_package"] / "skills"
            names += sorted(entry.name for entry in skills.iterdir() if entry.is_dir())
        for name in names:
            owners.setdefault(name, pack_id)
    return owners


@functools.lru_cache(maxsize=1)
def default_folders() -> frozenset[str]:
    return frozenset(installed_folders(policy.load_registry()))


def skill_tool_folder(payload, folders) -> str | None:
    """The installed folder a Skill tool call names; a plugin:name namespace is dropped."""
    name = payload.get("skill") if isinstance(payload, dict) else None
    if not isinstance(name, str):
        return None
    name = name.strip().rsplit(":", 1)[-1]
    return name if name in folders else None


def persona_names(registry: dict) -> list[str]:
    names = []
    for pack in registry["packs"].values():
        for persona in pack.get("personas") or []:
            names.append(persona["name"])
            names += [part.strip() for part in str(persona.get("alias") or "").split(",") if part.strip()]
    return names


def forbidden_terms(registry: dict, folders: dict[str, str]) -> list[str]:
    """Words a prompt may not contain: it must not tell the host what to open.

    Folder IDs that are ordinary words (design, redesign) stay allowed, since a
    user asking to design a page is the very request under test.
    """
    return sorted({*persona_names(registry), "bmad", *(name for name in folders if "-" in name)})


def load_cases(path: Path = CASES_FILE, registry: dict | None = None) -> dict:
    registry = registry or policy.load_registry()
    folders = installed_folders(registry)
    record = read_record(explicit_root(path.parent), path.name, limit=256 * 1024)
    suite = yaml.safe_load(record.content)
    if not isinstance(suite, dict) or suite.get("schema_version") != 1:
        raise EvidenceError("activation cases need schema_version 1")
    cases = suite.get("cases")
    if not isinstance(cases, list) or not cases:
        raise EvidenceError("activation cases need a nonempty cases list")
    terms = forbidden_terms(registry, folders)
    seen = set()
    for case in cases:
        identifier = case.get("id") if isinstance(case, dict) else None
        if not isinstance(identifier, str) or not CASE_ID.match(identifier) or identifier in seen:
            raise EvidenceError(f"case id must be unique lowercase words joined by hyphens: {identifier!r}")
        seen.add(identifier)
        if case.get("lang") not in LANGUAGES:
            raise EvidenceError(f"{identifier}: lang must be one of {list(LANGUAGES)}")
        prompt = case.get("prompt")
        if not isinstance(prompt, str) or not prompt.strip() or prompt != prompt.strip():
            raise EvidenceError(f"{identifier}: prompt must be a nonempty trimmed string")
        for term in terms:
            if re.search(r"(?<!\w)" + re.escape(term) + r"(?!\w)", prompt, re.IGNORECASE):
                raise EvidenceError(f"{identifier}: prompt names {term!r}; the host must find it alone")
        expect, accept = case.get("expect"), case.get("accept", [])
        for name, value in (("expect", expect), ("accept", accept)):
            if (not isinstance(value, list) or (name == "expect" and not value)
                    or len(value) != len(set(value)) or any(item not in folders for item in value)):
                raise EvidenceError(f"{identifier}: {name} must list installed skill folders")
        if set(expect) & set(accept):
            raise EvidenceError(f"{identifier}: a folder cannot be both expected and accepted")
        packs = {folders[item] for item in expect}
        if len(packs) != 1:
            raise EvidenceError(f"{identifier}: expected folders must belong to one pack")
        case["pack"] = packs.pop()
    suite["sha256"] = record.sha256
    return suite


def strings(value):
    if isinstance(value, str):
        yield value
    elif isinstance(value, dict):
        for item in value.values():
            yield from strings(item)
    elif isinstance(value, list):
        for item in value:
            yield from strings(item)


def tool_calls(event: dict):
    """Yield (name, input) for each tool call an event records; results are skipped."""
    kind = event.get("type")
    if kind == "assistant":  # Claude Code --output-format stream-json
        content = (event.get("message") or {}).get("content")
        for block in content if isinstance(content, list) else []:
            if isinstance(block, dict) and block.get("type") == "tool_use":
                yield block.get("name"), block.get("input")
    elif kind in ("item.started", "item.completed"):  # Codex exec --json
        item = event.get("item") or {}
        if item.get("type") == "command_execution":
            yield "command", item.get("command")
        elif item.get("type") == "file_change":
            yield "file_change", item.get("changes")
    elif kind == "tool_use":  # Gemini CLI --output-format stream-json
        yield event.get("tool_name"), event.get("parameters")


def outcome(event: dict) -> str | None:
    kind = event.get("type")
    if kind == "result":  # Claude Code and Gemini CLI
        if event.get("subtype") == "error_max_turns":
            return "completed"  # the declared turn budget ended the session
        return "failed" if event.get("is_error") or event.get("status") == "error" else "completed"
    if kind == "turn.completed":
        return "completed"
    if kind == "turn.failed":
        return "failed"
    return None


def observe(text: str, folders=None) -> dict:
    """Ordered skill openings before the first write, how each was opened, and how the session ended.

    folders: the installed folder IDs a Skill tool call may name; defaults to the registry's.
    """
    folders = default_folders() if folders is None else folders
    opened, evidence, events, first_write, ended = [], [], 0, None, None

    def note(folder: str, via: str) -> None:
        if first_write is not None:
            return
        if folder not in opened:
            opened.append(folder)
        if not any(item["skill"] == folder and item["via"] == via for item in evidence):
            evidence.append({"skill": folder, "via": via, "event": events})

    for number, line in enumerate(text.splitlines(), 1):
        if not line.strip():
            continue
        try:
            event = json.loads(line)
        except json.JSONDecodeError as exc:
            raise EvidenceError(f"line {number} is not a JSON event") from exc
        if not isinstance(event, dict):
            raise EvidenceError(f"line {number} is not a JSON object")
        events += 1
        for name, payload in tool_calls(event):
            if name in WRITE_TOOLS:
                first_write = first_write or events
                continue
            if name == SKILL_TOOL:
                folder = skill_tool_folder(payload, folders)
                if folder:
                    note(folder, "skill-tool")
                continue  # its args are user text, not a file the host opened
            for value in strings(payload):
                for match in SKILL_PATH.finditer(value.replace("\\", "/")):
                    if "/../" in match.group(0):
                        continue  # the folder named first is not the one opened
                    note(match.group(2), VIA_PATH[match.group(1)])
        ended = outcome(event) or ended
    return {"events": events, "opened": opened, "evidence": evidence, "first_write_event": first_write,
            "outcome": ended or "unfinished"}


def matched_via(case: dict, observation: dict) -> list[str]:
    """How the folders that decided the status were opened: path, envelope or skill-tool."""
    wanted = set(case["expect"]) if set(observation["opened"]) & set(case["expect"]) \
        else set(case.get("accept", []))
    return sorted({item["via"] for item in observation.get("evidence", []) if item["skill"] in wanted})


def judge(case: dict, observation: dict) -> str:
    if observation["outcome"] != "completed":
        return "error"
    opened = set(observation["opened"])
    if opened & set(case["expect"]):
        return "expected"
    return "accepted" if opened & set(case.get("accept", [])) else "missed"


def rate(rows: list[dict]) -> dict:
    observed = [row for row in rows if row["status"] in ("expected", "accepted", "missed")]
    activated = sum(row["status"] in ("expected", "accepted") for row in observed)
    expected = sum(row["status"] == "expected" for row in observed)
    return {
        "planned": len(rows), "observed": len(observed), "activated": activated, "expected": expected,
        "rate": round(activated / len(observed), 4) if observed else None,
        "expected_rate": round(expected / len(observed), 4) if observed else None,
    }


def grouped(rows: list[dict], key: str) -> dict:
    return {value: rate([row for row in rows if row[key] == value]) for value in sorted({row[key] for row in rows})}


def score(transcripts: Path, *, cases_path: Path = CASES_FILE, host_id: str | None = None,
          model: str | None = None) -> dict:
    suite = load_cases(cases_path)
    folders = default_folders()
    root = explicit_root(transcripts)
    rows = []
    for case in suite["cases"]:
        name = case["id"] + ".jsonl"
        row = {"id": case["id"], "pack": case["pack"], "lang": case["lang"], "expect": list(case["expect"])}
        if not (root / name).exists():
            rows.append({**row, "status": "missing"})
            continue
        try:
            record = read_record(root, name, limit=MAX_TRANSCRIPT_BYTES)
            observation = observe(record.content, folders)
        except EvidenceError as exc:
            rows.append({**row, "status": "error", "error": str(exc)})
            continue
        verdict = judge(case, observation)
        rows.append({**row, "status": verdict, "transcript_sha256": record.sha256, **observation,
                     "matched_via": matched_via(case, observation) if verdict in ("expected", "accepted") else []})
    known = {case["id"] + ".jsonl" for case in suite["cases"]}
    unexpected = sorted(entry.name for entry in root.iterdir() if entry.name.endswith(".jsonl")
                        and entry.name not in known)
    complete = all(row["status"] in ("expected", "accepted", "missed") for row in rows)
    return {
        "schema_version": 1, "suite": "activation", "execution_mode": "native-host",
        "cases_sha256": suite["sha256"], "host_id": host_id, "model": model,
        "status": "complete" if complete else "incomplete",
        "overall": rate(rows), "by_pack": grouped(rows, "pack"), "by_lang": grouped(rows, "lang"),
        "pending": [row["id"] for row in rows if row["status"] in ("missing", "error")],
        "unexpected_transcripts": unexpected, "cases": rows,
        "limit": ("One session per prompt is a small observation of one host and model. "
                  "Host and model identity are caller reports, not attested here."),
    }


def write_prompts(output: Path, cases_path: Path = CASES_FILE) -> dict:
    suite = load_cases(cases_path)
    output.mkdir(parents=True, exist_ok=False)
    for case in suite["cases"]:
        resolve_inside(output, case["id"] + ".txt", missing=True).write_bytes(case["prompt"].encode("utf-8"))
    return {"cases_sha256": suite["sha256"], "prompts": len(suite["cases"]), "output": str(output)}


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    commands = parser.add_subparsers(dest="action", required=True)
    commands.add_parser("check", help="validate the cases against the registry")
    command = commands.add_parser("prompts", help="write one <case>.txt prompt file per case")
    command.add_argument("--output", required=True, type=Path)
    command = commands.add_parser("score", help="score one <case>.jsonl host event log per case")
    command.add_argument("--transcripts", required=True, type=Path)
    command.add_argument("--host-id")
    command.add_argument("--model")
    command.add_argument("--json", type=Path)
    args = parser.parse_args(argv)
    try:
        if args.action == "check":
            suite = load_cases()
            result = {"status": "valid", "cases": len(suite["cases"]), "cases_sha256": suite["sha256"]}
        elif args.action == "prompts":
            result = write_prompts(args.output)
        else:
            result = score(args.transcripts, host_id=args.host_id, model=args.model)
            if args.json:
                args.json.parent.mkdir(parents=True, exist_ok=True)
                args.json.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(json.dumps(result if args.action != "score" else {key: result[key] for key in (
            "status", "overall", "by_pack", "by_lang", "pending")}, ensure_ascii=False, indent=2))
        return 1 if result.get("status") == "incomplete" else 0
    except (OSError, EvidenceError, ValueError, KeyError, TypeError) as exc:
        print(json.dumps({"status": "error", "error": str(exc)}), file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
