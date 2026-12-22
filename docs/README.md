# Little Rituals — Domain Docs

Living documentation produced during the grilling/domain-modeling session for the Little Rituals plan.

- [Glossary](./glossary.md) — ubiquitous language.
- ADRs:
  - [ADR-001 Single intensity axis](./adr/0001-single-intensity-axis.md)
  - [ADR-002 Live, retroactive consent](./adr/0002-live-retroactive-consent.md)
  - [ADR-003 No-list model](./adr/0003-no-list-model.md)
  - [ADR-004 Single-step confirmation](./adr/0004-single-step-confirmation.md)
  - [ADR-005 Streak periods and outcomes](./adr/0005-streak-periods-and-outcomes.md)
  - [ADR-006 Veto, pause, and freeze roles](./adr/0006-veto-pause-freeze-roles.md)
  - [ADR-007 Veto cooldown](./adr/0007-veto-cooldown.md)
  - [ADR-008 Ratings](./adr/0008-ratings.md)
  - [ADR-009 Idea submissions](./adr/0009-idea-submissions.md)
  - [ADR-010 Points economy](./adr/0010-points-economy.md)
  - [ADR-011 Subscription entitlement](./adr/0011-subscription-entitlement.md)
  - [ADR-012 Generation, scheduling, push](./adr/0012-generation-scheduling-push.md)
  - [ADR-013 Account deletion](./adr/0013-account-deletion.md)
  - [ADR-014 Pairing, leaving, 18+ gate](./adr/0014-pairing-leaving-age-gate.md)
  - [ADR-015 Backend platform: Supabase](./adr/0015-backend-platform-supabase.md)

Status: domain grilling complete; Supabase core schema, auth, profile, pairing, task confirmation/points/streak loop (including veto cooldown), no-list/consent settings, pause/freeze, private ratings, neutral veto-cooldown visibility, and couple rewards/redemptions/reroll/you-pick implemented and PGlite-validated; live Supabase verification pending project credentials. Since then: curated library content (111 prompts across private, semi-private and public-safe settings; explicit verySexy prompts gated behind server-side feature flags), seed/audit/import tooling, a Cloudflare Pages-ready web/PWA build, and an admin screen (couple management, idea assignment with override, score/streak adjustments with audit log, client error logs, feature flag toggles) have been implemented and await live verification via `npm run smoke:live`.
