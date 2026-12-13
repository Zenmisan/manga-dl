# manga-dl: Hands-On QA Audit (Live Site, Real Account)

**Date:** 2026-12-13
**Tested:** https://manga-dl.me (production, commit `903c03b`), desktop Chrome at 1512×774, signed in as the owner account.
**Method:** I used every page by hand through Claude in Chrome: clicking, typing, keyboard shortcuts, right-clicks, real downloads, reading chapters, syncing and backups. Each finding was then traced to its cause in code. I also ran an automated per-source browse check, a dead-code scan (`knip`), and checked the backend endpoints.
**Companion report:** `docs/DEEP_AUDIT_AND_QA_REPORT_20261213.md` (Antigravity) covers the code-level audit: the hardcoded AniList secret, `VITE_GROQ_API_KEY`, main-thread `new Function`, the unregistered rate limiter, the WebSocket loop, and 404ing endpoints. I agree with it and don't repeat it here. This report adds what only showed up by **using** the app.

**Not covered:** the logged-out landing page and sign-up (signing out would have needed your Google login), phone layout (the window manager blocked resizing), Tauri and Android builds, and the AniList and MAL OAuth flows (they grant a third-party app access to your account).

---

## 1. What manga-dl is, from using it

A browser-first manga and web-novel reader. You search about 30 manga and 23 novel sources from one search box (the sources are JS scrapers running in your browser through a Render proxy), save titles to a cloud-synced library (Supabase), read in a capable reader (4 modes, filters, keyboard and gamepad), package chapters as CBZ in the browser, and have a social layer on top (public profiles, badges, comments, reader search). A FastAPI backend on Render provides proxying, descrambling, sync, backups and auth helpers.

**What works well when you use it:** search across many sources at once, browsing a source, the manga reader (fast, good controls), the novel reader (clean, fixed Escape handling, next chapter works), the in-browser CBZ download (an 18.5 MB chapter in under 15 s), cloud backup, reader search, the profile page, and the theme switch. Nothing threw a console error during normal navigation.

**The biggest structural problem** (section 3.1): the app keeps **two separate libraries**, and they never sync. Several "broken" features are really this one bug.

---

## 2. Severity-ranked findings

### P0: Security

| # | Finding | Evidence | Fix |
|---|---|---|---|
| S1 | **API-key auth is off in production.** `verify_api_key` returns `True` when `API_KEY` is unset. | Re-checked on **both** hosts (`manga-dl` and `manga-dl-3evr`): `GET /api/sources/builtins` (behind `api_deps`) returns **200 with no key, a wrong key, or `mgdl-creator`**. Locally, where `backend/.env` sets the key, the same request gets 403. So the running services don't see `API_KEY`. Possibly it's set on the old `manga-dl-api` service (the dead keep-alive host) or under another name. `backend/app/core/security.py:14` | **Don't just set `API_KEY` on Render**: the frontend sends `mgdl-creator` for every user (S3), so any other value makes every request fail, and `mgdl-creator` itself is public. Fix properly: per-user routes use the Supabase JWT only, the shared key becomes server-to-server only, and `_assert_admin` stops treating the shared key as admin. |
| S2 | **Anyone can change the global Komga/Suwayomi provider.** `POST /api/sources/configure/komga` and `/suwayomi` take no user and set one provider for **everyone**, and the server then fetches whatever URL was given (SSRF to internal addresses). Combined with S1, they're open to the internet. *I didn't call them, to avoid changing production.* | `backend/app/api/sources.py:132-147` | Admin-only, per-user config, block private-IP targets. |
| S3 | **A hardcoded "API key" ships to every visitor.** `main.tsx` seeds `localStorage['manga-api-key']='mgdl-creator'`, and Settings → General uses the same value as a fallback. A key in the public JS bundle protects nothing, and it's also why onboarding step 2 still pre-fills the key (Antigravity's onboarding fix couldn't stop it). | `frontend/src/main.tsx:10-12`, `pages/Settings/General.tsx:145` | Remove the seeding. Real auth must come from the Supabase JWT, not a shared key. |
| S0 | **Forged login tokens were accepted.** `get_current_user_email` decoded tokens *without checking the signature* (so a self-made token naming the admin email passed every admin check), and `get_current_user` fell back to an *unverified* user ID (so a forged token could act as any user). *Found during the auth track.* | `backend/app/core/supabase_auth.py` (before `7877130`) | Fixed in `7877130`: only signature-verified tokens count. |
| S5 | **Server library is shared and open.** `/library/*` file, image, upload, progress and pin routes have a no-op admin check, and files are addressed by title and filename, not user. Anyone can read anyone's uploads by name, or upload up to 300 MB. Pages load from `<img>` tags, so a login token can't be sent. | `backend/app/api/library.py` | Product decision: per-user storage + short-lived signed image URLs, or drop server uploads in favour of in-browser storage. Uploads, progress and pins already need sign-in once `API_KEY` is set. |
| S4 | Admin is a **hardcoded email** in backend checks (`_assert_admin`). | `backend/app/api/manga.py:34` (+5 more in the companion report) | Use a role claim or an `ADMIN_EMAILS` environment variable. |

