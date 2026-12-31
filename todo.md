# Readrr — TODO & working state

**Read this first.** Operational task list for Readrr: what's done, what's next, and *why*,
so we can pause cleanly and resume without re-deriving context. Keep it current.

- **Deep feature audit:** [`docs/PROGRESS.md`](docs/PROGRESS.md) (the "what's built" reference).
- **This file:** the prioritized "what to do next" list.
- **Last updated:** 2026-12-31

---

## Snapshot
Feature build-out ~90% (auth, feed, swaps, chat, meetup, moderation, shelf all real). The
remaining gap to "test with users" is packaging + a few correctness/legal items. DB is now
CLI-linked and fully migrated; push is provisioned; the app has an app-wide serif restyle.

---

## ✅ Done (cross-checked 2026-09-22)
- [x] **Core features** built end-to-end (see `docs/PROGRESS.md`).
- [x] **EAS build config** — `eas.json` (dev/preview/production); `app.json` bundle id
      `app.readrr`, camera/location/photo permission strings, `expo-font` plugin.
- [x] **`eas init`** done → `projectId` in `app.json`; **push notifications now provisioned**.
- [x] **Deps aligned** to Expo SDK 54; removed unused `expo-barcode-scanner`.
- [x] **Serif type system** (`src/theme/fonts.ts`, Fraunces) loaded via `App.tsx`, rolled
      across **every** screen + modal, incl. login (SignIn/SignUp) and the Welcome tagline.
      Brand blue/white kept.
- [x] **Supabase CLI linked**; **all 17 migrations applied + history synced** (confirmed via
      `supabase migration list` — local == remote for 001–017). Claude can now run
      `supabase db push` directly.
- [x] **DB verifier** — `supabase/verify_migrations.sql` (belt-and-suspenders object check).
- [x] **Committed** to branch `feat/serif-restyle-launch-prep`.

---

## Priority-ordered remaining work (highest → lowest)

### P0 — gates putting it in a tester's hands (iOS-first launch)
- [x] **Apple Developer account** — have it (paid). Google Play deferred (iOS first).
- [x] **Public TestFlight link live (2026-11-30):** https://testflight.apple.com/join/UjTx8grp — anyone
      with it can install the beta; readrr.app links to it. Check the public-link tester limit in
      App Store Connect is high enough.
