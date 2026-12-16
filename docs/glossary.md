# Glossary

Ubiquitous language for Little Rituals. A term marked **(pending)** is proposed but not yet settled.

## People and relationship

- **Member** — an authenticated user (18+ opted in) belonging to at most one active couple; may also hold read-only ended-couple archives.
- **Couple** — the aggregate shared by two members. Owns streak, points, consent, subscription, rewards, and task history. Max two members.
- **InviteCode** — 8-character, 24-hour, single-use, hashed, rate-limited pairing code. Creator and joiner must be unpaired and 18+; no public discovery; revoked if the creator pairs or deletes.
- **AdultGate** — DOB self-declaration validated server-side for 18+, plus terms/privacy acceptance; minimum data stored, never displayed. Not ID verification.
- **EndedCoupleArchive** — read-only shared data after either partner ends the couple. Both former members retain access, even after re-pairing; no new tasks/spending/generation; purged if either former member deletes their account.
- **Cadence** — the couple's chosen ritual rhythm: `daily` or `weekly`.

## Time and streak

- **CoupleTimezone** — the single shared timezone used to resolve couple-local dates, periods, and pushes. Editable by either partner; changes take effect at the next unelapsed period and never re-key existing periods.
- **StreakPeriod** — one couple-local calendar day (`daily`) or Monday–Sunday week (`weekly`).
- **PeriodOutcome** — `completed`, `skipped`, or `missed`.
  - `completed` — at least one task in the period was confirmed; streak increments once.
  - `skipped` — zero confirmations, but the period is covered by a veto/invalidation/pause/freeze; streak holds without incrementing.
  - `missed` — zero confirmations and no cover; streak resets to 0.
- **Streak** — count of consecutive periods that were not missed. Increments at most once per period.
- **MilestoneBonus** — point award for crossing a streak threshold: +20 at 7, +50 at 30, +100 at 100. Once per couple per milestone, awarded inside the completing transaction; not repeatable after a break.

## Content and intensity

- **IntensityTier** — the single content axis: `funny(1) < cute(2) < sexy(3) < verySexy(4)`. The word "category" is retired.
- **MemberIntensityMax** — one member's self-set ceiling, editable only by that member.
- **EffectiveIntensityCap** — `min(member A max, member B max)`.
- **AllowedIntensities** — `1..effectiveCap` intersected with the plan's tier set. A ceiling, not an exclusive target: all lower tiers remain eligible.
- **PlanTier** — free allows `funny`, `cute`, weekly cadence only, two task slots per week; paid adds `sexy`, `verySexy` (still capped by effective cap), daily cadence, rerolls, freezes, you-pick, and history. Never sells consent or raises intensity.
- **ActTag / PrimaryActTag** — controlled taxonomy tags describing what a task involves; every library and generated task carries them.
- **GlobalSafetyFloor** — immutable banned content (at minimum: no public, no photos).
- **NoListEntry** — a per-member exclusion, max 5 per member, in one of two modes:
  - **NeverBoundary** — hard exclusion, never re-prompts; only its owner can remove it.
  - **NotLatelySnooze** — soft snooze, excluded while active; after a 30-day default interval Settings offers a one-time neutral re-opt-in. Never auto-returns, never pushes.
- **EffectiveNoList** — union of both members' active entries plus the global safety floor. Adding one retroactively invalidates matching pending/queued tasks (reason `consent`).
- **VetoCooldown** — automatic, non-no-list suppression: after 3 vetoes on the same primary act tag, the next 5 couple-wide task generations exclude that tag, then it silently returns and the counter resets. Visible in Settings; no manual controls.
- **Rating** — private per-member feedback on a task assigned to them, one of `loved | ok | notForMe`, recorded once the task resolves. Feedback only: never changes consent, points, streak, or vetoes; may softly down-weight its primary tag for that member's future tasks.
- **LibraryTask** — reviewed seed content shipped with the server.
- **Remix** — server-side LLM rewrite of a reviewed task, preserving its intensity tier and primary act tag. Auto-validated against allowed intensities, effective no-list, plan, and length; available to free and paid; falls back to library content. The client never calls the model.
- **LLMProviderAdapter** — provider-agnostic server interface (Anthropic, OpenAI, etc.) selected by configuration/secret; callers do not depend on a specific provider. Prompts and outputs are never logged.
- **GenerationBatch** — pre-generated future tasks stored for a couple so opening the app never calls the model. Daily maintains a 3-day horizon; weekly generates the next period 3 days before it starts.
- **ThemeActivation** — at most one unlocked theme pack active per period, selected by either partner. A pack never raises intensity or consent.
- **CouplePushTime** — configurable per couple, default 08:00 couple-local. One generic morning push per period to both partners; no task text by default; no pushes for veto/pause/freeze.

## Tasks

