# ADR-008 — Ratings

**Status:** Accepted

## Context

Members need a lightweight way to give feedback on ideas without turning it into a consent control, a partner judgment, or a public review surface.

## Decision

- Each member rates only tasks **assigned to them**, once the task reaches a resolved state (`confirmed`, `vetoed`, `expired`). One upsertable rating per member per task.
- Scale is three levels: `loved | ok | notForMe`. No free-text comments.
- Ratings are **private to the rater**. The partner never sees an individual rating; no pushes, no leaderboard.
- A rating is feedback, not consent:
  - it never changes points, streak, consent, or vetoes;
  - it softly down-weights the task's primary act tag in future tasks assigned to that member (never exclusion, never above consent);
  - it is an anonymized quality signal for library content and review.
- A low rating may offer a `never`/`notLately` shortcut in Settings, but never auto-creates a no-list entry. Only explicit vetoes count toward VetoCooldown.
- Ratings are couple-scoped sensitive data and are included in account deletion.

## Consequences

- No partner-visible scoring or public reviews.
- Rating cannot be used to skip consent, earn points, or manipulate streaks.
