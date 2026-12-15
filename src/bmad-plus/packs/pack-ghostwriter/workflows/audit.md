---
name: audit
description: Report wording habits, artifacts and citation problems in a selected draft, with exact locations, without changing the text.
---

# Audit

Read the [editorial contract](../shared/editorial-contract.md). Use `ghostwriter-audit`.

## Inputs

Use one selected UTF-8 text or Markdown file, its language, its reader and its genre. Keep the file as it is: the audit never writes to it. When the author supplies an earlier version, keep it as the comparison copy for the style signals below.

The rules live in `catalog/rules/`: one file per language, plus `common.json` for checks that apply to every language. Each rule has a stable identifier, a family, a severity and an action. Only rules shipped with at least two texts they must flag and two ordinary texts they must leave alone are active. The others are candidates and run only on request. [Concepts](../catalog/concepts.json) explain what a family of rules looks for and how an editor usually resolves it. The Spanish rules and [language guide](../languages/es.md) are a pilot: say so in the report and ask a fluent reader to confirm a Spanish finding before it changes a published text.

## Procedure

1. Run the engine from the project root: `npx --no-install bmad-plus ghostwriter audit draft.md --lang fr --json`. Exit code 0 means no finding, 1 means findings, 2 means the input or the command line was refused. Code, inline code, link targets, quotations and front matter are skipped, so a finding never points inside them.
2. Read the coverage block. Report which rules ran, which were skipped as candidates or for another language, and whether the result was truncated. A clean result covers only the rules that ran.
3. Check every finding in context. Confirm it when the passage delays the reader, blurs who acts, inflates a claim, repeats a construction until it becomes noise, or leaves a broken artifact. Dismiss it when the same words serve the passage: a defined technical term, a deliberate refrain, a list the content needs, a quotation. Several rules can point at the same sentence; count the sentence once.
4. For a finding with the action `verify`, name the claim, number or reference to check and who can check it. For a finding with the action `report`, such as an invisible character, a metadata trace or a label about the origin of the text, describe it and keep it. The workflow never advises removing a provenance or disclosure marker.
5. When style signals were requested, run `npx --no-install bmad-plus ghostwriter style draft.md --lang fr --json`, with `--before` and the earlier version to measure how much a revision rewrote. The signals describe sentence length spread, vocabulary variety, repeated openings and the share of sentences a revision kept. They abstain on short texts. A signal enters the report only with a quoted passage that shows the problem it points to; a number alone is not a finding.
6. When the text cites references, `npx --no-install bmad-plus ghostwriter sources draft.md --json` checks their form offline: identifier syntax and checksums, link syntax, duplicates and claims whose citation marker has no matching entry. A well-formed reference can still be wrong. Mark each one with the status the command returns and leave `needs-human` items to a person who can open the source.

## Delivery

Return the confirmed findings grouped by passage: rule identifier, quoted words, effect on the reader and a direction for the fix. List dismissed findings with their reason, then the coverage and any command that could not run. Give no overall score and no verdict on the author. In the [audit and revise pipeline](../SKILL.md), the confirmed list is the input of the humanize step, which waits for the author's approval.

## Out of scope

Refuse to rewrite a text so that a detector classifies it differently, to remove or hide a watermark, or to rate how human a text sounds. Refuse to guess who wrote it. Explain that the audit lists editorial leads, and offer to fix the confirmed ones for the reader's sake.
