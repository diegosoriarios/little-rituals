# ADR-002 — Consent is live and retroactive

**Status:** Accepted

## Context

Tasks are pre-generated ahead of time. A partner can lower their max intensity, add a no-list entry, or withdraw 18+ opt-in after tasks already exist. The invariant is that the app never assigns anything above the lower of the two settings.

## Decision

- Effective consent is live couple state, evaluated inside every task mutation transaction.
- A consent change transaction updates the member's settings and cancels every `pending`/`queued` task that now exceeds the effective cap or matches the effective no-list.
- Consent cancellation uses terminal status `invalidated` (reason `consent`): zero points, zero streak impact, no shame copy. It is not a partner veto.
- A confirm racing a consent change loses the invariant check on retry; a task above current consent can never be confirmed.
- Already `confirmed` history is immutable: lowering consent does not rewrite or delete it.
- Members may edit only their own max/no-list; both may read the effective union. Withdrawing 18+ opt-in or pausing follows the same neutral invalidation rule.
