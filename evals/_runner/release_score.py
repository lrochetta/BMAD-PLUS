#!/usr/bin/env python3
"""Release scorecards: one per measured BMAD+ build, an append-only history, a comparison.

A release score gathers what one measurement of a build produced: the release
gates, the Jest totals, the activation rate of evals/activation, repeated runs of
the cases that moved, one end-to-end trial with write tools, and an update from
an older install. "compare" sets a score against an earlier one and keeps a
regression apart from noise: one session per case is a small sample, so a case
that flips counts as a regression only after repeated runs confirm it.

Nothing here calls a model. The paid sessions are started by
evals/release-score/measure.sh on the test server; this module only reads what
they left behind. Rules and formats: evals/release-score/README.md.
"""

from __future__ import annotations

import argparse
import fnmatch
import json
import math
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
HISTORY = ROOT / "history" / "release-scores.jsonl"
TRIAL_SPEC = ROOT / "release-score" / "trial.yaml"
SCHEMA_VERSION = 1
LETTERS = {"expected": "e", "accepted": "a", "missed": "m", "error": "x", "missing": "-"}
ACTIVATED = ("e", "a")
OBSERVED = ("e", "a", "m")
Z = 1.96  # two-sided 95 % band for a difference of two rates
MIN_RUNS = 3  # observations of a case on each side before a flip is judged
CONFIRM = 0.5  # a flip is confirmed when the activation frequency moves by more than this
COST_SUSPECT = 1.5  # a stage that costs more than this many times its baseline is flagged
EXPECTATION = re.compile(r"^(info|=|>=|>|<=|<)(-?\d+)?$")
ID = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._+-]*@\d{4}-\d{2}-\d{2}(?:-[a-z0-9]+)?$")


class ScoreError(ValueError):
    """An input cannot be turned into a release score."""


def read_json(path: Path):
    try:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise ScoreError(f"{path}: {exc}") from exc


def counts(block: dict) -> dict:
    return {key: int(block.get(key) or 0) for key in ("observed", "activated", "expected")}


# ---------------------------------------------------------------- costs


def result_events(text: str):
    for line in text.splitlines():
        line = line.strip()
        if not line.startswith("{"):
            continue
        try:
            event = json.loads(line)
        except json.JSONDecodeError:
            continue
        if isinstance(event, dict) and event.get("type") == "result":
            yield event


def session_cost(path: Path) -> float:
    """Dollar cost a Claude Code stream-json log reports (its last result event)."""
    cost = 0.0
    for event in result_events(Path(path).read_text(encoding="utf-8", errors="replace")):
        cost = float(event.get("total_cost_usd") or 0.0)
    return cost


def sessions_cost(path) -> float | None:
    """Total cost of one log or of every *.jsonl log in a directory; None when absent."""
    if path is None:
        return None
    path = Path(path)
    if path.is_file():
        return round(session_cost(path), 4)
    if not path.is_dir():
        return None
    return round(sum(session_cost(item) for item in sorted(path.glob("*.jsonl"))), 4)


# ---------------------------------------------------------------- dimensions


def gates_dimension(text: str) -> dict:
    """Lines id<TAB>pass|fail|skip<TAB>exit<TAB>seconds, as measure.sh writes them."""
    items = []
    for number, line in enumerate(text.splitlines(), 1):
        if not line.strip():
            continue
        parts = line.split("\t")
        if len(parts) != 4 or parts[1] not in ("pass", "fail", "skip"):
            raise ScoreError(f"gates line {number}: expected id, pass|fail|skip, exit, seconds")
        items.append({"id": parts[0], "status": parts[1], "exit": int(parts[2]), "seconds": int(parts[3])})
    ran = [item for item in items if item["status"] != "skip"]
    passed = sum(item["status"] == "pass" for item in ran)
    return {"status": "pass" if ran and passed == len(ran) else "fail" if ran else "not-run",
            "passed": passed, "total": len(ran), "items": items}


def tests_dimension(report: dict) -> dict:
    """Totals of a Jest --json report."""
    total, failed = int(report.get("numTotalTests") or 0), int(report.get("numFailedTests") or 0)
    broken = int(report.get("numRuntimeErrorTestSuites") or 0)
    return {"status": "pass" if total and not failed and not broken else "fail", "total": total,
            "passed": int(report.get("numPassedTests") or 0), "failed": failed,
            "skipped": int(report.get("numPendingTests") or 0) + int(report.get("numTodoTests") or 0),
            "broken_suites": broken}