- [~] **iOS EAS build** — pipeline works (produced an `.ipa`). It crashed on device because the
      cloud build had no env vars (`.env.local` isn't uploaded); fixed by putting
      `EXPO_PUBLIC_SUPABASE_URL` + `EXPO_PUBLIC_SUPABASE_ANON_KEY` in `eas.json` `env` (all
      profiles). **Rebuild → `eas submit` → TestFlight.** Google Books key left out of git — set it
      as an EAS env var if you want the Google cover fallback in prod (Open Library is primary).
- [x] **Terms + Privacy live** at readrr.app/terms + /privacy (operator + governing law filled in, #7;
      footers read "© 2026 Readrr"; Privacy has a "Sign-ups on readrr.app" section, reworded
      2026-11-30 for the TestFlight flow and noting Apple runs TestFlight under its own policy).
  - [ ] **Legal review** still outstanding — especially the sign-ups section.
- [ ] **Test push + barcode scan on a REAL device** — once the env-fixed build is installed.

### Swaps that don't work out (2026-12-30, from tester feedback)
Built on `feat/end-swap`. Apple approved the app (2026-12-31). **026-030 are live**; the app
change is on the `preview` channel and passed on the Android emulator. Not on `production` yet.
- [x] **End without swapping** (026): either person, private reason, no swap counted, listing stays. After 7
      quiet days the chat and inbox ask "Still swapping?"; nothing ends by itself.
- [x] **Offer a book in a trade request** (027): one of your listings or a search; "Not sure yet" allowed.
      Lend and Gift don't ask. `offered_post_id` must never get a foreign key (see the note in 027).
- [x] **"Open to" on trade listings** (027): up to three genres or anything, plus a short note.
- [x] **Swap permissions** (028): no self-accepting, no fake completions or ratings, no editing messages, and
      no setting your own swap count or star rating.
- [ ] **Next:** merge the PR, then `eas update --branch production --environment production`.
- [ ] Not yet seen on a device: the "Still swapping?" prompt (7 quiet days).
- [x] After a trade, the requester is asked if the offered book was swapped too, and can take it off.
- [x] **Privacy (029, live 2026-12-31):** any signed-in user could read everyone's email, location and push
      token, and the exact place each book was listed from. 029 moved them to the `private` schema. Released app
      versions keep working: `users.location`, `users.fcm_token` and `posts.location` stay as always-NULL inboxes
      that triggers empty, so never drop them. Distances are now measured to a ~1 km grid square.
- [x] **Pushes are sent by the database (029, live, tested on the emulator):** adding a `notifications` row sends the push through `pg_net`.
- [x] Signing out only signs out this phone and stops its pushes. "Poor" condition is accepted (030).
- [ ] **Notifications can be faked:** a signed-in user can still insert a notification with any text for anyone
      who hasn't blocked them. Fix: have the database write them from likes, comments, swaps and messages.
- [ ] **Nobody is alerted to new reports.** Check the `reports` table, or add an email alert.
- [ ] **By about February 2027:** move to the iOS 27 SDK (Xcode 27). Apple refuses older uploads from April 2027.

### App Store submission (2026-12-28)
- [x] iPhone only (`supportsTablet: false`), so no iPad screenshots. Needs the new build attached.
- [x] Screenshots for the medium Dynamic Island iPhone: `marketing/app-store-screenshots/` (local only).
      To redo them: `simulator` EAS profile + `seed-review-accounts.mjs --screenshots`, then run it plain.
- [x] Reviewer notes: `docs/apple-review-notes.txt` (local only).
- [x] **Word filter** (migration 025, live): slurs, explicit terms and threats rejected in everything users
      write. Edit `moderation.blocked_terms` to change it; no app update needed. Terms now say no tolerance.
- [x] iPhone simulator: keyboard on comments, swap request and Edit Profile; sign-up photo uploads properly,
      and deleting an account removes its photos.
- [x] Leftover `seed_*` accounts deleted from the live app.
- [ ] **New production build** (the newest, build 4, is from 2026-09-22 and lacks every later fix on first
      launch): `eas build --platform ios --profile production`, then `eas submit --platform ios`.
- [ ] Then send the same fixes to current testers: `eas update --branch production --environment production`.

### Android / Google Play (2026-12-27)
Play Console approved. Code side is ready on `feat/android-setup`; tested on an Android 16
emulator 2026-12-27, not yet on a real phone.
- [x] Config: `app.config.js` adds Firebase config when present (never in git), white notification icon,
      no microphone permission, `eas submit` → internal track as a draft.
- [x] Fixes: menus with 4 options kept no Cancel on Android (`utils/showMenu`), notification channel is
      created before the permission prompt (Android 13+), keyboard in Chat + post comments, deleting an
      account now removes uploaded photos too.
- [x] **Firebase for push (2026-12-28):** project `readrr-152eb`, Android app `app.readrr`. Expo has
      `google-services.json` as the secret file variable `GOOGLE_SERVICES_JSON` (preview + production); the
      FCM V1 key was uploaded on expo.dev.
- [ ] **Push test on a real Android phone** (godfrey), using the preview build from 2026-12-28 or later.
- [x] **Emulator test (Android 16):** first preview build works. Feed, Swaps + distances, listing with camera,
      requests, chat, meetup, comments, shelf, menus, dark mode, back button all pass. Fixed on the way:
      swap-request pop-up hidden by the keyboard (`components/KeyboardAvoider` replaces every
      KeyboardAvoidingView), declining "Location Accuracy" blocked listing (`utils/location`), Bio hidden by
      the keyboard, menu order/titles. Emulator: `Readrr_API_36`, run with `~/Library/Android/emulator-37`.
- [ ] **Real phone:** barcode scan, push (needs Firebase), sign-up with a profile photo.
- [ ] Back up the Android signing key: `eas credentials --platform android` → download keystore. Never commit it.
- [ ] **Sign-up avatars were uploading empty (iPhone too).** Fixed in code; ship it to iPhone with
      `eas update --branch production --environment production`. @princesspesto and @literarysolitude need to
      re-add their photo.
- [ ] **Store build:** `eas build --platform android --profile production`; upload the first `.aab` by hand in
      Play Console (Google's API can't do the first one), after that `eas submit --platform android`.
- [ ] **Closed test:** personal Play accounts need 12+ testers opted in for 14 days in a row before production.
- [x] Listing text and form answers: `docs/google-play.md`; icon + feature graphic: `marketing/google-play/` (local).
- [x] Phone screenshots: `marketing/google-play/1-4` (local, demo accounts only).
- [ ] Fill in the Play forms: Data safety, content rating, target audience, account deletion URL
      `https://readrr.app/delete-account` (page is in `web/`, live once merged to `main`).

**Store review accounts** — `node scripts/seed-review-accounts.mjs` creates/resets them (asks for the
password; keep it in a password manager, never here). Reviewers use `review@readrr.app`. Re-run it before
each submission. Notes to paste into App Store Connect and Play Console → App access:
> Sign in with the email and password provided (no code or email confirmation). Inbox → Received has a swap
> request to accept; Inbox → Sent has an accepted swap with chat and a suggested meetup. Swaps shows listings
> within 25 miles; if you see none, decline location to see all listings. Block/report: ••• on any post or
> profile. Delete account: bottom of Profile. The camera is used to scan book barcodes and photograph
> listings; "Search by title" works without a book.

### P1 — correctness / safety before real users
- [x] **Swap completion races + repeat cancel/decline** (#3, godfrey) — migration **021** applied to the
      live DB 2026-11-26: `confirm_swap_complete()` RPC completes a swap atomically; active-request
      uniqueness is now a partial index (pending/accepted only).
- [x] **Move push sending to the server: done in 029 (above).** Was: Pushes are sent from the *actor's* phone, so a comment only
      notifies if the commenter runs a recent app version, and every signed-in user can read others'
      `fcm_token` to do it. Send from the DB/Edge Function instead (empty `supabase/functions/
      notification-delivery/` folder is the placeholder), then lock `fcm_token` down.
- [x] **Supabase linter: RLS disabled on `public.spatial_ref_sys`** — FIXED by migration 023: PostGIS
      reinstalled in the `extensions` schema (not exposed by the API; REST now 404s the table).
      All 15 locations restored and verified point-for-point; GiST indexes recreated; geo RPCs'
      search_path now `public, extensions`. 022 (RLS attempt) was a no-op, table owned by supabase_admin.
- [x] Backup table `backup.locations_20261126` + `backup` schema dropped after Swaps verified on device (2026-11-26).
- [x] **Safe swap-post delete + duplicate-post prevention.** DONE — deleting a swap listing that
      has requests/chat now warns and offers "Hide instead" (`getPostSwapImpact` + ProfileScreen
      delete flow); duplicate active listings are blocked by a partial unique index (migration 019,
      applied to live DB) with a friendly "Already listed" message in SwapPostScreen.
- [x] **Follows: removed for now (launch lean).** Deleted the unused `followsService` (dead client
      code, zero UI). The DB `follows` table + RPCs (migration 007) are left in place, so re-adding
      social later is just UI wiring — no migration to recreate. (Deferred: social stickiness.)
- [x] **Book-lookup AbortError leaks to the UI (device QA 2026-09-22).** FIXED — booksService logs the timeout/miss at a lower level (no dev LogBox popup); fallback + silent caller handling unchanged. Tapping a book whose Open
      Library lookup exceeds the 8s timeout throws `Open Library lookup failed: [AbortError: Aborted]`
      and surfaces an error. Aborted/timed-out lookups should fail quietly and fall back to the
      stored post data — never alert. (`booksService.fetchWithTimeout`; caller on the book-open path.)
- [x] **Random logout (device QA 2026-09-22).** FIXED — added the Supabase React Native AppState
      auto-refresh hook in `src/config/supabase.ts`. Without it RN throttles the background token
      refresh and the session silently expires, surfacing as a logout when the app is reopened.
      (If it recurs, next suspects: same account signed in on two devices/simulators, or a manual
      sign-out path.)

### Device QA — round 2 (2026-09-23, from TestFlight/device testing)
- [x] **Book lookup is now Google-only** — rewrote `booksService` (Open Library removed) and added
      `EXPO_PUBLIC_GOOGLE_BOOKS_API_KEY` to every `eas.json` profile. Root cause of "scan always says
      book not found": the production build had no Google key, so it fell back to Open Library only,
      which was failing. ⚠️ Restrict the key in Google Cloud (Books API + iOS bundle id).
- [x] **Scanner dead-end fixed** — a scan miss now offers "Search by title" instead of trapping you.
- [x] **Manual entry removed** from BookFinder (scan or search only).
- [x] **Save → "Saved"** — Save button reflects shelf state (`shelfService.isOnShelf`; PostDetail + BookDetail).
- [x] **Social post delete** — owner now sees a trash button on the post (PostDetail).
- [ ] **Rebuild + resubmit to TestFlight** so these reach the device (verify in the simulator first).
- [x] `app.json` android `permissions` deduped, microphone blocked (2026-12-27).

### Device QA — round 3 (2026-09-24) — all JS, shippable over OTA
**Batch A — bugs** ✅ shipped via OTA (migration 020 adds comments/messages/swaps to realtime)
- [x] **Comments don't appear until you leave + return.** PostDetail only adds a new comment via the
      realtime subscription, which isn't firing → append the created comment locally right away.
- [x] **Avatar doesn't show on Profile after upload** (shows in Edit, appears later). Upload overwrites
      the same file URL, so the image cache serves the stale one → cache-bust the URL on upload.
- [x] **New account briefly shows "swap already sent"** on a book the deleted account had requested,
      then flips to "Request swap". Don't render swap state until the eligibility check finishes;
      clear per-user caches on sign-out.
- [x] **Cold open flashes Sign in/Sign up before the feed.** Route only after Supabase reports the
      initial session (token refresh), not on the first `getSession()`.
- [x] **Profile tab shows 0 posts, then the real count** (+ "drops from the top" feel) → cache profile data.
- [x] **Book covers are low-res/blurry.** We use Google's `zoom=1` thumbnail → request the high-res
      image, and upgrade already-stored cover URLs at render time.

**Batch B — features** ✅ shipped via OTA
- [x] Tap a username/avatar in the Feed → that user's profile (own → Profile tab).
- [x] Other-user profile redesigned to match Profile (hero, stats incl. Books, Posts/Listed tabs,
      shared `BookGrid` cover grid, cached per user, blocked state).
- [x] Username editable in Edit Profile — format check, debounced availability check, and a
      friendly message if the unique constraint catches a race.
- [x] City autocomplete (`CityAutocomplete` + `placesService`, Photon/OSM, worldwide, no key).
      Saves "City, Country"; if the user has no location yet, the city's coordinates are stored as
      `users.location` so nearby swaps + wishlist alerts work before GPS is granted.
- [x] Notifications for **comments** and **someone saving your book to a shelf** (first save only);
      tapping opens the post (BookDetail for swaps). Shared helper `notifyPostOwner`.

**Batch C — performance / feel** ✅ shipped via OTA
- [x] App-wide stale-while-revalidate cache (`utils/memoryCache`): Feed/profile lists seed every
      post, so PostDetail/BookDetail render instantly; Inbox, Shelf (per shelf), Notifications,
      comments and book descriptions cached; other-user profile header renders from the tapped
      post's author. In-memory only (cleared on sign-out) — persist to disk later if cold opens need it.
- [x] Smooth Feed ↔ Swaps: engagement batched (3 requests per tab instead of ~60), last-known
      location instead of waiting for a fresh GPS fix, the other tab prefetched in the background,
      and each tab keeps its own scroll position.
- [x] Profiles "coming in from the top": `SafeAreaProvider` had no `initialMetrics`, so screens
      rendered with 0 insets for a frame then shifted down; plus the other-user profile swapped a
      full-screen spinner for the real layout. Both fixed (initialWindowMetrics + instant header).

### Device QA — round 4 (2026-09-24) — screens "slide in from the top"
- [x] **Every screen drew its first frame at the top, then snapped down.** Cause: the native
      `<SafeAreaView>` from safe-area-context applies insets after layout (React Navigation warns
      about this). Replaced app-wide with `components/SafeAreaView` (same API, uses
      `useSafeAreaInsets`, correct on frame 1) + `initialWindowMetrics` on the provider.
- [x] **Cold open: spinner, then feed.** Profile + first page of Feed/Swaps are now persisted to
      disk (`getPersisted`/`setPersisted`, wiped on sign-out) and painted instantly, then refreshed.
      Token refreshes no longer re-trigger the loading gate (effect keyed on user id).
- [x] **Swipe between Feed and Swaps** — horizontal paging `ScrollView` (JS-only, OTA-safe), underline
      tracks the finger, each page keeps its own list + scroll position.
- [ ] Verify on device; if any screen still jumps, note which one.

### Website — readrr.app (2026-11-26, updated 2026-11-30)
Static site in `web/`, deployed by the **Cloudflare Worker `readrrapp`** on every push to `main`
(~2 min). Build settings live in the Cloudflare dashboard; the repo has no wrangler config.
- [x] **Landing page redesign** (PR #8, live): hero copy covers feed + swaps; tap-to-swap shelf toy;
      "A feed made of books" section with an interactive feed phone (post / like / save); sticky phone
      walkthrough of the six swap steps (inline on mobile); "Also in the app" cards; reduced-motion safe.
- [x] **Beta sign-ups saved to Supabase.** Migration **024** `beta_signups` (RLS on, no policies, no
      anon/authenticated grants) + Edge Function **`join-beta`** (`--no-verify-jwt`, service role,
      honeypot, repeat emails ignored). Page holds no Supabase key; falls back to a prefilled email
      if the call fails or takes >15s. Verified end to end on the live site; test rows deleted.
  - See sign-ups: Table Editor → `beta_signups`, or
    `supabase db query --linked "select email, city, phone, postage, created_at from beta_signups order by created_at desc"`
  - Since 2026-11-30 the form is "On Android, or want updates?" (plain email, Android preselected), so
    rows are mostly Android / updates sign-ups, not invite requests. `invited_at` is optional now.
  - `join-beta` only accepts origins `readrr.app`, `www.readrr.app`, `localhost:8765` (`ALLOWED_ORIGINS`
    in `supabase/functions/join-beta/index.ts`); redeploy with
    `supabase functions deploy join-beta --no-verify-jwt --use-api` after changing it.
- [x] **Public TestFlight on the page (2026-11-30).** Hero "Get the iPhone beta" and "Join on
      TestFlight" open the public link on iOS; on other devices the hero scrolls to the join section,
      which shows a QR code (static inline SVG from `segno`, verified to decode to the link with macOS
      CoreImage). Join steps describe install TestFlight → Accept → Install → report bugs.
      If the link changes: update both `tf-link` hrefs and regenerate the QR SVG.
- [x] **Phone-width spacing fixed (2026-11-30, checked in the iOS simulator's Safari).**
      `.wrap { padding: 0 16px }` on phones was zeroing every section's vertical padding (now
      `padding-inline`); the phone mockup's `.note` class was styling the join notes (renamed
      `.s-note`); list numbers inside the margin; shelf spines fill the width; compact cards;
      phone-sized feed mockup; Google Fonts no longer block first paint.
- [-] ⏭ **Not a priority, ignored (2026-11-30):** Cloudflare PR preview builds fail ("missing a preview block"; the non-production deploy
      command has no wrangler config). Production deploys from `main` are fine. Fix: add a
      `wrangler.jsonc` for `readrrapp` serving `web/` (needs the dashboard's Build / Deploy /
      Non-production deploy commands first), or turn off non-production builds.
- Local preview: `python3 -m http.server 8765 --directory web`, then open http://localhost:8765
  (the iOS simulator's Safari can open the same URL for phone checks).

### P2 — retention (first real feature investment)
- [x] **Wishlist match alerts ⭐ — BUILT (code + migration 018 applied).** When a swap post is
      created, readers who have that book on their want-to-read shelf within 25 mi get a push +
      in-app alert that deep-links to the book (`BookDetail`). Server matching in RPC
      `get_wishlist_match_recipients` (migration 018); fan-out in `src/services/wishlistService.ts`;
      wired into `postsService.createPost`. `users.location` is now persisted from the Feed Swaps
      tab (`updateUserLocation`) so recipients are locatable.
  - [ ] **Still needs real-device testing:** two accounts on real devices (push needs a device),
        both with GPS within 25 mi; account A wishlists a book (Shelf → Want to Read), account B
        posts that book as a swap → A should get the push + in-app alert. Recipients only match
        once they've opened the Feed Swaps tab at least once (to store their location).

### P3 — polish (nice, not blocking)
- [x] **Dark mode ⭐ — BUILT.** NativeWind `darkMode: 'class'` + `colorScheme` (persisted via
      `src/theme/colorSchemePreference.ts`, AsyncStorage key `theme_preference`); System/Light/Dark
      picker in Profile's footer. `src/theme/colors.ts` (`useThemeColors`) gives inline-style call
      sites (most of the app sets color via `style`, not className) a reactive gray-scale palette
      mirroring Tailwind's. React Navigation theme + tab bar colors wired in `RootNavigator`.
      Applied across every screen/component; verified with a clean `tsc --noEmit`.
  - [ ] **Needs real-device/simulator visual QA** — not run in this environment (no simulator).
        Check status bar bar icon color in dark mode (`StatusBar style="auto"` should adapt, but
        confirm), and the meetup-card / banner color states in `ChatScreen`/`FeedScreen` for contrast.
- [ ] **Skeleton loaders + micro-interactions** (like / "swap confirmed" moments; needs an anim lib).
- [ ] **Accessibility labels** (currently zero).
- [ ] **Chat send-failure copy** for blocked users (generic alert today).
- [ ] **Optional:** drop `RECORD_AUDIO` from `app.json` android permissions + set
      `recordAudioAndroid: false` on expo-camera (barcode doesn't need the mic; Play asks about it).

#### UI/UX polish — device QA (2026-09-22)
- [x] **Tab switch flashes an empty state.** DONE — per-tab cache (`cacheRef`) shows each tab
      instantly (spinner only on the first load); a background refresh reveals newer top content via
      a tappable "New posts · pull to refresh" pill (`handleShowNew`) instead of yanking the list.
      (`FeedScreen`.)
- [x] **Profile page redesign.** DONE — removed the skeuomorphic wooden shelves + cramped 3-col
      grid for a clean centered hero (avatar, @username, city, bio), a single 3-stat row
      (Swaps / Rating / Books), serif content tabs, a Feed-style 2-column hero-cover grid, and a
      quiet footer (neutral Sign Out; Terms / Privacy / Delete as small links). (`ProfileScreen`.)
- [x] **Social book detail layout.** DONE — replaced the 40/60 horizontal split with a vertical
      layout: a cover-next-to-title header, then full-width description / engagement / comments.
      (`PostDetailScreen`.)
- [x] **Swap book detail cover.** DONE — cover-only swap posts now show a centered 2:3 cover with a
      soft shadow on a light backdrop instead of a full-bleed stretch. (`BookDetailScreen`.)
- [x] **Uniform screen headers.** DONE — added serif "Search" and "Profile" titles matching
      Inbox/Notifications. (`SearchScreen`, `ProfileScreen`.) The Profile redesign (#2) will refine it.

---

## 🔒 Secrets — how keys are handled (do not regress)
All API keys live in **`.env.local`** (local dev, gitignored) and **EAS environment variables**
(builds) — **never in the repo**. `eas.json` has no keys, and `.githooks/pre-commit` blocks any
commit whose staged changes look like a key (enabled via `git config core.hooksPath .githooks`;
re-run that once on a fresh clone).
- ✅ Leaked keys scrubbed from **all git history** (`git filter-repo`) and force-pushed to origin.
- ✅ `EXPO_PUBLIC_SUPABASE_URL` + `EXPO_PUBLIC_SUPABASE_ANON_KEY` set as EAS env vars (all environments).
- [ ] **Rotate the Google Books key** (it was exposed on GitHub). In Google Cloud: regenerate it,
      restrict it (Books API only + daily quota), delete the old one. Then register the new key:
      `eas env:create --name EXPO_PUBLIC_GOOGLE_BOOKS_API_KEY --value <NEW_KEY> --environment production --environment preview --environment development --visibility sensitive --force`
      and update your local `.env.local`. Book lookup (Google-only) needs this in the build.

## Database — Supabase CLI (linked ✅)
Linked and migrated through **030** (021 swap completion · 022 spatial_ref_sys attempt, no-op ·
023 PostGIS → `extensions` · 024 beta_signups). Run one-off SQL with `supabase db query --linked "<sql>"`.
CLI here is v2.109; v3.x is available. **Ongoing workflow:** Claude writes `supabase/migrations/0NN_*.sql`, then
`supabase db push` applies it to the live DB — no more hand-applying. Re-run
[`supabase/verify_migrations.sql`](supabase/verify_migrations.sql) anytime to confirm object state.

> **Migration drift caught + resolved (2026-09-22):** `repair --status applied 001..017` had
> marked 017 (shelf) applied *without running it*, so `shelf_items` never existed (PGRST205 on
> My Shelf). Fixed by reverting 013–018 in history and re-pushing; all 001–018 are now genuinely
> applied. Lesson: never `repair --status applied` a migration you didn't actually run.
- [ ] **uuid portability (P3):** migrations 001/011/012/016 use `uuid_generate_v4()` (uuid-ossp),
      which only resolves when hand-run in the SQL editor — a fresh `supabase db push` (new env / CI)
      would fail on them. 017 was switched to `gen_random_uuid()`; standardize the rest before any
      fresh-DB setup. Not urgent (current DB is fine).

## How to run
```bash
# Simulator (localhost avoids the LAN-IP timeout):
REACT_NATIVE_PACKAGER_HOSTNAME=localhost npx expo start --ios
```
App opens to login (Feed is auth-gated). Push + barcode need a real device.

## Conventions
- **Type:** serif (Fraunces) for titles/headers/book names via `import { fonts } from '<path>/theme/fonts'`;
  body + button labels stay system sans.
- **Palette:** brand blue `#38B6FF` + white. No warm/paper tones (decided against).
- **Migrations:** numbered `0NN_name.sql`, applied via `supabase db push`.
- **Commits:** no AI co-author / "Generated with" lines; `.githooks/commit-msg` strips them (#6).
- **PRs:** squash-merged into `main`. `gh` isn't installed here; PRs go through the GitHub web UI.

## Task chips (one click to spin off)
Wishlist match alerts · Terms + Privacy pages · Delete-cascade + dup-post fixes · Wire/remove Follows
