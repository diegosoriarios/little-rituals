# ADR-014 — Pairing, leaving, and 18+ gate

**Status:** Accepted

## Context

Members must form exactly one active couple, pair privately, and be adults. Ending a couple is not the same as deleting an account: history should remain readable for both former partners, while the couple stops producing new activity.

## Decision

- **Adult gate** — at signup the member self-declares date of birth; the server validates 18+ and rejects under-18 signup. Store only the minimum needed (`isAdult` + verification timestamp, or DOB if required for revalidation), never display it. Terms/privacy acceptance is required. Store age rating and content descriptors accordingly. This is a self-declaration gate, not ID verification; stronger assurance is added only if required by launch markets/store rules.
- **Pairing invite** — an unpaired member creates one active invite: 8-character code, 24-hour expiry, single-use, hashed server-side, rate-limited, revocable/regenerable. The joiner must be unpaired and 18+. Joining is a Postgres transaction/RPC (`join_couple`); the invite is consumed atomically. No public discovery. The invite dies if the creator pairs, deletes, or the code expires.
- **Couple limit** — one active couple per member, maximum two members. Ended-couple archives do not count as an active couple.
- **Leaving** — either partner may end the couple after confirmation. The couple becomes `ended`: no new tasks, generation, pushes, spending, edits, rerolls, freezes, or you-picks. Shared data (tasks, queue, points, rewards, redemptions, ledger, ratings, no-list/consent, invites) becomes a read-only archive for **both** former members. Both may re-pair; the archive remains accessible to both, even after re-pairing, and is purged if either former member deletes their account.
- **Push** — the other partner receives a neutral push when the couple is ended, with no reason and no task text.
- **Subscription** — the entitlement detaches from the ended couple. The subscriber may reattach to a future couple (ADR-011); the ended-couple archive is not paywalled and remains readable by both former members regardless of current plan.
- **Re-pairing** — allowed, including with the same person; no shared data carries over into the new couple.

## Consequences

- Leaving preserves history for both partners but permanently stops the couple.
- Account deletion after leaving purges the archive for both.
- The archive is an explicit exception to history paywalling so the non-subscriber former partner is not locked out of their own history.
