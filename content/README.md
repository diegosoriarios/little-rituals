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
  "actTags": ["notes", "words"]
}
```

- `text` — 1–500 characters, second-person action prompt, no names, locations,
  contact details, URLs, or personal data.
- `intensity` — escalation tier: `funny` → `cute` → `sexy` → `verySexy`.
- `primaryActTag` — the main theme; must be one of the act tags below and must
  also appear in `actTags`.
- `actTags` — non-empty list of unique act tags. `public` and `photos` are the
  immutable safety floor and are never allowed.

## Act tags

`humor`, `words`, `play`, `notes`, `quality_time`, `touch`, `dance`,
`romance`, `kissing`, `intimacy`

## Guidelines

- Write actions a partner can do and the other can confirm, not open-ended
  questions.
- Keep higher tiers consent-forward: allow pausing, checking in, and opting
  out; no pressure or coercion.
- Avoid explicit descriptions so the library stays store-safe; rely on tone and
  suggestion for `sexy` / `verySexy`.
- One idea per entry; no duplicate text (case/whitespace-insensitive).
- Avoid similar core actions, not just identical wording. `npm run library:check`
  runs a lexical similarity scan and action-signature checks; fix any reported
  pair or rewrite one idea into a distinct action.

When an idea is replaced or removed, add its old text to
`content/library-retired.json`. The retired text must not remain in
`library-ideas.json`; `npm run library:build` generates a migration that
deactivates matching `public.library_tasks` rows before inserting the current
ideas.

## Coverage targets

The check script warns below these soft targets:

- 10+ ideas per intensity tier (~40 total)
- 4+ distinct primary tags per tier
- every act tag used somewhere in the library

## Commands

```bash
npm run library:check   # validate, similarity check, and print coverage report
npm run library:build   # validate, then write supabase/migrations/<timestamp>_library_seed_ideas.sql
```

`library:build` emits idempotent inserts keyed on normalised text, so existing
rows from earlier migrations are skipped. Apply the migration with
`npx supabase db push --remote` or by pasting it into the Supabase SQL editor.