### P1: Broken or misleading features (confirmed live)

| # | Finding | How it showed up | Cause |
|---|---|---|---|
| B1 | **Library status tabs (Reading, Completed, On Hold, Plan to Read, Dropped) are always empty.** | "Reading" showed 0 titles while Ranger Reject showed a CONTINUE badge. | `setMangaCategory` is exported but **never called**; no UI can assign a category (knip agrees). The More page's "Categories" link goes to Settings → Library, which only has migration. |
| B2 | **One tap on an empty tab makes the library look empty on every later visit to `/r`** in that browser tab. | Navigated to `/r` → still on "Reading", "Nothing here yet". | `useDashboardData.ts:86-88` restores the category from `sessionStorage` even without `?category=`. |
| B3 | **The empty-filter message is wrong:** "Nothing here yet. Search 50+ sources… to build your library" while you have 15 titles, and the header says "0 titles". | Same as B1. | The general empty state is reused for filtered results. |
| B4 | **Escape in the reader's comments panel exits the reader.** | Opened comments, pressed Esc → landed on the manga page. | The reader's window-level Escape → `onExit`. The settings-sheet version is fixed in Antigravity's **uncommitted** `ReaderSettingsSheet.tsx`; **comments isn't fixed anywhere**. Best fix: `useReaderKeybindings` ignores Escape while any panel is open, which covers every panel at once. |
| B5 | **Escape in the reader's settings sheet exits the reader** (live). | Reproduced on production. | Fixed by Antigravity's pending change; not deployed yet. |
| B6 | **The "Auto-Download" toggle doesn't auto-download.** "Download new chapters when on Wi-Fi" is wired to `syncWifiOnly`, the same flag as System → "WiFi Only: Only sync when on WiFi". | Read both toggles' code. | `Settings/General.tsx:358`. Relabel it or build the feature. |
| B7 | **Notifications, `/updates`, migration search, Run Sync and list-view "0 chapters"** all show nothing for a 15-title library. | See section 3.1. | Two separate library stores. |
| B8 | **Settings → Profile shows "0 Chapters Read · 0 Library Manga"**, while Stats says 261 chapters and the library has 15. | Waited for the page to finish loading. | The header stats card uses a different, empty source. |
| B9 | **The permanent-handle field is briefly editable.** For about 6 s after loading, the handle field is empty and labelled "CHOOSE ONCE — PERMANENT" before your saved `@zenmisan` loads and locks it. | Typed values were possible during load. | Show a skeleton or disable the field until the profile loads. |
| B10 | **The Migrate tab's instructions point to something that doesn't exist:** "Tap the source badge near the title" (the manga page has no such badge or migrate action). | Sources → Migrate. | Migration only exists in Settings → Library (and is broken by B7). |
| B11 | **Run Sync says "Done" in under 1 s.** It only *starts* a background task, which works on the wrong store (B7). Every non-admin also gets a 403 from the automatic 30-minute sync (as the companion report notes). | Network: `POST /api/manga/sync` 200 instantly. | `manga.py:124-130` |
| B12 | **The onboarding tour is lost permanently after one stray click.** Clicking anywhere outside the tour card calls `dismiss`, which deletes `first_launch_tour`. | I clicked off-card on step 2 and the tour vanished with its flag cleared. | `components/common/AppTour.tsx:394`. Make a backdrop click do nothing, or ask before closing. |
| B0 | **Every Continue badge in the library opens a broken reader** ("No extension loaded for provider: manga"). *Found during the fix batch.* | Continue on Absolute Sword Sense → `/read/absolute-sword-sense-ma/ch-1`, while the working URL is `-as`. Same on production. | `/users/history` returns `provider`, but `useDashboardData.ts` read `provider_id`, so the provider was undefined and the URL fell back to "manga". |
| B13 | **History has duplicate entries:** The Novel's Extra ch. 166–170 each appear twice on 11/6. | `/history`. | Local and cloud history are merged without removing duplicates. |

