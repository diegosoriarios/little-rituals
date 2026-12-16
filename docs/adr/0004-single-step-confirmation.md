# ADR-004 — Single-step confirmation

**Status:** Accepted

## Context

The spec says "Each partner gets their own task. The other partner marks it done. A confirmed task updates the shared streak and points." A draft introduced both `done` and `confirmed` states without a clear action for `done`.

## Decision

- Confirmation is one action by the non-assignee partner. There is no `done` intermediate state.
- Task statuses: `pending → confirmed`, or terminal `vetoed | rerolled | invalidated | expired`.
- Self-confirm is always rejected. Either partner may veto any task.
- `confirm_task` runs in one Postgres transaction/RPC: require `pending`, caller is non-assignee, live consent passes, couple not paused; mark `confirmed`, set `confirmedBy`, award 10 points, update streak atomically.
- A repeated or concurrent confirmation sees a non-pending status and returns `alreadyConfirmed` with no writes/points.
- No points or streak change on non-confirm transitions.

## Consequences

- No unconfirmed limbo state, no extra notification, fewer race paths.
- Each challenge can award its confirm points exactly once.
