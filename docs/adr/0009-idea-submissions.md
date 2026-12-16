# ADR-009 — Idea submissions and accepted-idea reward

**Status:** Accepted

## Context

Members may submit their own ideas to be shared with other couples; accepted ideas reward the submitter with points. Submissions are intimate user-generated content, so moderation, privacy, licensing, and reward integrity must be explicit.

## Decision

- **Eligibility** — 18+ opted-in members in an active couple; free and paid members may submit. No media; text only, length-capped; no names, locations, or personal details. Declared intensity tier + primary act tag; must pass the global safety floor.
- **Privacy** — submissions are private to the submitter and moderators. The partner is not notified and cannot read the submission.
- **Review** — human pre-moderation before any couple can receive the idea. States: `submitted | inReview | accepted | rejected | withdrawn`. Accepted ideas are edited/retagged by a reviewer into an anonymous `LibraryTask`; no public attribution. Rejections are neutral and create no no-list effect.
- **Reward** — 25 points (server-configurable) credited **once** on acceptance through an idempotent ledger entry `submission:{submissionId}`, to the submitter's **currently active couple**. No award for duplicates or rejected ideas; if the submitter has no active couple at decision time, no award. Per-member cap: 5 submissions per week.
- **Hidden bonus** — the submission bonus ledger entry is visible only to the submitter, not the partner. The shared points balance still increases by 25, so the partner may observe a balance change without its reason or attribution.
- **Withdrawal/deletion** — withdrawable while `submitted`/`inReview`. Account deletion erases submission records and the identity link; an already-accepted anonymized library idea may remain unless it contains personal data.
- **Reporting** — accepted user-submitted tasks expose a neutral "Report idea" action, distinct from veto; it queues review and has no points/streak effect. Ratings apply normally and never reverse acceptance or claw back points.

## Consequences

- Moderation capacity and store UGC compliance are required.
- Reward farming is limited by review, caps, duplicates, and once-per-submission idempotency.
- The partner can see a points balance increase without seeing the bonus reason.
