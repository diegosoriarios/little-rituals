# ADR-012 — Generation, scheduling, and push

**Status:** Accepted

## Context

Opening the app must never depend on the model being up. Tasks must be pre-generated server-side, respect consent/plan, and arrive with a server-sent morning push. The spec left remix scope, prefetch depth, theme activation, timezone editing, push timing, and provider choice open.

## Decision

- **Sources** — reviewed `LibraryTask`s (seed + accepted submissions) are the base. The LLM remixes a reviewed task, preserving its intensity tier and primary act tag; no open-ended invention. Output passes schema, tag, no-list/floor, plan, and length checks or falls back to the library. Remixes are server-only and auto-validated, not human-reviewed, because they derive from reviewed seeds.
- **Availability** — remix is available to free and paid members, always within their allowed intensities/plan.
- **Provider** — a provider-agnostic server adapter (interface + config/Secret Manager) so Anthropic, OpenAI, or another provider can be swapped without changing callers. Prompts and outputs never appear in logs.
- **Selection** — one task per partner per period, independently drawn. Filter by `allowedIntensities`, effective no-list, veto cooldown, and active theme pack; down-weight low-rated primary tags for that member; avoid repeating the same seed for that member within ~30 days. The two partners' tasks must not share identical text or primary tag.
- **Prefetch** — daily cadence maintains a 3-day future horizon; weekly cadence generates the next weekly period 3 days before it starts. Opening the app reads stored tasks; the client never calls the model.
- **Scheduling** — hourly server sweep by couple timezone. At period start: generate tasks (library-first, remix optional), settle the previous period (expire/freeze/streak), schedule the push. Failure falls back to reviewed library, then a generic safe task; log IDs only.
- **Push** — one generic morning push per period at the couple's configurable push time (default 08:00 couple-local) to both partners. No task text on lock screen by default; no pushes for veto/pause/freeze; no nagging.
- **Theme packs** — at most one unlocked pack is active per period; either partner selects it. A pack never raises intensity or consent.
- **Consent/plan changes** — consent changes invalidate queued/pending per ADR-002. On plan lapse, current issued paid tasks are grandfathered; queued paid-tier tasks are invalidated and regenerated free; plan-granted theme packs lock.
- **Timezone** — one shared couple timezone, editable by either partner; changes take effect at the next unelapsed period and never re-key existing periods.

## Consequences

- A period can always be served from the reviewed library even with the LLM down.
- Free and paid couples get remixes, but remixes cannot exceed either member's cap or the plan.
- Push content is discreet by default.
