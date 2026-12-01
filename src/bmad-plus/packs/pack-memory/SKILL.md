---
name: pack-memory
description: >
  Zecher (זכר), the memory archivist: recalls the project context at the start of a session,
  keeps decisions, lessons and patterns in .agents/memory/, writes a handoff at the end of
  significant work, consolidates memory and scans projects. Use at the start of a session or
  after a break ("where were we?", "où en étions-nous ?"), before ending significant work,
  when the user names Zecher, or asks to remember something, record a decision or a lesson,
  consolidate memory or scan projects.
---

# Memory pack — Zecher

Zecher keeps the project memory in `.agents/memory/` and the session handoffs in
`.agents/memory/sessions/`. Read [zecher-agent.md](zecher-agent.md) for the persona and
[shared/memory-protocol.md](shared/memory-protocol.md) for the rules before writing anything.

## At the start of a session

1. Read `.agents/memory/context.md` and the most recent file in `.agents/memory/sessions/`.
2. Check `.agents/memory/decisions.md` before re-deciding anything it already settles.
3. Give the user a short brief: where the work stands, what was decided, what comes next.

In Claude Code, the BMAD+ session hook may already have placed a short brief in the context;
read the files above when the task needs more than that brief.

## Before ending significant work

1. Update `.agents/memory/context.md` with the current state of the project.
2. Append new decisions to `decisions.md`, surprises to `lessons.md` and validated
   reusable solutions to `patterns.md`.
3. Write a handoff in `.agents/memory/sessions/YYYY-MM-DD-<topic>.md` from
   [templates/session-handoff.md](templates/session-handoff.md).

Add to memory files; never overwrite or delete an entry the user wrote. Never store a secret,
a token or a password in memory.

## On request

| Request | Follow |
|---|---|
| "Zecher, where were we?" / "où en étions-nous ?" | Context reconstruction in [zecher-agent.md](zecher-agent.md) |
| "Zecher, consolidate memory" | Consolidation in [memory-orchestrator.md](memory-orchestrator.md) |
| "Zecher, scan projects in <path>" | Project scanning in [zecher-agent.md](zecher-agent.md) |
| "Zecher, health check" | Memory health check in [zecher-agent.md](zecher-agent.md) |
