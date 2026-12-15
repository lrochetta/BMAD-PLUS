"""Release score tests; every report and event log below is a hand-written fixture, not a model run."""
from __future__ import annotations

import json

import pytest

import release_score as rs

SUITE = "a" * 64


def report(statuses: dict, *, sha=SUITE, status="complete", model="haiku"):
    """An activation.py score report for the given case statuses."""
    rows = [{"id": case, "pack": "core", "lang": "en", "status": value} for case, value in statuses.items()]
    observed = [row for row in rows if row["status"] in ("expected", "accepted", "missed")]
    block = {"planned": len(rows), "observed": len(observed),
             "activated": sum(row["status"] in ("expected", "accepted") for row in observed),
             "expected": sum(row["status"] == "expected" for row in observed)}
    return {"status": status, "cases_sha256": sha, "host_id": "claude-code test", "model": model,
            "overall": block, "by_pack": {"core": block}, "by_lang": {"en": block}, "cases": rows}


def card(label, statuses=None, *, date="2026-12-01", repeats=(), gates=None, tests=None, trial=None,
         upgrade=None, cost=None, tools="Read,Glob,Grep,Skill", **kwargs):
    dims = {}
    if statuses is not None:
        dims["activation"] = rs.activation_dimension(report(statuses, **kwargs), tools=tools, max_turns=8)
    if repeats:
        dims["stability"] = rs.stability_dimension([report(item, status="incomplete") for item in repeats])
    if gates is not None:
        dims["gates"] = rs.gates_dimension(gates)
    if tests is not None:
        dims["tests"] = rs.tests_dimension(tests)
    if trial is not None:
        dims["trial"] = {"status": trial}
    if upgrade is not None:
        dims["upgrade"] = rs.upgrade_dimension(upgrade, "0.23.0")
    return {"schema_version": 1, "id": f"{label}@{date}", "project": "bmad-plus", "label": label,
            "measured_on": date, "source": {}, "dimensions": dims, "cost_usd": cost, "notes": []}


def kinds(result, dimension=None):
    return {item["item"]: item["kind"] for item in result["findings"]
            if dimension is None or item["dimension"] == dimension}


ALL_HIT = {f"c{n}": "expected" for n in range(40)}


def test_gates_lines_give_a_status_and_skips_do_not_count():
    dim = rs.gates_dimension("lint\tpass\t0\t12\njest\tfail\t1\t180\npytest\tskip\t0\t0\n")
    assert dim["status"] == "fail" and dim["passed"] == 1 and dim["total"] == 2
    assert rs.gates_dimension("lint\tpass\t0\t3\n")["status"] == "pass"
    assert rs.gates_dimension("")["status"] == "not-run"
    with pytest.raises(rs.ScoreError):
        rs.gates_dimension("lint passed\n")


def test_jest_totals_count_skipped_and_broken_suites():
    dim = rs.tests_dimension({"numTotalTests": 3104, "numPassedTests": 3103, "numFailedTests": 0,
                              "numPendingTests": 1, "numRuntimeErrorTestSuites": 0})
    assert dim == {"status": "pass", "total": 3104, "passed": 3103, "failed": 0, "skipped": 1,
                   "broken_suites": 0}
    assert rs.tests_dimension({"numTotalTests": 5, "numRuntimeErrorTestSuites": 1})["status"] == "fail"


def test_activation_keeps_counts_and_one_letter_per_case():
    dim = rs.activation_dimension(report({"a": "expected", "b": "accepted", "c": "missed", "d": "error"}),
                                  tools="Read,Skill", max_turns=8, cost=0.5)
    assert dim["cases"] == {"a": "e", "b": "a", "c": "m", "d": "x"}
    assert dim["overall"] == {"observed": 3, "activated": 2, "expected": 1}
    assert dim["suite"] == {"cases_sha256": SUITE, "cases": 4}
    assert dim["runner"] == {"tools": "Read,Skill", "max_turns": 8} and dim["cost_usd"] == 0.5


