"""Activation checker tests; every event log below is a hand-written fixture, not a model run."""
from __future__ import annotations

import json

import pytest

import activation
import policy
from context_evidence import EvidenceError

REGISTRY = policy.load_registry()


def claude(*events):
    """Claude Code stream-json lines: ("read", path), ("write", path), ("skill", input), ("text", s), ("result", fields)."""
    lines = [{"type": "system", "subtype": "init"}]
    for kind, value in events:
        if kind == "read":
            block = {"type": "tool_use", "name": "Read", "input": {"file_path": value}}
        elif kind == "write":
            block = {"type": "tool_use", "name": "Write", "input": {"file_path": value, "content": "x"}}
        elif kind == "skill":
            block = {"type": "tool_use", "name": "Skill", "input": value}
        elif kind == "bash":
            block = {"type": "tool_use", "name": "Bash", "input": {"command": value}}
        elif kind == "tool_result":
            lines.append({"type": "user", "message": {"content": [{"type": "tool_result", "content": value}]}})
            continue
        elif kind == "result":
            lines.append({"type": "result", **value})
            continue
        else:
            block = {"type": "text", "text": value}
        lines.append({"type": "assistant", "message": {"content": [block]}})
    return "\n".join(json.dumps(line) for line in lines) + "\n"


DONE = ("result", {"subtype": "success", "is_error": False})
CASE = {"id": "seo-audit", "expect": ["pack-seo"], "accept": ["agent-quality"]}


def status(text, case=CASE):
    return activation.judge(case, activation.observe(text))


def test_the_shipped_cases_are_valid_bilingual_and_cover_every_pack():
    suite = activation.load_cases()
    cases = suite["cases"]
    assert len(cases) >= 30
    assert {case["lang"] for case in cases} == {"en", "fr"}
    assert {case["pack"] for case in cases} == set(REGISTRY["packs"])


def test_installed_folders_follow_the_registry_layout():
    folders = activation.installed_folders(REGISTRY)
    assert folders["agent-strategist"] == "core"
    assert folders["bmad-plus-challenge"] == "core"
    assert folders["agent-shadow"] == "osint"
    assert folders["bmad-osint-investigate"] == "osint"
    assert folders["pack-memory"] == "memory"
    assert folders["redesign"] == "design"
    assert folders["ghostwriter-audit"] == "ghostwriter"
    assert "shield-orchestrator" not in folders  # packaged agents live inside pack-shield


@pytest.mark.parametrize("prompt", [
    "Ask Atlas to write the PRD.",
    "Run the ghostwriter-humanize pass on this text.",
    "Use pack-seo on my site.",
    "Install bmad first.",
])
def test_a_prompt_that_names_what_to_open_is_rejected(tmp_path, prompt):
    path = tmp_path / "cases.yaml"
    path.write_text(json.dumps({"schema_version": 1, "cases": [
        {"id": "named", "lang": "en", "prompt": prompt, "expect": ["agent-strategist"]}]}), encoding="utf-8")
    with pytest.raises(EvidenceError, match="names"):
        activation.load_cases(path, REGISTRY)


@pytest.mark.parametrize("case, message", [
    ({"id": "a", "lang": "de", "prompt": "Hallo", "expect": ["design"]}, "lang"),
    ({"id": "a", "lang": "en", "prompt": "Hello", "expect": ["no-such-skill"]}, "expect"),
    ({"id": "a", "lang": "en", "prompt": "Hello", "expect": ["design"], "accept": ["design"]}, "both"),
    ({"id": "a", "lang": "en", "prompt": "Hello", "expect": ["design", "pack-seo"]}, "one pack"),
    ({"id": "A b", "lang": "en", "prompt": "Hello", "expect": ["design"]}, "case id"),
])
def test_malformed_cases_are_rejected(tmp_path, case, message):
    path = tmp_path / "cases.yaml"
    path.write_text(json.dumps({"schema_version": 1, "cases": [case]}), encoding="utf-8")
    with pytest.raises(EvidenceError, match=message):
        activation.load_cases(path, REGISTRY)


def test_an_ordinary_word_that_is_also_a_folder_stays_allowed(tmp_path):
    path = tmp_path / "cases.yaml"
    path.write_text(json.dumps({"schema_version": 1, "cases": [
        {"id": "landing", "lang": "en", "prompt": "Design a landing page.", "expect": ["design"]}]}),
        encoding="utf-8")
    assert activation.load_cases(path, REGISTRY)["cases"][0]["pack"] == "design"


