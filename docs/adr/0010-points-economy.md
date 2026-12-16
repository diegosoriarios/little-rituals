# ADR-010 — Points economy

**Status:** Accepted

## Context

Points are couple-level and must stay tight so they do not pile up, while never buying consent, confirmation, or veto overrides. The spec left prices, milestone amounts, spending authority, and free/paid boundaries open.

## Decision

| Action | Cost / award | Rules |
|---|---|---|
| Task confirmed | +10 | Once per task; at most 20 per period when both are confirmed |
| Milestone bonus | +20 at 7, +50 at 30, +100 at 100 | Once per couple per milestone; not repeatable after a break |
| Reroll | −30 | Paid only; assignee rerolls only their own `pending` task; one per task slot per period; replacement inside allowed intensities/no-list |
| Freeze | −80 | Paid only; auto-consumed at period close when the period would otherwise be missed; max 2 consumed per calendar month |
| You-pick | −40 | Paid only; chooser picks the partner's intensity tier inside allowed intensities; replaces that partner's `pending` task for the period; still needs normal confirmation; vetoable with no refund |
| Theme pack | −100 each | Weekend/travel/anniversary; paid plan includes all; free may buy individually; never unlocks intensity or consent |
| Reward redemption | Couple-set | Either partner; records `redeemedBy`; repeatable until archived; no partner approval |
| Submission accepted | +25 | Submitter-only visibility; once per accepted idea |

- Points are one shared couple balance; either partner may spend. The only hidden ledger entry is the submission bonus (ADR-009).
- Balance never goes negative; points do not expire; the ledger is the audit trail.
- No purchase can confirm a task, raise intensity, or override a veto.
- Reward cost is a positive integer; reward edits never rewrite past redemptions.
- Free plan: weekly cadence only, two task slots per week (one per partner). Paid unlocks daily cadence.
- Reroll, freeze, you-pick, and history are paid-only. Theme packs are the only paid-adjacent unlock a free couple may buy with points.

## Consequences

- A paid couple can earn at most 20 points/period from confirmations plus milestone bonuses; sinks are rerolls, freezes, you-pick, theme packs, and couple-set rewards.
- Free couples can earn points but cannot spend them on rerolls, freezes, or you-pick.
