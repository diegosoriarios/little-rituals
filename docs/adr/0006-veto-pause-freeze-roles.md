# ADR-006 — Distinct roles for veto, pause, and freeze

**Status:** Accepted

## Context

All three controls preserve the streak, so without distinct jobs a free unlimited pause would dominate the paid freeze and blur semantics. Pause is also a safety control and must not punish the couple.

## Decision

- **Veto** — per-task, immediate, free, either partner; neutral kill; if every task issued in the period is vetoed/invalidated, the period is `skipped`. Requires acting on an assigned task before period end.
- **Pause** — couple-level hold either partner may initiate at any time. Immediate effects: pending tasks become `invalidated` (reason `paused`), queued tasks deleted, no generation, no pushes. Current and paused periods are `skipped` (hold, never increment). Only the initiating partner can resume. Resume starts at the next unelapsed period; resolved periods remain immutable.
- **Freeze** — 80 points, max 2 consumed per calendar month. An insurance credit auto-consumed at period close only when the couple is active and the period would otherwise be `missed`; it converts the outcome to `skipped`. Never consumed when the period completes or is already covered.
- Paused time consumes no freezes.