def test_stability_counts_only_observed_runs_of_each_case():
    dim = rs.stability_dimension([report({"a": "expected", "b": "missing"}, status="incomplete"),
                                  report({"a": "missed", "b": "accepted"}, status="incomplete")])
    assert dim["runs"] == 2
    assert dim["cases"] == {"a": {"activated": 1, "runs": 2}, "b": {"activated": 1, "runs": 1}}


def test_upgrade_checks_follow_their_written_expectation():
    dim = rs.upgrade_dimension("plain\tupdate_exit\t0\t=0\nplain\trouting\t1\t>=1\n"
                               "edited\trouting\t0\t>=1\nedited\tskills\t28\tinfo\n", "0.23.0")
    assert dim["status"] == "fail" and dim["failed"] == ["edited.routing"]
    assert dim["variants"]["edited"]["skills"]["ok"] is None
    assert rs.upgrade_dimension("p\tx\t3\t>0\n", None)["status"] == "pass"
    with pytest.raises(rs.ScoreError):
        rs.upgrade_dimension("p\tx\t3\tabout three\n", None)


def test_append_only_adds_a_line_and_refuses_a_known_id(tmp_path):
    history = tmp_path / "scores.jsonl"
    history.write_bytes(b'{"schema_version":1,"id":"0.1.0@2026-01-01"}')  # no final newline
    rs.append(history, card("0.2.0"))
    lines = history.read_text(encoding="utf-8").splitlines()
    assert lines[0] == '{"schema_version":1,"id":"0.1.0@2026-01-01"}'
    assert json.loads(lines[1])["id"] == "0.2.0@2026-12-01"
    with pytest.raises(rs.ScoreError, match="already"):
        rs.append(history, card("0.2.0"))
    with pytest.raises(rs.ScoreError):
        rs.append(history, {"schema_version": 1, "id": "no date"})
    assert len(rs.load_history(history)) == 2


def test_a_small_drop_stays_inside_the_noise_band():
    old = card("1", ALL_HIT, date="2026-11-01")
    new = card("2", {**ALL_HIT, "c0": "missed", "c1": "missed"})
    assert kinds(rs.compare(old, new), "activation")["rate"] == "stable"


def test_a_large_drop_is_a_regression_and_fails_compare(tmp_path):
    old = card("1", ALL_HIT, date="2026-11-01")
    new = card("2", {**ALL_HIT, **{f"c{n}": "missed" for n in range(20)}})
    result = rs.compare(old, new)
    assert kinds(result, "activation")["rate"] == "regression" and result["verdict"] == "regression"
    history = tmp_path / "h.jsonl"
    rs.append(history, old)
    rs.append(history, new)
    assert rs.main(["compare", "--history", str(history), "--markdown", str(tmp_path / "c.md")]) == 1
    assert "Verdict: **regression**" in (tmp_path / "c.md").read_text(encoding="utf-8")


def test_a_flipped_case_is_suspect_until_repeats_confirm_or_dismiss_it():
    old = card("1", ALL_HIT, date="2026-11-01")
    single = card("2", {**ALL_HIT, "c5": "missed"})
    assert kinds(rs.compare(old, single), "activation")["c5"] == "suspect"

    steady_old = card("1", ALL_HIT, date="2026-11-01", repeats=[{"c5": "expected"}] * 3)
    confirmed = card("2", {**ALL_HIT, "c5": "missed"}, repeats=[{"c5": "missed"}] * 3)
    assert kinds(rs.compare(steady_old, confirmed), "activation")["c5"] == "regression"

    flaky = card("2", {**ALL_HIT, "c5": "missed"},  # 4/4 -> 2/4: half as often is not enough
                 repeats=[{"c5": "expected"}, {"c5": "expected"}, {"c5": "missed"}])
    assert kinds(rs.compare(steady_old, flaky), "activation")["c5"] == "noise"
    rare = card("2", {**ALL_HIT, "c5": "missed"},  # 4/4 -> 1/4
                repeats=[{"c5": "expected"}, {"c5": "missed"}, {"c5": "missed"}])
    assert kinds(rs.compare(steady_old, rare), "activation")["c5"] == "regression"


