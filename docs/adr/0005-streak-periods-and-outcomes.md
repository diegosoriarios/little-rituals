# ADR-005 — Streak periods and outcomes

**Status:** Accepted

## Context

Each partner receives their own task, but the spec did not say whether one confirmation or both complete a streak period, how expiry works, or what a shared streak counts.

## Decision

- Period = one couple-local calendar day (`daily`) or Monday–Sunday week (`weekly`), using one shared couple timezone.
- Each period issues one task per partner (two slots).
- **First** `confirmed` task in a period completes it: streak +1 once, +10 points. A second confirmation that period awards its 10 points and milestone credit but no additional streak increment.
- Zero confirmations by period close:
  - `skipped` (streak holds, no increment) if covered by veto/invalidation (all issued tasks), pause, or freeze.
  - `missed` (streak resets to 0) otherwise, i.e. at least one task `expired` unconfirmed.
- Vetoing one task never cancels the partner's task; if that task is confirmed, the period completes. Both vetoed = skipped.
- No late confirmation after period end; no grace window.
- Milestone bonuses fire once per crossing inside the completing transaction.
