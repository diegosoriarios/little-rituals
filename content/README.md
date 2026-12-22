# Curated library ideas

`library-ideas.json` is the authoring source of truth for the shared prompt
library. Runtime generation reads only from `public.library_tasks`, so after
editing the JSON you generate a SQL migration and push it.

## Entry format

```json
{
  "text": "Leave a warm note where your partner will find it today.",
  "intensity": "cute",
  "primaryActTag": "notes",
  "actTags": ["notes", "words"],
  "archetype": "async-message",
  "setting": "private",
  "explicit": false,
  "flags": []
}
```

- `text` — 1–500 characters, second-person action prompt, no names, locations,
  contact details, URLs, or personal data.
- `intensity` — escalation tier: `funny` → `cute` → `sexy` → `verySexy`.
- `primaryActTag` — the main theme; must be one of the act tags below and must
  also appear in `actTags`.
- `actTags` — non-empty list of unique act tags. `public` and `photos` are the
  immutable safety floor and are never allowed.
- `archetype` — interaction family used for diversity coverage (see
  `GENERATION.md`).
- `setting` — `private`, `semi-private`, or `public-safe`. Public/semi prompts
  are never `verySexy` and never explicit.
- `explicit` — `true` only allowed in `verySexy` + `private`.
- `flags` — subset of `nudity`, `flashing`, `recording_photos`; requires
  `explicit: true`, `verySexy`, and `private`. These prompts are hidden until
  enabled in the admin Feature flags screen.

## Act tags

`humor`, `words`, `play`, `notes`, `quality_time`, `touch`, `dance`,
`romance`, `kissing`, `intimacy`

## Guidelines

- Write actions a partner can do and the other can confirm, not open-ended
  questions.
- Keep higher tiers consent-forward: allow pausing, checking in, and opting
  out; no pressure or coercion.
- Public-safe / semi-private content stays legal, low-key, fully clothed, with
  no bystanders or recording; explicit content stays private and flagged.
- One idea per entry; no duplicate or near-duplicate core action. `npm run
  library:check` runs similarity and action-signature checks.
- Full authoring and batch-generation rules live in `GENERATION.md`.

When an idea is replaced or removed, add its old text to
`content/library-retired.json`. The retired text must not remain in
`library-ideas.json`; `npm run library:build` generates a migration that
deactivates matching `public.library_tasks` rows before inserting/updating the
current ideas.

## Coverage targets

The check script warns below these soft targets:

- 20 ideas per intensity tier (80 total)
- 4+ distinct primary tags per tier
- no archetype above ~25% of a tier
- every act tag used somewhere in the library

## Commands

```bash
npm run library:audit   # coverage + similarity clusters
npm run library:check   # validate + similarity + coverage report
npm run library:import -- content/candidates/<batch>.json [--dry-run]
npm run library:build   # validate, then write supabase/migrations/<timestamp>_library_seed_ideas.sql
```

Apply migrations with `npx supabase db push --remote` or paste into the Supabase
SQL editor.