def confusion_pairs(rows: list[dict]) -> list[dict]:
    """Pairs (expected, opened) where a missed activation case opened another skill instead."""
    grouped_cases: dict[tuple[str, str], list[str]] = {}
    for row in rows:
        if row.get("status") != "missed":
            continue
        opened = row.get("opened") or []
        if not isinstance(opened, list) or not opened:
            continue
        expected_list = row.get("expect") or []
        expected_label = ", ".join(expected_list) if expected_list else str(row.get("pack") or row.get("id"))
        for actual in dict.fromkeys(opened):
            grouped_cases.setdefault((expected_label, str(actual)), []).append(str(row["id"]))
    pairs = [
        {"expected": exp, "opened": got, "count": len(cases), "cases": sorted(cases)}
        for (exp, got), cases in grouped_cases.items()
    ]
    return sorted(pairs, key=lambda item: (-item["count"], item["expected"], item["opened"]))


def activation_dimension(report: dict, *, tools: str, max_turns: int, cost=None) -> dict:
    """The parts of an activation.py score report that a later build is compared on."""
    rows = report.get("cases") or []
    pairs = confusion_pairs(rows)
    result = {
        "status": report.get("status"),
        "suite": {"cases_sha256": report.get("cases_sha256"),
                  "cases": int((report.get("overall") or {}).get("planned") or len(rows))},
        "host": report.get("host_id"), "model": report.get("model"),
        "runner": {"tools": tools, "max_turns": max_turns},
        "overall": counts(report.get("overall") or {}),
        "by_pack": {key: counts(value) for key, value in sorted((report.get("by_pack") or {}).items())},
        "by_lang": {key: counts(value) for key, value in sorted((report.get("by_lang") or {}).items())},
        "cases": {row["id"]: LETTERS.get(row.get("status"), "x") for row in rows},
        "cost_usd": cost,
    }
    if pairs:
        result["confusion"] = pairs
    return result


def stability_dimension(reports: list[dict], cost=None) -> dict:
    """How often each repeated case activated over the repeat runs (partial reports are expected)."""
    cases: dict[str, dict] = {}
    for report in reports:
        for row in report.get("cases") or []:
            letter = LETTERS.get(row.get("status"), "x")
            if letter not in OBSERVED:
                continue
            entry = cases.setdefault(row["id"], {"activated": 0, "runs": 0})
            entry["runs"] += 1
            entry["activated"] += letter in ACTIVATED
    return {"runs": len(reports), "cases": dict(sorted(cases.items())), "cost_usd": cost}


def check_expectation(value: int, expect: str) -> bool | None:
    match = EXPECTATION.match(expect)
    if not match:
        raise ScoreError(f"unknown expectation {expect!r}")
    op, bound = match.group(1), match.group(2)
    if op == "info":
        return None
    if bound is None:
        raise ScoreError(f"expectation {expect!r} needs a number")
    bound = int(bound)
    return {"=": value == bound, ">=": value >= bound, ">": value > bound,
            "<=": value <= bound, "<": value < bound}[op]


def upgrade_dimension(text: str, start: str | None, activation=None) -> dict:
    """Lines variant<TAB>check<TAB>value<TAB>expectation (=0, >=1, >0, info ...)."""
    variants: dict[str, dict] = {}
    for number, line in enumerate(text.splitlines(), 1):
        if not line.strip():
            continue
        parts = line.split("\t")
        if len(parts) != 4:
            raise ScoreError(f"upgrade line {number}: expected variant, check, value, expectation")
        variant, check, value, expect = parts
        try:
            value = int(value)
        except ValueError as exc:
            raise ScoreError(f"upgrade line {number}: value must be an integer") from exc
        ok = check_expectation(value, expect)
        variants.setdefault(variant, {})[check] = {"value": value, "expect": expect, "ok": ok}
    failed = [f"{variant}.{check}" for variant, checks in variants.items()
              for check, item in checks.items() if item["ok"] is False]
    result = {"status": "fail" if failed else "pass" if variants else "not-run", "from": start,
              "variants": variants, "failed": failed}
    if activation is not None:
        result["activation"] = activation
    return result