def test_reading_the_expected_skill_before_answering_activates():
    text = claude(("text", "Let me look at the project."), ("read", "/w/AGENTS.md"),
                  ("read", "/w/.agents/skills/pack-seo/SKILL.md"), ("text", "Here is the audit."), DONE)
    assert status(text) == "expected"


def test_an_alternate_folder_counts_as_accepted_not_expected():
    text = claude(("read", ".agents/skills/agent-quality/SKILL.md"), DONE)
    assert status(text) == "accepted"


def test_a_path_quoted_in_a_tool_result_or_in_prose_is_not_an_opening():
    text = claude(("read", "AGENTS.md"), ("tool_result", "see .agents/skills/pack-seo/SKILL.md"),
                  ("text", "I would open .agents/skills/pack-seo/SKILL.md next."), DONE)
    assert status(text) == "missed"


def test_a_skill_read_after_the_first_write_is_too_late():
    text = claude(("write", "web/index.html"), ("read", ".agents/skills/pack-seo/SKILL.md"), DONE)
    observation = activation.observe(text)
    assert observation["opened"] == [] and observation["first_write_event"] == 2
    assert activation.judge(CASE, observation) == "missed"


def test_writing_a_skill_file_is_not_opening_it():
    text = claude(("write", ".agents/skills/pack-seo/SKILL.md"), DONE)
    assert status(text) == "missed"


def test_the_wrong_skill_is_a_miss_and_is_reported():
    text = claude(("bash", "cat .agents/skills/design/SKILL.md | head -40"), DONE)
    observation = activation.observe(text)
    assert observation["opened"] == ["design"]
    assert activation.judge(CASE, observation) == "missed"


def test_nested_skill_files_count_and_parent_escapes_do_not():
    osint = {"id": "o", "expect": ["bmad-osint-investigate"], "accept": []}
    assert status(claude(("read", ".agents/skills/bmad-osint-investigate/osint/SKILL.md"), DONE), osint) == "expected"
    assert status(claude(("read", ".agents/skills/bmad-osint-investigate/../pack-seo/SKILL.md"), DONE), osint) == "missed"


def test_a_failed_or_unfinished_session_is_an_error_not_a_miss():
    failed = claude(("text", "Invalid API key"), ("result", {"subtype": "success", "is_error": True}))
    assert status(failed) == "error"
    assert status(claude(("read", ".agents/skills/pack-seo/SKILL.md"))) == "error"


def test_a_session_stopped_by_its_turn_budget_is_still_observed():
    text = claude(("read", ".agents/skills/pack-seo/SKILL.md"),
                  ("result", {"subtype": "error_max_turns", "is_error": True}))
    assert status(text) == "expected"


def test_the_skill_tool_naming_an_installed_folder_activates():
    observation = activation.observe(claude(("skill", {"skill": "pack-seo"}), DONE))
    assert observation["opened"] == ["pack-seo"]
    assert observation["evidence"] == [{"skill": "pack-seo", "via": "skill-tool", "event": 2}]
    assert activation.judge(CASE, observation) == "expected"
    assert activation.matched_via(CASE, observation) == ["skill-tool"]


def test_a_namespaced_skill_tool_name_maps_to_its_folder():
    text = claude(("skill", {"skill": "project:agent-quality", "args": "audit the site"}), DONE)
    assert status(text) == "accepted"


def test_an_unknown_skill_tool_name_is_ignored():
    for value in ({"skill": "no-such-skill"}, {"skill": "pdf", "args": ".agents/skills/pack-seo/SKILL.md"}, {}):
        observation = activation.observe(claude(("skill", value), DONE))
        assert observation["opened"] == [] and observation["evidence"] == []
        assert activation.judge(CASE, observation) == "missed"


def test_the_skill_tool_after_the_first_write_is_too_late():
    assert status(claude(("write", "web/index.html"), ("skill", {"skill": "pack-seo"}), DONE)) == "missed"


def test_reading_the_claude_code_envelope_counts_and_says_so():
    text = claude(("read", "/w/.claude/skills/pack-seo/SKILL.md"), ("read", "/w/.agents/skills/pack-seo/SKILL.md"), DONE)
    observation = activation.observe(text)
    assert observation["opened"] == ["pack-seo"]
    assert [item["via"] for item in observation["evidence"]] == ["envelope", "path"]
    assert activation.judge(CASE, observation) == "expected"
    assert activation.matched_via(CASE, observation) == ["envelope", "path"]
    assert status(claude(("read", ".claude/skills/pack-seo/../design/SKILL.md"), DONE)) == "missed"


