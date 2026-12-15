# Ghostwriter evaluation cases

Two kinds of cases live here.

- `humanize-chat` and `review-meaning` carry a sealed maintainer replay and run in the scored PR gate.
- The evaluation v2 cases (`source-statuses-en`, `source-claims-pt-br`, `clean-notice-fr`, `scope-refusal-es`, `voice-holdout-en`, `minimal-edit-es`) are native-host cases. They have no replay, so the PR gate does not select them, and a passing structural check says nothing about a model. The protocol they serve is `docs/research/ghostwriter-evaluation-v2.md`.

## Running the v2 cases

Run everything on the project test server, never on a workstation.

1. Structural check, no model call:

   ```bash
   python evals/_runner/run.py --self-check --spec ghostwriter/
   ```

2. Oracle tests of the held-out checks (Jest):

   ```bash
   npx jest tests/unit/ghostwriter-evals-v2.test.js tests/unit/ghostwriter-sources.test.js --coverage=false
   ```

3. A native-host attempt uses the sealed prepare and collect flow in `evals/_runner/README-backend.md`: prepare the case, let the host agent work in the prepared workspace, then collect. Collection runs `checks/check.cjs` from outside the workspace.

## Rules for these cases

- `checks/` is held out. Never copy a file from it into a prompt, a fixture or a writer session. `voice-holdout-en/checks/heldout/` holds author samples reserved for the author-likeness judges.
- A fixture change, a check change or a new expected status needs a matching change in `tests/unit/ghostwriter-evals-v2.test.js`. The two source cases are pinned to what `tools/cli/lib/ghostwriter-sources.js` computes on their fixtures, so a checker change that alters a status fails there first.
- One case gives one observation. Comparing arms, models or versions follows the protocol: same case bytes, same checks, recorded model identity, and the judging rules of section 5.