### P1: Sources (manga)

Each source's Browse → Popular page, opened in the live app one at a time:

| Status | Sources |
|---|---|
| ✅ Loads | Asura Scans, Omega Scans, MangaKatana, MangaPill, WeebCentral, Bato.to, Webtoons, MangaHere, TCB Scans, Comix.to, ManhuaHot, ManhwaTop, MangaFree, MangaSushi, OctopusManga, Tritinia Scans |
| ❌ "Failed to load from this source." | **MangaDex (API error 502)**, Flame Comics, LHTranslation, MangaDrama, MangaGG, MangaKakalot, ManhwaGet, ManhwaManhua, ManhwaReads, S2Manga, YaoiScan, ZinManga |
| ⚠️ Deprecated but still enabled | Azuki (the service shut down in 2024), ManhwaGet and ManhwaManhua are in the frontend's `DEPRECATED_EXTENSIONS` yet still served as built-ins, labelled "Offline" **and** counted in "29 of 29 enabled". |

- **MangaDex is the biggest loss.** It's the most stable API in the list, but the proxy returns 502. The "Crush of a Lifetime" library card has no cover because it's a MangaDex title.
- **MangaKatana's search ignores the query:** "solo leveling" returned 37 results, 35 of them unrelated (Akane Banashi and others), so the parser falls back to a homepage listing.
- **MangaPill** returns duplicate rows, files novels under Manga, and shows a raw URL path as a title (`8136/solo-leveling-novel`).
- Most results show status "unknown".
- Sources that fail **look the same as sources with no match**. Only 4 of 9 searched sources returned anything for "solo leveling", with no indication of which failed.

### P1: Sources (novels), from console errors during a live search