def test_activation_from_another_suite_model_or_runner_is_not_compared():
    old = card("1", ALL_HIT, date="2026-11-01")
    for new in (card("2", ALL_HIT, sha="b" * 64), card("2", ALL_HIT, model="sonnet"),
                card("2", ALL_HIT, tools="Read,Glob,Grep")):
        finding = kinds(rs.compare(old, new), "activation")
        assert finding == {"rate": "info"}


def test_gates_tests_trial_and_upgrade_regressions():
    old = card("1", gates="lint\tpass\t0\t1\njest\tpass\t0\t9\n", date="2026-11-01",
               tests={"numTotalTests": 10, "numPassedTests": 10}, trial="pass",
               upgrade="plain\tupdate_exit\t0\t=0\n")
    new = card("2", gates="lint\tfail\t1\t1\njest\tpass\t0\t9\n",
               tests={"numTotalTests": 8, "numPassedTests": 7, "numFailedTests": 1}, trial="fail",
               upgrade="plain\tupdate_exit\t1\t=0\n")
    result = rs.compare(old, new)
    assert kinds(result, "gates") == {"lint": "regression"}
    assert kinds(result, "tests") == {"failures": "regression", "total": "suspect"}
    assert kinds(result, "trial") == {"status": "regression"}
    assert kinds(result, "upgrade")["status"] == "regression"
    assert rs.compare(new, old)["verdict"] == "improved"


def test_cost_growth_of_a_stage_is_flagged_and_an_added_stage_is_not():
    old, new = card("1", ALL_HIT, date="2026-11-01"), card("2", ALL_HIT)
    old["dimensions"]["activation"]["cost_usd"], new["dimensions"]["activation"]["cost_usd"] = 0.5, 0.9
    assert kinds(rs.compare(old, new), "cost") == {"activation": "suspect"}
    new["dimensions"]["activation"]["cost_usd"] = 0.6
    new["dimensions"]["trial"] = {"status": "pass", "cost_usd": 0.45}
    assert kinds(rs.compare(old, new), "cost") == {}


def test_nothing_comparable_is_inconclusive_and_passing_gates_are_stable():
    assert rs.compare(card("1", ALL_HIT, date="2026-11-01"),
                      card("2", ALL_HIT, sha="b" * 64))["verdict"] == "inconclusive"
    result = rs.compare(card("1", date="2026-11-01"), card("2", gates="lint\tpass\t0\t1\n"))
    assert result["verdict"] == "stable" and kinds(result, "gates") == {"all": "stable"}


def test_the_baseline_is_the_latest_comparable_score():
    cards = [card("1", ALL_HIT, date="2026-11-01"), card("2", ALL_HIT, sha="b" * 64, date="2026-11-02"),
             card("3", ALL_HIT, date="2026-11-03")]
    assert rs.baseline(cards, 2) == 0
    assert rs.baseline(cards, 1) == 0  # nothing comparable: the one just before
    with pytest.raises(rs.ScoreError):
        rs.baseline(cards, 0)


def test_divergent_lists_the_cases_worth_repeating():
    cards = [card("1", {"a": "expected", "b": "missed", "c": "accepted"})]
    now = report({"a": "missed", "b": "accepted", "c": "expected"})
    assert rs.divergent(cards, now, None) == ["a", "b"]
    assert rs.divergent(cards, report({"a": "missed"}, sha="b" * 64), None) == []


def claude_log(*blocks, cost=0.25):
    lines = [{"type": "system", "subtype": "init"}]
    lines += [{"type": "assistant", "message": {"content": [block]}} for block in blocks]
    lines.append({"type": "result", "subtype": "success", "is_error": False,
                  "total_cost_usd": cost, "duration_ms": 61000})
    return "\n".join(json.dumps(line) for line in lines) + "\n"