def load_trial_spec(path: Path = TRIAL_SPEC) -> dict:
    import yaml  # only the trial needs YAML

    spec = yaml.safe_load(Path(path).read_text(encoding="utf-8"))
    if not isinstance(spec, dict):
        raise ScoreError("trial spec must be a mapping")
    for key in ("id", "prompt", "model", "max_turns", "expect_skills", "expect_files"):
        if key not in spec:
            raise ScoreError(f"trial spec needs {key}")
    if not spec["expect_skills"] or not isinstance(spec["expect_skills"], list):
        raise ScoreError("trial spec needs at least one expected skill")
    return spec


def trial_dimension(transcript: str, files: list[str], spec: dict, folders=None) -> dict:
    """Did one natural request, with write tools, open the right skill first and leave the expected files?"""
    import activation  # the same evidence rules as the activation suite

    observation = activation.observe(transcript, folders)
    opened = observation["opened"]
    files = sorted({item.strip().removeprefix("./") for item in files if item.strip()})
    missing = [pattern for pattern in spec["expect_files"]
               if not any(fnmatch.fnmatchcase(name, pattern) for name in files)]
    skill = any(name in opened for name in spec["expect_skills"])
    cost = duration = None
    for event in result_events(transcript):
        cost = event.get("total_cost_usd", cost)
        duration = event.get("duration_ms", duration)
    passed = observation["outcome"] == "completed" and skill and not missing
    return {"status": "pass" if passed else "fail", "id": spec["id"], "model": spec["model"],
            "outcome": observation["outcome"], "skills_opened": opened,
            "expected_skills": list(spec["expect_skills"]), "skill_before_first_write": skill,
            "files": len(files), "missing_files": missing,
            "cost_usd": round(float(cost), 4) if cost is not None else None,
            "duration_s": round(duration / 1000) if duration is not None else None}


def build(args) -> dict:
    identifier = args.id or f"{args.label}@{args.date}"
    if not ID.match(identifier):
        raise ScoreError("the score id is <label>@YYYY-MM-DD with an optional -suffix")
    dimensions = {}
    if args.gates:
        dimensions["gates"] = gates_dimension(Path(args.gates).read_text(encoding="utf-8"))
    if args.jest:
        dimensions["tests"] = tests_dimension(read_json(args.jest))
    if args.activation:
        dimensions["activation"] = activation_dimension(
            read_json(args.activation), tools=args.runner_tools, max_turns=args.max_turns,
            cost=args.activation_cost if args.activation_cost is not None
            else sessions_cost(args.activation_transcripts))
    if args.repeat:
        cost = args.repeat_cost
        if cost is None and args.repeat_transcripts:
            cost = round(sum(sessions_cost(item) or 0 for item in args.repeat_transcripts), 4)
        dimensions["stability"] = stability_dimension([read_json(item) for item in args.repeat], cost)
    if args.trial:
        dimensions["trial"] = read_json(args.trial)
    if args.upgrade:
        extra = None
        if args.upgrade_activation:
            report = read_json(args.upgrade_activation)
            extra = {"status": report.get("status"), "cases_sha256": report.get("cases_sha256"),
                     "overall": counts(report.get("overall") or {}),
                     "cost_usd": sessions_cost(args.upgrade_transcripts)}
        dimensions["upgrade"] = upgrade_dimension(Path(args.upgrade).read_text(encoding="utf-8"),
                                                  args.upgrade_from, extra)
    spent = [value for value in (
        (dimensions.get("activation") or {}).get("cost_usd"),
        (dimensions.get("stability") or {}).get("cost_usd"),
        (dimensions.get("trial") or {}).get("cost_usd"),
        ((dimensions.get("upgrade") or {}).get("activation") or {}).get("cost_usd"),
    ) if value is not None]
    return {
        "schema_version": SCHEMA_VERSION, "id": identifier,
        "project": "bmad-plus", "label": args.label, "measured_on": args.date,
        "source": {"commit": args.commit, "package": args.package or args.label},
        "dimensions": dimensions, "cost_usd": round(sum(spent), 4) if spent else None,
        "notes": args.note or [],
    }


# ---------------------------------------------------------------- history