| Source | Error |
|---|---|
| **ReadNovelFull** | **Code bug:** `querySelectorAll('> div > div')` is an invalid selector. One-line fix: `':scope > div > div'`. |
| Bright Novel, Novel Phoenix, Light Novel World | 403 (blocked by the site's protection) |
| Chrysanthemum Garden | 404 (endpoint moved) |
| BestLightNovel | 502 |
| ReadLightNovel, NovelsOnline | timed out |

Working: NovelBuddy, FreeWebNovel, NovelFull, Ranobes (and Scribble Hub / NovelFire appear in the filter chips).

### P1: Reliability and infrastructure

| # | Finding | Evidence |
|---|---|---|
| R1 | **The keep-alive job pings a host that doesn't exist.** `keep_alive.yml` curls `manga-dl-api.onrender.com/health` → **404**, and `\|\| echo` hides the failure. Neither real backend is kept awake. | `.github/workflows/keep_alive.yml:15` |
| R2 | **Cold starts cause failover.** The startup probe has a 5 s timeout, so a sleeping primary (`manga-dl.onrender.com`) fails it and the **whole session** moves to `manga-dl-3evr`. Images are still built from the primary host, so one page uses two backends. | Console: `[api] Primary health check failed — using backup`. Covers came from `manga-dl.onrender.com/api/manga/image-proxy` while the API used `-3evr`. |
| R3 | **About 12 s full-page spinner on manga detail pages**, re-fetched on every visit (back from the reader shows the spinner again). No skeleton, no cache across visits. | `/manga/absolute-sword-sense-as` |

### P2: Reader

| # | Finding |
|---|---|
| RD1 | **Long-strip webtoons use a 900 px placeholder height.** Pages use `content-visibility:auto` with `contain-intrinsic-size: auto 900px`, but Asura pages are about 13,000 px tall. The chapter's scroll height grew from 41k to 89k px while scrolling, so the scrollbar jumps and resume-to-page lands in the wrong place. Pages 4 and 8 measured 0 px tall mid-load. |
| RD2 | **The page counter is one ahead at the top of a chapter.** It shows 2/24 while page 1 fills the screen (the page's own badge says 1/24). |
| RD3 | **The end-of-chapter card shows the raw ID** (`END OF CHAPTER · ch-1`) instead of the chapter title. |
| RD4 | The next/previous chapter keycaps in Reading Controls are cut off ("Ctrl+…"). |
| RD5 | Reader settings live in two places with different options (in-reader sheet: brightness, filters, gapless, skip-read; Settings → Reader: tap zones, crop, dual-page). "Crop Borders" appears twice on the settings page. |
| RD6 | The novel reader's Reading Settings panel runs off the bottom of a 774 px-tall screen. |

### P2: Performance

- **A 3,268-chapter novel page renders every chapter row:** 55,873 DOM elements and a 94 MB JS heap (`/manga/shadow-slave-bd`). Virtualise the chapter list (e.g. `@tanstack/react-virtual`).
- **Settings renders both the mobile and desktop layouts.** Every input exists twice in the page (one hidden).

### P2: UX and polish

- **Search:** the placeholder says "Search your titles" but it searches sources. `?q=` deep links are ignored, so searches can't be shared. Novel mode has a blank landing area, the submit button is an empty red square (no icon), and the manage-sources and filter buttons disappear. The FreeWebNovel section header says "0" while listing results.
- **Library toolbar:** buttons shift position between views (my "compact grid" click landed on "select mode"). The select-mode bar is see-through (row text shows through "0 Selected"). The filter panel's chips (Started, Completed…) duplicate the status tabs. The upload button silently opens a file picker.
- **Stats:** "119 Manga" with 15 in the library and no explanation. The streak card says "download a chapter today". The 58h 30m read time sits next to "AVG SESSION 0m" and is repeated as "EST. READ TIME". "Reading Goals" is an empty heading. "local" tops the by-source chart (47%) because The Novel's Extra history is split between ASURASCANS and LOCAL.
- **Profile:** "1 DAYS ACTIVE" (grammar, and wrong: history covers more than a month of days). The reader-search avatar is an empty circle while the sidebar shows "Z".
- **Notifications:** groups older than 7 days are sorted with `localeCompare` on labels like "Dec 9", so "Dec 10" sorts before "Dec 9" and "Aug" before "Dec" (`pages/Notifications.tsx:93-101`).
- **Settings → General:** the Backend URL placeholder `https://api.manga-dl.local/v3` isn't a real or default value. The API Key input is an unstyled grey block in both themes. "Auto-Save to Local Folder" has no control. "Locked to 1 chapter on remote cloud server" is outdated now that downloads run in the browser.
- **Settings → Library:** the description says "Manage library layout" but there's only migration. The heading uses a different font and case from the other settings pages.
- **Trackers:** Kitsu is labelled "READ-ONLY" but described as "Sync manga progress"; the token is never used (companion report) and the code calls `kitsu.io` (Kitsu moved to `kitsu.app`). The three Connect buttons all look different.
- **Dialogs:** about 15 native `alert()`/`confirm()` popups in Settings, while Downloads and History use the app's own confirm dialog.
- **Counts disagree:** tour "30+ sources", onboarding "30+", PWA manifest and library "50+", README "**500+**", Sources page "29 of 29 enabled", search "9 of 30 active".
- **Routing:** typos like `/settngs` show "Reader Not Found" instead of a 404 (matches the companion report). There are **no reserved usernames**, so a user who takes `help`, `search` or `r` gets a short profile URL that opens the real page instead.
- **Page titles:** Notifications and all Settings pages keep the generic site title.
- **Detail page:** two "Download All" buttons on one screen. Chapter 1 has no date.
- Downloads and History show placeholder squares instead of covers.

---

## 3. Root causes worth fixing once

### 3.1 Two library stores
- **The library you see** = Supabase subscriptions (`useDashboardData.ts` → `getSubscriptions()`).
- **What the backend uses** for `/manga/updates` (Notifications, `/updates`), `/manga/subscriptions` (migration search), `/manga/sync` (Run Sync), chapter counts = the backend's own `subscriptions` table.
- Only **Search → Add to Library** writes to the backend table (`Search.tsx:569`). Adding from the manga page writes only to Supabase.
- **Fix:** pick one source of truth. Either have the backend read Supabase subscriptions for sync and updates, or write to both on every add/remove and backfill existing users once. This one change fixes B7, B10, B11 and the "0 chapters" list view.

### 3.2 Escape handling in the reader
Every panel adds its own Escape listener and competes with the reader's window-level "Escape = exit". A single guard in `useReaderKeybindings` (skip `onExit` while any panel or overlay is open) replaces three patches and prevents the next one.

### 3.3 Silent source failures
Show sources that failed separately in search and browse ("3 sources failed: MangaDex 502, …"), keep a per-source health status (there's already an unused `KNOWN_SOURCE_HEALTH` export), and auto-disable sources that are deprecated or keep failing. That matters more than adding new sources.

---

## 4. Dead or scrapped code still in the repo (confirmed with `knip` + grep)

| Item | Status |
|---|---|
| `lib/p2p.ts` + `simple-peer`, `@types/simple-peer` | Scrapped peer-to-peer feature; 0 importers |
| `lib/offlineCache.ts`, `lib/batchDetector.ts`, `lib/updates.ts`, `App.css` | 0 importers |
| `components/manga/MangaInfoCard.tsx`, `MangaTrackerLinks.tsx` | 0 importers |
| `lodash`, `@types/lodash`, `@types/jszip`, `@tauri-apps/plugin-process`, `@tauri-apps/plugin-updater` (JS side) | Unused dependencies |
| `categories.ts`: `setMangaCategory`, `addCategory`, `removeCategory`, `getMangasByCategory` | Feature without UI (B1) |
| `/updates` route + `UpdatesPage` | Not linked anywhere; same data as Notifications |
| Sources → **Extensions** tab + "Keiyoushi has shut down" notice | The marketplace is dead. The tab now repeats the built-in list; merge it into Sources. |
| `backend/app/services/extensions/manganato.js`, `mangaplus.js` | Not registered as built-ins |
| Azuki / ManhwaGet / ManhwaManhua built-ins | Deprecated in the frontend, still served |
| Token-only trackers (MangaUpdates, Shikimori, Bangumi) | Store a token that nothing reads |
| Help Center icon reference | Describes "Extensions" and "Get App" nav items, a "Queue page", "auto-download on subscribe", a reading-mode cycle button, "download streaks". All outdated. |
| `README.md` / `docs/README.md` | Still advertise "500+ sources" through Keiyoushi |

---

## 5. Opinions and suggestions

1. **Fix trust before adding features.** The reader and downloader are good. Most frustration comes from things that *look* like they work but don't (status tabs, Auto-Download, Notifications, Migrate, Run Sync "Done"). Removing or honestly relabelling features that don't work is cheap and makes the app feel solid.
2. **Do the security work first:** set `API_KEY` (or rely on JWT only), lock down `configure/*`, remove the `mgdl-creator` seeding, and do the companion report's AniList-secret and Groq-key items. All small, all high impact.
3. **Unify the library store (3.1).** It's the highest-leverage fix in the project: five features start working at once.
4. **Fix keep-alive and failover.** Point keep-alive at both real hosts, give the health probe 15 s or retry once, and build image URLs from the active host. That removes most of the "slow / sometimes broken" feeling.
5. **Make source health visible.** 12 of 29 manga sources and 8 of 23 novel sources fail today, silently. A health indicator and automatically hiding dead sources would make "30 sources" honest. Then fix MangaDex (502) and ReadNovelFull (one line) first.
6. **Cut duplicate settings and screens:** merge Extensions into Sources, `/updates` into Notifications, and the two Wi-Fi toggles and two cache buttons; give the reader settings one home.
7. **Performance quick wins:** virtualise long chapter lists, stop rendering both Settings layouts, and cache manga detail pages across visits (TanStack Query is already there; set a `staleTime`).

---

## 6. Side effects of testing (your account)

- Read Absolute Sword Sense ch. 1 and opened Shadow Slave ch. 1–2 (they now appear in History and Continue).
- Downloaded Absolute Sword Sense ch. 2, then deleted it.
- Created a **cloud backup** (overwrites the previous cloud backup with current state).
- Ran Sync once (admin).
- Switched theme to Light and back to Dark.
- The onboarding tour flag was cleared (B12). I opened `/onboarding` up to step 2 and left without continuing.

---

## 7. Fix batch 1 (track `qa-fix-batch-1_20261213`), not deployed yet

| Audit item | Status |
|---|---|
| B0 Continue badges broken | Fixed (reads `provider`, falls back to `provider_id`); checked in the browser |
| B4/B5 Escape exits reader with comments or settings open | Fixed for Escape, Android back and gamepad back (`lib/readerEscape.ts`); checked in the browser for both panels plus exit |
| B1/B2/B3 status tabs, sticky tab, wrong empty text | Fixed: right-click → Status (exclusive, toggle off, cloud-synced); `/r` opens on All; filtered empty state with "Show all titles". Checked in the browser. **Mobile has no context menu yet, so no way to set a status on phones.** |
| Context menu Download All / Mark as Read | Fixed: queues every chapter (earliest first) through the in-browser source; Mark as Read no longer calls a 404 backend route. Not run end to end (it would queue 200+ real downloads). |
| B12 tour dismissed by a stray click | Fixed; checked in the browser |
| Notifications bucket order + page title | Fixed (`lib/notificationBuckets.ts`, unit tests) |
| B6 "Auto-Download" label | Relabelled "Sync on Wi-Fi Only" |
| ReadNovelFull selector | Fixed (`:scope > div > div`) |
| R1 keep-alive | Pings both real hosts, retries through cold starts, fails loudly |
| S2 configure endpoints | Admin-only (verified with FastAPI TestClient: anonymous and non-admin get 403, admin gets 200) |

## 8. Auth hardening (track `backend-auth-hardening_20261213`, commit `7877130`)

- Strict token verification (S0). Admin = verified email in `ADMIN_EMAILS`, or the server key (S4).
- Router gate (`app/core/access.py`): guest routes public; others need a verified token or the server key. **Off until `API_KEY` is set on Render**, which is the switch-on step.
- `POST /settings/providers/custom` admin-only. Frontend no longer seeds `mgdl-creator` and removes stale copies (S3).
- Tests: `cd backend && venv/bin/python tests/test_access.py` (10 cases, real ES256 signatures).
