# Little Rituals

An Expo/React Native app for couples: consent-aware weekly rituals, streaks, shared points, rewards, ratings, rerolls, and you-pick tasks backed by Supabase.

## Development

Prerequisites: Node.js 22, npm, and an Expo-compatible Android/iOS setup.

```bash
npm install
cp .env.example .env
npm run start
```

Set the Supabase project URL, public anon key, and public web origin in `.env`.

```env
EXPO_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
EXPO_PUBLIC_WEB_URL=https://little-rituals.diegosrios.com
```

`EXPO_PUBLIC_WEB_URL` is the public HTTPS origin used for invite links and QR codes. Both deploy workflows set it to `https://little-rituals.diegosrios.com`.

Backend migrations live in `supabase/migrations/`. Apply them to the hosted project with `npx supabase db push --remote` (always pass `--remote` for hosted Supabase commands) or by pasting them into the Supabase SQL editor. Domain documentation and ADRs live in `docs/`.
Curated prompt content lives in `content/library-ideas.json` (see `content/README.md`).

## Web / PWA (iPhone without an Apple account)

```bash
npm run build:web
```

This exports the Expo web app to `dist/`, injects PWA/iOS home-screen metadata, and verifies the manifest, icons, service worker, `_redirects`, and Android App Links file.

Deploy `dist/` to Cloudflare Pages:

- Project name: `little-rituals` (production branch `main`)
- Framework preset: none
- Build command: `npm run build:web`
- Output directory: `dist`
- Node.js 22
- Environment variables: `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, `EXPO_PUBLIC_WEB_URL` (public anon/publishable key only; never the service-role key)
- Custom domain: `https://little-rituals.diegosrios.com` (HostGator DNS CNAME `little-rituals` → `little-rituals.pages.dev`)

Create the Pages project once, then add these GitHub Actions secrets:

```bash
npx wrangler pages project create little-rituals --production-branch main
gh secret set CLOUDFLARE_API_TOKEN
gh secret set CLOUDFLARE_ACCOUNT_ID
```

The existing `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` repository secrets are reused. `.github/workflows/web-deploy.yml` builds and deploys on every push to `main` and can also be run manually with `workflow_dispatch`. For a manual/debug deploy from a local build:

```bash
npx wrangler pages deploy dist --project-name little-rituals --branch main
```

In Supabase **Authentication → URL Configuration**, set `https://little-rituals.diegosrios.com` as the Site URL and add it to the redirect URLs.

On iPhone, open the HTTPS URL in Safari, tap Share, then **Add to Home Screen**. The app launches standalone from the home screen. Service workers require HTTPS; offline support covers the app shell only, not Supabase data. Push notifications are not available in the PWA yet.

## Invite links, QR codes, and Android App Links

Pairing invites always encode the canonical HTTPS URL:

```text
https://little-rituals.diegosrios.com/onboarding/pair?code=ABCDEF12
```

If the Android app is installed, Android App Links opens that URL directly in the app and preserves the invite code through onboarding and sign-in. Without the app, the web PWA opens the same route. The app only treats a `code` query parameter as an invite when the URL path is `/onboarding/pair`; auth callback URLs are ignored.

- `app.json` declares the verified App Links intent filter for host `little-rituals.diegosrios.com` and path prefix `/onboarding/pair`.
- `public/.well-known/assetlinks.json` is served at `https://little-rituals.diegosrios.com/.well-known/assetlinks.json` with package `com.littlerituals.app` and the release signing certificate SHA-256 fingerprint.
- Keep the fingerprint in sync with the release keystore. If Google Play App Signing is added later, add the Play App Signing certificate fingerprint as an additional entry.
- If the invite domain changes, update `EXPO_PUBLIC_WEB_URL`, `app.json`, the asset links host, and both deploy workflows together.

To inspect the release certificate fingerprint:

```bash
apksigner verify --print-certs little-rituals-vX.Y.Z.apk
```

Verify App Links after installing a matching signed release APK:

```bash
adb shell pm get-app-links com.littlerituals.app
adb shell am start -a android.intent.action.VIEW \
  -d "https://little-rituals.diegosrios.com/onboarding/pair?code=ABCDEF12"
```

## Admin screen

The admin area is visible only to accounts listed in `public.admin_users`. Bootstrap your own account once in the SQL editor after signing up in the app:

```sql
insert into public.admin_users (user_id)
select id from auth.users where email = 'you@example.com'
on conflict (user_id) do nothing;
```

You can also use your user ID from **Authentication → Users**:

```sql
insert into public.admin_users (user_id)
values ('<your-auth-user-id>')
on conflict (user_id) do nothing;
```

Reload the app after changing admin access so `am_i_admin()` refreshes; Settings then shows **Open admin →**. To revoke access:

```sql
delete from public.admin_users
where user_id = '<your-auth-user-id>';
```

The `/admin` screen (linked from the Together tab for admins) lists couples, assigns library ideas to either partner (overrides consent limits), adjusts points/streak with an audit trail, shows client error logs, and controls content feature flags.

### Feature flags

Explicit prompt categories are off by default and gated server-side:

- `content_explicit` — master switch for any explicit content
- `content_nudity`
- `content_flashing`
- `content_recording_photos`

Toggle them from the admin **Flags** section. A prompt is only generated or
assignable when the master switch and every flag it carries are enabled; turning
a flag off invalidates pending tasks that rely on it. Flagged prompts are
private-only, consent-forward, and never include bystanders or illegal public
exposure.

## Live smoke test

With `.env` filled in, run:

```bash
npm run smoke:live
```

`SUPABASE_SERVICE_ROLE_KEY` is optional; when present it enables admin/paid-plan checks, pre-confirmed test users, and automatic cleanup of test data. Only run against a disposable dev project.

## Android APK Releases

GitHub Actions builds a signed release APK in `.github/workflows/android-release.yml`.

### Trigger a release

By tag:

```bash
git tag v0.0.1
git push origin v0.0.1
```

Or run the **Android Release** workflow manually from GitHub Actions and enter a tag such as `v0.0.1` (the leading `v` is added automatically if omitted).

Tags use `vMAJOR.MINOR.PATCH`. The Android version name is `MAJOR.MINOR.PATCH`; the version code is `major * 1000000 + minor * 1000 + patch`. The release uploads:

- `little-rituals-<tag>.apk`
- `little-rituals-<tag>.apk.sha256`

### Required GitHub Actions secrets

- `EXPO_PUBLIC_SUPABASE_URL`
- `EXPO_PUBLIC_SUPABASE_ANON_KEY`
- `ANDROID_KEYSTORE_BASE64` — base64-encoded release keystore
- `ANDROID_KEY_ALIAS`
- `ANDROID_KEYSTORE_PASSWORD`

Keep the keystore file and password backed up outside the repository. Losing them prevents future APKs from updating an installed copy.

To encode a keystore for the secret:

```bash
base64 -w 0 /path/to/little-rituals-release.p12 > little-rituals-release.b64
gh secret set ANDROID_KEYSTORE_BASE64 < little-rituals-release.b64
rm little-rituals-release.b64
```