def load_history(path: Path = HISTORY) -> list[dict]:
    path = Path(path)
    if not path.exists():
        return []
    cards = []
    for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        if not line.strip():
            continue
        try:
            card = json.loads(line)
        except json.JSONDecodeError as exc:
            raise ScoreError(f"history line {number} is not JSON") from exc
        if not isinstance(card, dict) or card.get("schema_version") != SCHEMA_VERSION or "id" not in card:
            raise ScoreError(f"history line {number} is not a schema {SCHEMA_VERSION} score")
        cards.append(card)
    return cards


def append(path: Path, card: dict) -> None:
    """Add one score at the end; an id already present is refused, nothing is ever rewritten."""
    if not isinstance(card, dict) or card.get("schema_version") != SCHEMA_VERSION \
            or not ID.match(str(card.get("id"))):
        raise ScoreError("not a release score")
    path = Path(path)
    if any(item["id"] == card["id"] for item in load_history(path)):
        raise ScoreError(f"{card['id']} is already in the history; measure again under a new id")
    path.parent.mkdir(parents=True, exist_ok=True)
    existing = path.read_bytes() if path.exists() else b""
    with path.open("ab") as handle:
        if existing and not existing.endswith(b"\n"):
            handle.write(b"\n")
        handle.write((json.dumps(card, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8"))


def find(cards: list[dict], key: str) -> int:
    for index, card in enumerate(cards):
        if card["id"] == key:
            return index
    for index in range(len(cards) - 1, -1, -1):
        if cards[index].get("label") == key:
            return index
    raise ScoreError(f"no score {key!r} in the history")


def comparable(old: dict | None, new: dict | None) -> list[str]:
    """Why two activation measurements cannot be set side by side; empty when they can."""
    if not old or not new:
        return ["activation not measured on both sides"]
    reasons = []
    if old.get("status") != "complete" or new.get("status") != "complete":
        reasons.append("an incomplete activation run")
    if old["suite"]["cases_sha256"] != new["suite"]["cases_sha256"]:
        reasons.append("the case suite changed")
    if old.get("model") != new.get("model"):
        reasons.append("the model changed")
    if old["runner"] != new["runner"]:
        reasons.append("the runner (tools or turn budget) changed")
    return reasons


def baseline(cards: list[dict], new_index: int) -> int:
    """The latest earlier score with a comparable activation run, else the one just before."""
    if new_index == 0:
        raise ScoreError("no earlier score to compare with")
    new = cards[new_index]["dimensions"].get("activation")
    for index in range(new_index - 1, -1, -1):
        if not comparable(cards[index]["dimensions"].get("activation"), new):
            return index
    return new_index - 1


def frequency(card: dict, case: str) -> tuple[int, int]:
    """Activations and observations of one case: the main run plus every repeat."""
    dims = card["dimensions"]
    letter = (dims.get("activation") or {}).get("cases", {}).get(case)
    hits, runs = (int(letter in ACTIVATED), 1) if letter in OBSERVED else (0, 0)
    repeat = ((dims.get("stability") or {}).get("cases") or {}).get(case)
    if repeat:
        hits, runs = hits + repeat["activated"], runs + repeat["runs"]
    return hits, runs


def rate_finding(name: str, old: dict, new: dict, key: str) -> dict:
    n1, n2 = old["observed"], new["observed"]
    p1, p2 = old[key] / n1, new[key] / n2
    pooled = (old[key] + new[key]) / (n1 + n2)
    band = Z * math.sqrt(pooled * (1 - pooled) * (1 / n1 + 1 / n2))
    delta = p2 - p1
    kind = "regression" if delta < -band else "evolution" if delta > band else "stable"
    return {"dimension": "activation", "item": name, "kind": kind,
            "detail": f"{old[key]}/{n1} ({p1:.0%}) -> {new[key]}/{n2} ({p2:.0%}), "
                      f"delta {delta:+.0%}, noise band +/-{band:.0%}"}


def status_findings(dimension: str, old: dict | None, new: dict | None) -> list[dict]:
    if not new or new.get("status") in (None, "not-run"):
        return [{"dimension": dimension, "item": "status", "kind": "info", "detail": "not measured"}]
    before = (old or {}).get("status")
    if new["status"] == "pass":
        kind = "evolution" if before == "fail" else "stable"
    elif before == "pass":
        kind = "regression"
    else:
        kind = "suspect"
    return [{"dimension": dimension, "item": "status", "kind": kind,
             "detail": f"{before or 'no baseline'} -> {new['status']}"}]


def compare(old_card: dict, new_card: dict) -> dict:
    old, new = old_card["dimensions"], new_card["dimensions"]
    findings: list[dict] = []

    # Release gates: a gate that passed and now fails is a regression; one still failing is suspect.
    if new.get("gates"):
        before = {item["id"]: item["status"] for item in (old.get("gates") or {}).get("items", [])}
        for item in new["gates"]["items"]:
            was = before.get(item["id"])
            if item["status"] == "fail":
                kind = "regression" if was == "pass" else "suspect"
            elif item["status"] == "pass" and was == "fail":
                kind = "evolution"
            else:
                continue
            findings.append({"dimension": "gates", "item": item["id"], "kind": kind,
                             "detail": f"{was or 'no baseline'} -> {item['status']} (exit {item['exit']})"})
        if new["gates"]["status"] == "pass":
            findings.append({"dimension": "gates", "item": "all", "kind": "stable",
                             "detail": f"{new['gates']['passed']}/{new['gates']['total']} pass"})
    else:
        findings.append({"dimension": "gates", "item": "all", "kind": "info", "detail": "not measured"})

    if new.get("tests"):
        tests, before = new["tests"], old.get("tests") or {}
        if tests["failed"] or tests.get("broken_suites"):
            findings.append({"dimension": "tests", "item": "failures",
                             "kind": "suspect" if before.get("failed") else "regression",
                             "detail": f"{tests['failed']} failed, {tests.get('broken_suites', 0)} broken suites"})
        else:
            findings.append({"dimension": "tests", "item": "failures", "kind": "stable",
                             "detail": f"{tests['passed']} passed, {tests['skipped']} skipped"})
        if before.get("total") and tests["total"] < before["total"]:
            findings.append({"dimension": "tests", "item": "total", "kind": "suspect",
                             "detail": f"{before['total']} -> {tests['total']} tests: some were removed"})

    act_old, act_new = old.get("activation"), new.get("activation")
    reasons = comparable(act_old, act_new)
    if reasons:
        findings.append({"dimension": "activation", "item": "rate", "kind": "info",
                         "detail": "not comparable: " + ", ".join(reasons)})
    else:
        findings.append(rate_finding("rate", act_old["overall"], act_new["overall"], "activated"))
        findings.append(rate_finding("expected_rate", act_old["overall"], act_new["overall"], "expected"))
        for case, letter in act_new["cases"].items():
            was = act_old["cases"].get(case)
            if was not in OBSERVED or letter not in OBSERVED or (was in ACTIVATED) == (letter in ACTIVATED):
                continue
            (h1, r1), (h2, r2) = frequency(old_card, case), frequency(new_card, case)
            shift = (h2 / r2) - (h1 / r1)
            detail = f"{was} -> {letter}; activated {h1}/{r1} -> {h2}/{r2} over all runs"
            if r1 < MIN_RUNS or r2 < MIN_RUNS:
                kind = "suspect" if shift < 0 else "info"
                detail += f" (unconfirmed: fewer than {MIN_RUNS} runs on a side)"
            elif shift < -CONFIRM:
                kind = "regression"
            elif shift > CONFIRM:
                kind = "evolution"
            else:
                kind = "noise"
            findings.append({"dimension": "activation", "item": case, "kind": kind, "detail": detail})
        for pack, value in act_new["by_pack"].items():
            earlier = act_old["by_pack"].get(pack)
            if earlier and earlier["activated"] * value["observed"] != value["activated"] * earlier["observed"]:
                findings.append({"dimension": "activation", "item": f"pack {pack}", "kind": "info",
                                 "detail": f"{earlier['activated']}/{earlier['observed']} -> "
                                           f"{value['activated']}/{value['observed']}"})

    for name in ("trial", "upgrade"):
        if new.get(name) or old.get(name):
            findings += status_findings(name, old.get(name), new.get(name))
    for check in (new.get("upgrade") or {}).get("failed", []):
        findings.append({"dimension": "upgrade", "item": check, "kind": "info", "detail": "check failed"})

    # Cost per stage measured on both sides: totals differ whenever a stage is added.
    for name in ("activation", "stability", "trial"):
        before, after = (old.get(name) or {}).get("cost_usd"), (new.get(name) or {}).get("cost_usd")
        if before and after and after > COST_SUSPECT * before:
            findings.append({"dimension": "cost", "item": name, "kind": "suspect",
                             "detail": f"{before} -> {after} USD"})

    kinds = {item["kind"] for item in findings}
    verdict = ("regression" if "regression" in kinds else "suspect" if "suspect" in kinds
               else "improved" if "evolution" in kinds else "inconclusive" if kinds <= {"info"}
               else "stable")
    result = {"schema_version": SCHEMA_VERSION, "old": old_card["id"], "new": new_card["id"],
              "verdict": verdict, "findings": findings, "summary": summary(old_card, new_card)}
    confusion = list((act_new or {}).get("confusion") or [])
    if confusion:
        result["confusion"] = confusion
    return result


def headline(card: dict) -> dict:
    dims = card["dimensions"]
    act = dims.get("activation") or {}
    overall = act.get("overall") or {}
    gates, tests = dims.get("gates"), dims.get("tests")
    return {
        "gates": f"{gates['passed']}/{gates['total']}" if gates else "-",
        "tests": f"{tests['passed']}/{tests['total']}" if tests else "-",
        "activation": f"{overall['activated']}/{overall['observed']}" if overall else "-",
        "expected": f"{overall['expected']}/{overall['observed']}" if overall else "-",
        "suite": str((act.get("suite") or {}).get("cases_sha256") or "-")[:8],
        "trial": (dims.get("trial") or {}).get("status", "-"),
        "upgrade": (dims.get("upgrade") or {}).get("status", "-"),
        "cost_usd": card.get("cost_usd") if card.get("cost_usd") is not None else "-",
    }


def summary(old_card: dict, new_card: dict) -> list[dict]:
    before, after = headline(old_card), headline(new_card)
    return [{"metric": key, "old": before[key], "new": after[key]} for key in before]


def markdown(report: dict) -> str:
    lines = [f"# Release score: {report['new']} against {report['old']}", "",
             f"Verdict: **{report['verdict']}**", "", "| Metric | Old | New |", "| --- | --- | --- |"]
    lines += [f"| {row['metric']} | {row['old']} | {row['new']} |" for row in report["summary"]]
    lines += ["", "| Dimension | Item | Kind | Detail |", "| --- | --- | --- | --- |"]
    order = {"regression": 0, "suspect": 1, "evolution": 2, "noise": 3, "stable": 4, "info": 5}
    for item in sorted(report["findings"], key=lambda item: order.get(item["kind"], 9)):
        lines.append(f"| {item['dimension']} | {item['item']} | {item['kind']} | {item['detail']} |")
    if report.get("confusion"):
        lines += ["", "## Trigger confusion", "", "| Expected | Opened | Count | Cases |", "| --- | --- | --- | --- |"]
        for pair in report["confusion"]:
            lines.append(f"| {pair['expected']} | {pair['opened']} | {pair['count']} | {', '.join(pair['cases'])} |")
    return "\n".join(lines) + "\n"


def divergent(cards: list[dict], report: dict, against: str | None) -> list[str]:
    """Cases whose activated state differs from the baseline: the ones worth repeating."""
    if against:
        old = cards[find(cards, against)]
    else:
        pool = [card for card in cards if card["dimensions"].get("activation")
                and card["dimensions"]["activation"]["suite"]["cases_sha256"] == report.get("cases_sha256")
                and card["dimensions"]["activation"]["cases"]]
        if not pool:
            return []
        old = pool[-1]
    before = old["dimensions"]["activation"]["cases"]
    now = {row["id"]: LETTERS.get(row.get("status"), "x") for row in report.get("cases") or []}
    return [case for case, letter in now.items()
            if before.get(case) in OBSERVED and letter in OBSERVED
            and (before[case] in ACTIVATED) != (letter in ACTIVATED)]


# ---------------------------------------------------------------- CLI


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    commands = parser.add_subparsers(dest="action", required=True)

    command = commands.add_parser("build", help="assemble one release score from a measurement's outputs")
    command.add_argument("--label", required=True)
    command.add_argument("--date", required=True)
    command.add_argument("--id")
    command.add_argument("--commit")
    command.add_argument("--package")
    command.add_argument("--gates", type=Path)
    command.add_argument("--jest", type=Path)
    command.add_argument("--activation", type=Path)
    command.add_argument("--activation-transcripts", type=Path)
    command.add_argument("--activation-cost", type=float)
    command.add_argument("--runner-tools", default="Read,Glob,Grep,Skill")
    command.add_argument("--max-turns", type=int, default=8)
    command.add_argument("--repeat", type=Path, action="append")
    command.add_argument("--repeat-transcripts", type=Path, action="append")
    command.add_argument("--repeat-cost", type=float)
    command.add_argument("--trial", type=Path)
    command.add_argument("--upgrade", type=Path)
    command.add_argument("--upgrade-from")
    command.add_argument("--upgrade-activation", type=Path)
    command.add_argument("--upgrade-transcripts", type=Path)
    command.add_argument("--note", action="append")
    command.add_argument("--out", type=Path, required=True)

    command = commands.add_parser("trial", help="judge the end-to-end trial transcript")
    command.add_argument("--transcript", required=True, type=Path)
    command.add_argument("--files", required=True, type=Path, help="created files, one relative path per line")
    command.add_argument("--spec", type=Path, default=TRIAL_SPEC)
    command.add_argument("--out", required=True, type=Path)

    command = commands.add_parser("trial-spec", help="print one field of the trial spec")
    command.add_argument("field", choices=("id", "prompt", "model", "max_turns"))
    command.add_argument("--spec", type=Path, default=TRIAL_SPEC)

    command = commands.add_parser("append", help="append a score to the history (never rewrites)")
    command.add_argument("score", type=Path)
    command.add_argument("--history", type=Path, default=HISTORY)

    command = commands.add_parser("compare", help="compare a score with an earlier one")
    command.add_argument("--history", type=Path, default=HISTORY)
    command.add_argument("--new", help="id or label; default: the last score")
    command.add_argument("--old", help="id or label; default: the latest comparable earlier score")
    command.add_argument("--json", type=Path)
    command.add_argument("--markdown", type=Path)

    command = commands.add_parser("divergent", help="list cases whose activation differs from the baseline")
    command.add_argument("--activation", required=True, type=Path)
    command.add_argument("--history", type=Path, default=HISTORY)
    command.add_argument("--against")

    command = commands.add_parser("cost", help="dollar cost reported by host logs (a file or a directory)")
    command.add_argument("path", type=Path)

    args = parser.parse_args(argv)
    try:
        if args.action == "build":
            card = build(args)
            args.out.parent.mkdir(parents=True, exist_ok=True)
            args.out.write_text(json.dumps(card, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            print(json.dumps({"id": card["id"], "headline": headline(card)}, ensure_ascii=False))
        elif args.action == "trial":
            files = args.files.read_text(encoding="utf-8").splitlines() if args.files.exists() else []
            result = trial_dimension(args.transcript.read_text(encoding="utf-8"), files,
                                     load_trial_spec(args.spec))
            args.out.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            print(json.dumps(result, ensure_ascii=False))
        elif args.action == "trial-spec":
            print(load_trial_spec(args.spec)[args.field])
        elif args.action == "append":
            card = read_json(args.score)
            append(args.history, card)
            print(f"appended {card['id']}")
        elif args.action == "compare":
            cards = load_history(args.history)
            if not cards:
                raise ScoreError("the history is empty")
            new_index = find(cards, args.new) if args.new else len(cards) - 1
            old_index = find(cards, args.old) if args.old else baseline(cards, new_index)
            report = compare(cards[old_index], cards[new_index])
            if args.json:
                args.json.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            text = markdown(report)
            if args.markdown:
                args.markdown.write_text(text, encoding="utf-8")
            print(text, end="")
            return 1 if report["verdict"] == "regression" else 0
        elif args.action == "divergent":
            for case in divergent(load_history(args.history), read_json(args.activation), args.against):
                print(case)
        else:
            print(sessions_cost(args.path))
        return 0
    except (OSError, ScoreError, KeyError, TypeError, ValueError) as exc:
        print(json.dumps({"status": "error", "error": str(exc)}), file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
