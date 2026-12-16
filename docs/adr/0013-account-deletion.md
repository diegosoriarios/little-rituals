# ADR-013 — Account deletion and couple dissolution

**Status:** Accepted

## Context

The done criterion requires that deleting an account removes that couple's data. Tasks about sex life are special-category data, so erasure must be real, while accidental deletion should be recoverable. Apple/Google billing is outside our data and cannot be canceled by deleting an account.

## Decision

- **Grace period** — a deletion request starts a 7-day, cancelable grace period. The account is marked `pendingDeletion`; the couple enters a deletion hold: pending tasks are `invalidated` (reason `deletion`), queued tasks are deleted, generation and pushes stop. The requester is signed out. Signing in and confirming cancellation restores the account and couple to active state. Couple membership is locked during the hold.
- **Purge at day 7** — delete the Supabase auth user, profile, device tokens, couple row, tasks and queued tasks, rewards and redemptions, points ledger, ratings, no-list/consent, invite codes, subscription mapping, and pending/rejected/withdrawn submissions. The other member's account remains but is unpaired; their active `couple_id` is cleared. Both paths are idempotent; a database trigger on `auth.users` deletion finishes cleanup if the Edge Function is interrupted. Accepted library ideas keep `source_submission_id = null`.
- **Remaining partner** — receives a neutral push when the couple is actually dissolved at the end of grace ("Your couple has ended"), with no reason and no task text; during grace they see an in-app hold status. Deleting either account ends the couple.
- **Subscriptions** — store billing is not canceled. Warn and show the management link before the request; the subscriber may restore/reattach later; the partner loses entitlement at purge.
- **Submissions** — accepted ideas are shown to other couples **without the submitter's name or public attribution**. The internal submitter link is retained while the submission exists (not treated as anonymous for reward/moderation/audit). On account deletion, the submission record and identity link are erased; the accepted idea remains in the library with no submitter link or attribution.
- **Retention** — no legal/store retention beyond store billing. Live data is purged; provider backups expire per their retention policy (documented in the privacy policy). No task text in logs.
- **Concurrency** — if both partners request deletion, each request deletes its own account; cleanup is idempotent.

## Consequences

- Accidental deletion is recoverable for 7 days, but the couple is on hold during that time.
- Deletion does not cancel App Store/Play billing; the user must cancel through the store.
- Accepted community ideas lose their submitter link on erasure.
