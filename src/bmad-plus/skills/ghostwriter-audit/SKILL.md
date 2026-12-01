---
name: ghostwriter-audit
description: Run the read-only Ghostwriter audit on a selected draft, then confirm or dismiss each finding against the passage and its reader. Use when an author asks which wording habits, artifacts or citation problems a text contains, before a humanize or improve pass, or to compare a revision with its draft.
---

# Audit a draft without editing it

Open the Ghostwriter pack beside the installed skills. Read its [editorial contract](../pack-ghostwriter/shared/editorial-contract.md). The [audit workflow](../pack-ghostwriter/workflows/audit.md) describes the full task. In a source checkout these resources live in `../../packs/pack-ghostwriter/` under the same relative names. If a required resource is missing, identify its path before proceeding.

1. Identify the exact file, its language and the reader. Run `npx --no-install bmad-plus ghostwriter audit <file> --lang <code> --json` from the project root in the project's authorized execution environment. Add `--include-candidates` only when the author wants the unvalidated rules too. If the command is unavailable, say so and review by reading. Never present a reading as engine output.
2. Read the result header first. Record the catalog version, the languages and rules that ran, the rules skipped and any truncation. A status other than `ok` limits what the report covers.
3. Open every finding at its line and column. Read the sentence and its neighbours. Confirm a finding only when the passage costs this reader time, precision or trust, and say how. Dismiss it, with the reason, when the wording does real work in its genre. A finding is a lead for an editor and says nothing about who wrote the text.
4. Keep the three kinds of action apart. `suggest` invites a wording change. `verify` asks for a check of a fact, a reference or a figure. `report` only describes. For invisible characters, metadata and disclosure labels, describe what is there and leave it in place.
5. Deliver the confirmed findings grouped by passage, each with the quoted words, the effect on the reader and a direction for the fix. Put the dismissed ones and the coverage limits after them. Leave the file untouched. When the author wants the fixes made, hand the confirmed list to the humanize or improve workflow.

A French release note reads « Cette mise à jour apporte une valeur ajoutée significative à votre quotidien. » The audit flags an empty claim. The confirmed finding quotes the sentence, notes that the reader still does not know what changed, and asks the author for the missing fact: which screen moved, which delay shrank. The engine output alone proves nothing about the origin of that sentence.