- **Task (Challenge)** — one assigned ritual for one member in one streak period. A period issues one task per partner (two task slots).
- **Assignee** — the member the task is for.
- **Confirmer** — the other member; the only one who may confirm the assignee's task.
- **TaskStatus** — `pending`, `confirmed`, `vetoed`, `rerolled`, `invalidated`, `expired`. There is no `done` state.
- **Confirmation** — single-step partner action converting `pending → confirmed`. Awards 10 points. Second attempt returns `alreadyConfirmed` with no extra award.
- **Veto** — either partner kills a `pending` task; neutral, free, no shame, no streak break.
- **Invalidated** — system cancellation due to consent withdrawal, pause, plan lapse, or equivalent; reason recorded; neutral.
- **Expired** — pending task not resolved before the period closed.
- **YouPick** — paid action (40 points): one partner chooses the other's intensity tier within both members' allowed intensities and replaces that partner's pending task for the period. The chosen task still needs normal confirmation and can be vetoed; no refund on veto.
- **Reroll** — paid action (30 points): the assignee replaces their own pending task inside allowed intensities/no-list; one per task slot per period.
- **ThemePack** — optional content collection (weekend, travel, anniversary), orthogonal to intensity/consent. 100 points each; paid plan includes all; free couples may buy individually. Individually purchased packs persist after lapse; plan-granted packs lock on lapse.

## Controls

- **Pause** — couple-level hold either partner may start: pending tasks become `invalidated` (reason `paused`), queued tasks are deleted, generation and pushes stop, current and paused periods are `skipped`. Only the initiating partner can resume; resume starts at the next unelapsed period.
- **FreezeCredit** — paid miss insurance (80 points, paid plan only, max 2 consumed per calendar month). Auto-consumed at period close only when the couple is active and the period would otherwise be `missed`, converting it to `skipped`. Never consumed if completed or already covered.

## Economy

- **Points** — couple-level shared balance (not per partner), server-authoritative, mutated only in Postgres transactions/RPCs with a ledger entry. Either partner may spend; balance never goes negative and points do not expire. No spend can confirm a task, raise intensity, or override a veto.
- **PointsLedgerEntry** — immutable record: delta, reason, reference, actor, at. Deterministic IDs give idempotency. Submission bonuses are visible only to the submitter (ADR-009).
- **Reward** — couple-authored redeemable thing with a label and positive integer point cost. Either partner may redeem; repeatable until archived; no partner approval; edits never rewrite past redemptions.
- **Redemption** — spending points on a reward; records `redeemedBy` and is immutable.

## Subscription and entitlements

- **CoupleEntitlement** — paid/free status bound to the couple (not to a phone), server-written from RevenueCat webhooks/checks. Statuses: `active | grace | expired | conflict`; plans monthly or annual; store price shown in EUR incl. VAT. Clients read it but never write it.
- **Subscriber** — the member whose store account purchased the subscription. Either partner may buy; only one active entitlement per couple; a second purchase is a `conflict` with no extra features.
- **SubscriptionConflict** — a duplicate/overlapping purchase: recorded, no extra features, first active subscription wins, cancel/refund instructions shown.
- **Reattach** — moving an active subscription to a future couple after dissolution; allowed for the subscriber, one couple at a time.
- **RevenueCatAppUserId** — the purchasing member's Supabase Auth UID; the Edge Function webhook maps that member to their active couple.
- **History** — past tasks, streak, and related records; retained on lapse but visible only while entitled. The `EndedCoupleArchive` is exempt and remains readable by both former members regardless of plan.

## Lifecycle

- **DeletionRequest** — a member's cancelable request to delete their account; starts a 7-day grace period and locks couple membership.
- **PendingDeletion** — account/couple state during the grace period: requester signed out, pending tasks `invalidated` (reason `deletion`), queued tasks deleted, generation/pushes stopped.
- **DeletionGrace** — 7-day window in which the requester can cancel and restore the account and couple.
- **CoupleEndedPush** — neutral push to the remaining partner when the couple is actually dissolved at the end of grace; no reason, no task text.

## Community

- **Submission** — a member-authored text idea submitted for review and possible inclusion in the global library. Private to the submitter and moderators; free and paid members in an active couple may submit. Accepted ideas are shown to other couples without the submitter's name; the internal submitter link is retained while the submission exists. On account deletion the link is removed and the accepted idea remains in the library without attribution.
- **SubmissionStatus** — `submitted | inReview | accepted | rejected | withdrawn`.
- **ModerationDecision** — human accept/reject decision. Accepted ideas are edited/retagged into an anonymous `LibraryTask`; rejected ideas are neutral and award nothing.
- **SubmissionBonus** — 25-point (configurable) award credited once on acceptance to the submitter's currently active couple. Its ledger entry is visible only to the submitter; the shared balance still increases.
- **ReportIdea** — neutral report action on accepted user-submitted tasks, distinct from veto; queues review without points/streak effect.
