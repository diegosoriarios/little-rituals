# Library generation playbook

How new dares are produced and imported without repeating saturated actions.

## Requesting a batch

Ask for a tier, count, and optional focus, for example:

- "generate 20 diverse sexy + public-safe prompts"
- "generate 12 explicit verySexy prompts: 4 nudity, 4 flashing, 4 recording_photos"

The agent writes a candidate batch to `content/candidates/<batch>.json` using
the rules below. Drafts are not live until imported.

## Diversity matrix

Cover several cells instead of repeating the same action:

- **archetype:** `async-message`, `solo-prep`, `together-home`, `out-and-about`, `conversation`, `game`, `tease`, `sensory`, `roleplay`, `memory`, `fantasy`, `praise`, `touch`, `surprise`, `challenge`, `care`
- **setting:** `private`, `semi-private`, `public-safe`
- **intensity:** `funny` → `cute` → `sexy` → `verySexy`
- **dynamic:** playful, tender, bold, vulnerable, teasing, praise, mysterious, light power-exchange
- **channel:** words, writing, voice, music, touch, temperature/texture, taste, scent
- **spice ladder (`verySexy`):** anticipation → verbal desire → undress/tease → sensory → roleplay → toys/intimacy

Keep any single archetype at or below ~25% of a tier.

## Hard rules

- 1–500 characters, second-person action prompt, partner can confirm it.
- Consent-forward at every tier: pausing, checking in, and opting out are allowed; no coercion, pressure, or retaliation.
- No names, locations, contact details, URLs, or personal data.
- `public` and `photos` are immutable safety-floor act tags and never appear in `actTags`.
- `explicit: true` only in `verySexy` + `setting: "private"`; any `flags` require explicit.
- Allowed `flags`: `nudity`, `flashing`, `recording_photos`.
  - `nudity` / `flashing`: private-only, consenting partner, no bystanders, no public exposure. "Flashing" means flashing your partner in private — never strangers or public indecency.
  - `recording_photos`: private, explicit consent from both, partner-only, no hidden recording, no sharing/uploading, delete if either asks.
- `semi-private`: quiet/secluded, no bystanders, fully clothed, no explicit acts; max `sexy`.
- `public-safe`: legal, low-key, fully clothed, no explicit terms; max `sexy`. Avoid the banned public/semi term screen in `scripts/library-rules.mjs`.
- No duplicate or near-duplicate core action (similarity + action signatures check).

## Review and import

1. Review `content/candidates/<batch>.json`; delete rejected entries.
2. Dry run: `npm run library:import -- content/candidates/<batch>.json --dry-run`
3. Import: `npm run library:import -- content/candidates/<batch>.json`
4. Check + build: `npm run library:check && npm run library:build`
5. Push: `npx supabase db push --remote`

Replacing/removing an existing prompt: remove it from `content/library-ideas.json`
and add its text to `content/library-retired.json` so the generated migration
deactivates it in the database.

## Feature flags

Explicit prompts are hidden from generation and admin assignment until enabled
in the admin **Flags** section (or via `admin_set_feature_flag`):

- `content_explicit` — master switch for any explicit content
- `content_nudity`
- `content_flashing`
- `content_recording_photos`

All default to off. Disabling a flag invalidates pending tasks that rely on it.