SPEC = {"id": "t", "prompt": "p", "model": "sonnet", "max_turns": 60,
        "expect_skills": ["design-moodboard"], "expect_files": [".atelier/moodboard/*.html"]}
FOLDERS = frozenset({"design-moodboard", "pack-design"})
SKILL = {"type": "tool_use", "name": "Skill", "input": {"skill": "design-moodboard"}}
WRITE = {"type": "tool_use", "name": "Write", "input": {"file_path": "/p/.atelier/moodboard/a.html"}}


def test_trial_passes_when_the_skill_opens_before_writing_and_files_exist():
    result = rs.trial_dimension(claude_log(SKILL, WRITE), ["./.atelier/moodboard/a.html", ""], SPEC, FOLDERS)
    assert result["status"] == "pass" and result["files"] == 1
    assert result["cost_usd"] == 0.25 and result["duration_s"] == 61


def test_trial_fails_on_a_late_skill_or_a_missing_file():
    late = rs.trial_dimension(claude_log(WRITE, SKILL), [".atelier/moodboard/a.html"], SPEC, FOLDERS)
    assert late["status"] == "fail" and not late["skill_before_first_write"]
    empty = rs.trial_dimension(claude_log(SKILL, WRITE), ["notes.md"], SPEC, FOLDERS)
    assert empty["status"] == "fail" and empty["missing_files"] == [".atelier/moodboard/*.html"]


def test_cost_sums_the_last_result_of_each_log(tmp_path):
    (tmp_path / "a.jsonl").write_text(claude_log(cost=0.1), encoding="utf-8")
    (tmp_path / "b.jsonl").write_text(claude_log(cost=0.2) + claude_log(cost=0.3), encoding="utf-8")
    assert rs.sessions_cost(tmp_path) == 0.4
    assert rs.sessions_cost(tmp_path / "absent") is None


def test_the_shipped_history_and_trial_spec_are_valid():
    cards = rs.load_history()
    assert cards, "the history is seeded"
    assert len({item["id"] for item in cards}) == len(cards)
    for item in cards:
        assert rs.ID.match(item["id"]) and item["project"] == "bmad-plus"
        rs.headline(item)
    for index in range(1, len(cards)):
        rs.compare(cards[rs.baseline(cards, index)], cards[index])
    spec = rs.load_trial_spec()
    assert spec["expect_skills"] and spec["expect_files"]


def test_confusion_pairs_tracks_missed_skills_and_renders_markdown():
    rep = report({"a": "missed", "b": "missed", "c": "expected"})
    rep["cases"][0]["expect"] = ["pack-growth"]
    rep["cases"][0]["opened"] = ["pack-seo"]
    rep["cases"][1]["expect"] = ["pack-growth"]
    rep["cases"][1]["opened"] = ["pack-seo", "agent-strategist"]
    rep["cases"][2]["expect"] = ["agent-quality"]
    rep["cases"][2]["opened"] = ["agent-quality"]

    dim = rs.activation_dimension(rep, tools="Read,Skill", max_turns=8)
    assert dim["confusion"] == [
        {"expected": "pack-growth", "opened": "pack-seo", "count": 2, "cases": ["a", "b"]},
        {"expected": "pack-growth", "opened": "agent-strategist", "count": 1, "cases": ["b"]},
    ]

    old = card("1", ALL_HIT, date="2026-11-01")
    new = card("2", {"c0": "expected"}, date="2026-12-01")
    new["dimensions"]["activation"]["confusion"] = dim["confusion"]
    diff = rs.compare(old, new)
    assert diff["confusion"] == dim["confusion"]
    md = rs.markdown(diff)
    assert "## Trigger confusion" in md
    assert "| pack-growth | pack-seo | 2 | a, b |" in md

    clean_diff = rs.compare(old, card("3", ALL_HIT, date="2026-12-02"))
    assert "confusion" not in clean_diff
    assert "## Trigger confusion" not in rs.markdown(clean_diff)
