# ADR-007 — Veto cooldown

**Status:** Accepted

## Context

Partners asked for repeated rejections to influence future ideas without creating a permanent no-list entry or overriding explicit consent.

## Decision

- After 3 vetoes on tasks sharing the same **primary act tag**, the couple's next 5 task generations exclude that tag; afterward the tag silently returns and the counter resets.
- Counted per couple: any partner's vetoes count. No time window — counter accumulates since the tag's last cooldown and resets when the cooldown triggers.
- "5 ideas" means 5 couple-wide task generations (with two tasks per period, roughly 2.5 periods).
- A veto counts only toward the task's primary act tag, never all tags.
- Cooldown filters at generation/assignment: queued tasks with that tag are replaced and never assigned; an already-issued `pending` task stays until it resolves normally. No consent-style retroactive purge.
- Visible neutrally in Settings ("Photos is cooling down — 2 of 5 ideas"), self-clearing, no manual controls.
- Distinct from no-list: no explicit re-opt-in, no settings entry owned by a member, no consent effect.
