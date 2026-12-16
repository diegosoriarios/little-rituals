# ADR-011 — Couple-level subscription entitlement

**Status:** Accepted

## Context

Subscriptions are purchased through Apple/Google via RevenueCat, but the product sells **one subscription per couple**, not per phone. Store receipts belong to a member's store account, so entitlement must be couple-level while purchases remain member-level. The spec also requires EUR pricing with VAT, obvious cancellation, no Stripe in the app, and a defined lifecycle on lapse and dissolution.

## Decision

- **Identity** — RevenueCat `app_user_id` is the purchasing member's Supabase Auth UID. The Edge Function webhook maps member → active couple and writes the couple's `subscriptions` row; clients never write it.
- **Plans** — monthly and annual, priced in the store and shown localized in EUR incl. VAT (placeholders: €5.99/month, €39.99/year).
- **Purchase** — either partner may buy. If the couple already has an active entitlement, purchase UI is disabled and shows "covered by your partner." A second purchase is recorded as `conflict`, grants no extra features, and surfaces cancel/refund instructions. First active subscription wins; one active entitlement per couple.
- **Statuses** — `active | grace | expired | conflict`. Store grace counts as paid. Cancel keeps access until period end.
- **Lapse** — paid tasks already issued remain playable through their period; future generation drops to free tiers; history is retained but gated; individually purchased theme packs remain; plan-granted packs lock; reroll/freeze/you-pick stop. Resubscribing restores access and history.
- **Dissolution** — the couple entitlement detaches, but Apple/Google billing continues until the purchaser cancels. The subscriber may reattach the still-active subscription to a future couple (one couple at a time) or cancel; the other partner loses access.
- **Account deletion** — warn that store billing is not canceled by deleting the account and show the management link before deletion.
- **Store rules** — no Stripe or external checkout in the app; cancel and restore are obvious; theme packs never unlock intensity or consent; paid tiers are gated only within the effective cap ("do not sell sex or higher intensity" = never sell consent, never sell above the cap, theme packs are never sexual unlocks).

## Consequences

- Entitlement is couple-scoped; both phones benefit from one subscription.
- A second store subscription cannot double-unlock features; support/refund remains a store matter.
- Deleting an account does not stop billing; the user must cancel through the store.
