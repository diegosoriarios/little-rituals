# Little Rituals

An Expo/React Native app for couples: consent-aware weekly rituals, streaks, shared points, rewards, ratings, rerolls, and you-pick tasks backed by Supabase.

## Development

Prerequisites: Node.js 22, npm, and an Expo-compatible Android/iOS setup.

```bash
npm install
cp .env.example .env
npm run start
```

Set the Supabase project URL and public anon key in `.env`.

```env
EXPO_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
```

Backend migrations live in `supabase/migrations/`. Domain documentation and ADRs live in `docs/`.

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
