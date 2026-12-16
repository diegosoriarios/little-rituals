# ADR-003 — No-list model: hard boundaries vs soft snoozes

**Status:** Accepted

## Context

A permanent no-list can feel overly restrictive ("I don't like photos, but maybe someday"), while always serving the idea is coercive. A shared couple list would let one partner erase the other's boundary, and free-text-only entries cannot deterministically invalidate pre-generated tasks.

## Decision

- Max 5 entries per member; each member owns and edits only their own.
- Effective no-list = union of both members' active entries + immutable global safety floor (no public, no photos).
- Two modes per entry:
  - `never` — hard boundary; never generated or shown; no prompts; removable only by owner.
  - `notLately` — soft snooze; excluded while active. After a default 30-day interval, Settings may show a neutral "Ready to see X again?" prompt. Re-enabling is explicit; the entry never auto-returns, never appears in a task, and never pushes. MVP uses a fixed default interval (no duration picker).
- Entries reference a reviewed act-tag taxonomy, with optional short free-text notes. Every library and generated task carries `actTags`. A task is blocked when its tags intersect the effective no-list or text matches a free-text note conservatively.
- LLM prompts receive the effective union + floor; server re-checks output tags before storing.
- Adding an entry retroactively invalidates matching `pending`/`queued` tasks (ADR-002).
- Veto is separate and per-task. Repeated vetoes may offer a snooze in Settings but never auto-create a no-list entry.