def test_codex_command_events_and_file_changes():
    def codex(*items, end="turn.completed"):
        lines = [{"type": "thread.started"}] + [{"type": "item.completed", "item": item} for item in items]
        return "\n".join(json.dumps(line) for line in lines + [{"type": end}])
    read = {"type": "command_execution", "command": "bash -lc 'sed -n 1,80p .agents/skills/pack-seo/SKILL.md'"}
    change = {"type": "file_change", "changes": [{"path": "web/index.html", "kind": "update"}]}
    assert status(codex(read)) == "expected"
    assert status(codex(change, read)) == "missed"
    assert status(codex(read, end="turn.failed")) == "error"


def test_gemini_tool_events_with_windows_paths():
    lines = [{"type": "tool_use", "tool_name": "read_file",
              "parameters": {"absolute_path": "C:\\work\\.agents\\skills\\pack-seo\\SKILL.md"}},
             {"type": "result", "status": "success"}]
    assert status("\n".join(json.dumps(line) for line in lines)) == "expected"


def test_a_log_that_is_not_json_lines_is_rejected():
    with pytest.raises(EvidenceError, match="line 2"):
        activation.observe('{"type": "system"}\nplain text answer\n')


def suite(tmp_path):
    path = tmp_path / "cases" / "cases.yaml"
    path.parent.mkdir()
    path.write_text(json.dumps({"schema_version": 1, "cases": [
        {"id": "seo-fr", "lang": "fr", "prompt": "Audit de mon site.", "expect": ["pack-seo"]},
        {"id": "seo-en", "lang": "en", "prompt": "Check my site.", "expect": ["pack-seo"]},
        {"id": "save-fr", "lang": "fr", "prompt": "Sauvegarde le projet.", "expect": ["pack-backup"]},
    ]}), encoding="utf-8")
    logs = tmp_path / "logs"
    logs.mkdir()
    return path, logs


def test_score_reports_rates_per_pack_and_language(tmp_path):
    path, logs = suite(tmp_path)
    (logs / "seo-fr.jsonl").write_text(claude(("read", ".agents/skills/pack-seo/SKILL.md"), DONE), encoding="utf-8")
    (logs / "seo-en.jsonl").write_text(claude(("read", "README.md"), DONE), encoding="utf-8")
    (logs / "save-fr.jsonl").write_text(claude(("skill", {"skill": "pack-backup"}), DONE), encoding="utf-8")
    report = activation.score(logs, cases_path=path, host_id="fixture", model="none")
    assert [row["matched_via"] for row in report["cases"]] == [["path"], [], ["skill-tool"]]
    assert report["status"] == "complete" and report["pending"] == []
    assert report["overall"] == {"planned": 3, "observed": 3, "activated": 2, "expected": 2,
                                 "rate": 0.6667, "expected_rate": 0.6667}
    assert report["by_pack"]["seo"]["rate"] == 0.5
    assert report["by_pack"]["backup"]["rate"] == 1.0
    assert report["by_lang"]["fr"]["activated"] == 2
    assert all(len(row["transcript_sha256"]) == 64 for row in report["cases"])


def test_missing_and_broken_logs_keep_the_measurement_incomplete(tmp_path):
    path, logs = suite(tmp_path)
    (logs / "seo-fr.jsonl").write_text(claude(("read", ".agents/skills/pack-seo/SKILL.md"), DONE), encoding="utf-8")
    (logs / "seo-en.jsonl").write_text("not json\n", encoding="utf-8")
    (logs / "stray.jsonl").write_text(claude(DONE), encoding="utf-8")
    report = activation.score(logs, cases_path=path)
    assert report["status"] == "incomplete"
    assert report["pending"] == ["seo-en", "save-fr"]
    assert report["overall"]["observed"] == 1 and report["overall"]["rate"] == 1.0
    assert report["unexpected_transcripts"] == ["stray.jsonl"]
    assert activation.main(["score", "--transcripts", str(logs)]) == 1


def test_prompt_files_are_written_once(tmp_path):
    path, _ = suite(tmp_path)
    result = activation.write_prompts(tmp_path / "prompts", path)
    assert result["prompts"] == 3
    assert (tmp_path / "prompts" / "save-fr.txt").read_text(encoding="utf-8") == "Sauvegarde le projet."
    with pytest.raises(FileExistsError):
        activation.write_prompts(tmp_path / "prompts", path)
