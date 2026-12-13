# manga-dl Deep Audit, Live QA & Architecture Report

**Date:** 2026-12-13  
**Scope:** Full-repo codebase inspection (`frontend/src`, `backend/app`, `docs/`) + automated headless Chromium Playwright QA crawl across 27 routes on Desktop (`1440x900`) and Mobile (`390x844`).

---

## 1. What `manga-dl` Actually Is (Code & Docs Synthesis)

At its core, `manga-dl` is a **client-first cross-platform manga and web-novel reading PWA + FastAPI proxy/sync backend + shared JS extension registry**:

- **Frontend (`frontend/src`)**: React 19, TypeScript, Vite 8 PWA, Tailwind CSS v4, TanStack Query v5, Zustand persisted preferences, IndexedDB offline archive storage (`localLibrary.ts`, `storageManager.ts`), and **browser-side CBZ/EPUB downloading** (`clientDownloader.ts` + JSZip).
- **Backend (`backend/app`)**: FastAPI + async SQLAlchemy (SQLite local / Supabase Postgres prod), `curl_cffi` CORS & image proxy, file-backed discovery cache, archive/PDF/EPUB conversion, Supabase JWT auth, image descramblers (`asura_descrambler.py`, `comixto_descrambler.py`), and a Bun subprocess token server (`comixto_token.py`).
- **Extension Layer**: 52 built-in JS extensions registered in `backend/app/services/js_extensions.py` (**29 manga + 23 web novels**).

### Core Strengths
- **Reader ergonomics**: 4 reading modes (`manga-rtl`, `manga`, `webtoon`, `vertical-pager`), DOM recycling, image filters, descrambling, keyboard & gamepad support, and a dedicated `NovelReader`.
- **Web offline resilience**: Client-side CBZ/EPUB packaging, File System Access directory picker, IndexedDB LRU pruning, offline tracker retry queue, and primary-to-backup backend failover (`lib/api.ts`).
- **Library power features**: Categories, read tracking, metadata overrides, `.tachibk` backup import, threaded comments, and public reader profiles (`/:username`).

---

## 2. Live Chromium Playwright QA Crawl Results

Tested all 27 routes on both **Desktop (`1440x900`)** and **Mobile (`390x844`)** against the freshly built production bundle (`frontend/dist`):

- **0 uncaught JavaScript exceptions (`pageerror`)** across all 54 route/viewport runs.
- **0 horizontal layout overflows** (`scrollWidth <= innerWidth`) across all 54 route/viewport runs.
- **0 broken local images** across all routes.
- **Confirmed Live Bugs / Findings**:
  1. **Settings Search Bar Clear (`X`) Button Overflows Input Container**: On desktop (`/settings/system`), typing `"system"` pushes the `X` clear button **+41px outside** the right border of the search box (`containerRight: 455`, `clearBtnRight: 496`). Root cause: `<input>` in `frontend/src/pages/Settings.tsx:127` has `flex: 1` without `minWidth: 0`.
  2. **Catch-all `/:username` Swallows Unknown Routes**: Visiting `/nonexistent-test-route-404` renders `Profile.tsx` ("Reader Not Found") instead of a dedicated 404 page, because `/:username` matches any single-segment path.
  3. **Onboarding Dice Generator Verified**: Clicking the dice icon in `Onboarding.tsx` now generates valid, varied handles instantaneously offline (e.g., `neonsensei_76` -> `phantom_alchemist_694`).

### Live Brave DevTools QA Findings (`https://manga-dl.me`)
Interactive session in Brave (Landing -> Onboarding -> Search; paused on Step 3/4 due to MCP permission prompt timeouts):
1. **55+ Wasted API Requests on Landing Page (`/`)**: Before entering the app, `/` eagerly fetches `/api/sources/builtins` twice, `/api/sources/market`, and **52 individual `/api/sources/code/*` files**.
2. **`POST /api/manga/sync` Fires `403` on Logged-Out Landing Page**: Logs a `403` console error on `/` for every unauthenticated visitor.
3. **NSFW / 18+ Titles in Default Fresh Feed**: Explicit titles from `Omegascans` appear in `Popular Now` and `Latest Updates` on a brand-new default profile.
4. **MangaPill Search Parser Bugs**: Duplicates (`"Solo Leveling Novel"` x3 in Top Matches), missing covers (generic book placeholder), and raw URL path slugs rendered as titles (e.g. `"6372/solo-glitch-player"`, `"9176/futari-solo-camp"`).
5. **MangaKatana Search Scraper Bug**: Searching `"Solo Leveling"` returns unrelated titles (scraping sidebar / latest-updates cards into search results).
6. **Raw `"unknown"` Status Text**: Cards without a status render the literal lowercase string `"unknown"`.
7. **Copy & UI Polish**: Landing says `"50+ sources"` while Onboarding says `"30+ manga and novel sources"`; Search input shows two magnifying glass icons (left + right).
8. **Brave Shields Note**: `GET https://manga-dl.onrender.com/health` was blocked by Brave Shields (`ERR_BLOCKED_BY_CLIENT`), triggering failover to `manga-dl-3evr.onrender.com`.

### Live Agent Chrome QA Findings (User's Real Signed-In Brave Profile)
Walkthrough completed Dashboard (`/r`) and Manga Detail (`/manga/absolute-sword-sense-as`) before pausing at Reader (Section 3) due to MCP prompt timeouts:
1. **Dashboard Context Menu Swallowed Below `768px`**: `onContextMenu` calls `e.preventDefault()` while the menu has `hidden md:block`, so right-clicking a card on narrow/tiling desktop windows shows nothing at all. (On `>= 768px`, single-instance replacement and `Escape` dismissal work properly.)
2. **Broken Cover Image (`ERR_BLOCKED_BY_ORB`) & Split-Brain Backend Hosts**: After failover to `manga-dl-3evr.onrender.com`, `/api/manga/image-proxy` URLs still target `manga-dl.onrender.com` with `api_key=mgdl-creator` in the query string, causing `net::ERR_BLOCKED_BY_ORB` on covers (e.g., `"Crush of a Lifetime"`).
3. **Redundant Initial Requests on `/r`**: `GET /rest/v1/subscriptions` fires 3 identical times on load, alongside ~40+ `/api/sources/code/*` XHR + OPTIONS preflight calls.
4. **Manga Detail "Read more" Synopsis Button Broken**: Clicking `Read more` on `/manga/absolute-sword-sense-as` leaves the synopsis truncated and the button label unchanged.
5. **Manga Detail Accessibility & Layout Polish**:
   - Chapter rows are plain `<div>`s without button/link semantics or keyboard focusability.
   - Duplicate `Download All` buttons (hero stack + Chapters header).
   - "Search chapters..." input has no clear (`X`) button once text is typed.
   - On narrow viewports, hero stacks cover + stats + action buttons *above* the manga title, pushing the title below the fold.
6. **Reader End-of-Chapter Banner Displays Raw Slug**: Shows `chapter-100-the-origin-of-the-blood-3` instead of the formatted chapter title.
7. **Reader Comments Sheet Auth/Username Mismatch & Missing Dialog Role**: Reader `CHAPTER COMMENTS` blocks the signed-in user with `"Set a username in Settings to comment."`, while Manga Detail shows an active comment composer for the exact same user; Comments sheet also lacks `role="dialog"`.
8. **`/browse` Misrouted to `/:username` Reader Profile 404**: Navigating to `/browse` renders `"Reader Not Found: @browse does not exist"` (caught by the `/:username` wildcard route).
9. **`/sources` -> `Migrate` Tab Instructions Outdated**: Step 2 tells users to `"Tap the source badge near the title"`, but Manga Detail renders the source as non-interactive text under `DETAILS`.
10. **`/history` Duplicate Rows & Formatting Typo**: `Absolute Sword Sense - First Chapter - 1h ago` appears twice back-to-back and `Ranger Reject - Chapter 55` appears twice (`1h ago` and `3h ago`); missing space before middle dot (`Chapter 179· p.20`).
11. **`/help` Title & Outdated Glossary**: Uses generic landing `<title>` instead of `Help | manga-dl`, and Icon Glossary still references `Updates` instead of the actual nav items.
12. **CRITICAL — `Settings.tsx` Double-Mounts `<Outlet />` on Every Settings Tab**: Both the mobile (`lg:hidden`) and desktop (`hidden lg:flex`) branches mount `<Outlet />` simultaneously. Every Settings page mounts 2x in the DOM, duplicates every input/button, fires every API call 2x (`/api/users/me`, `/api/users/me/stats`, `/api/comments/mine`, `/api/comments/display-name`), and races one-time OAuth `code` exchanges on `/settings/trackers`!
13. **`/settings/profile` Shows `0 Chapters Read · 0 Library Manga` & Empty Persona Fields**: Even though `/zenmisan` shows `264 Chapters Read` and `/r` has 15 titles, `/settings/profile` displays `0 Chapters Read · 0 Library Manga`, leaves Display Name and Permanent Handle empty, and keeps 2 loading spinners active.
14. **Settings Search Bar Clear Button & Dropdown**: Clear button (`X`) has no `aria-label`, is `17x17px`, and overflows past the `<input>` right edge; all 6 `/settings/*` routes also share the generic landing `<title>` instead of `Settings | manga-dl`.
15. **Minor Copy/Data Glitches (`/stats` & `/profile`)**: `/stats` streak subtitle says `"download a chapter today"` (likely meant "read") and By Source includes a generic `"manga 2 (1%)"` bucket; `/zenmisan` milestone copy is missing a space before `(library)` (`Next: Multiverse Voyager(library)`).

---

## 3. Critical Security & Reliability Bugs Found

| Priority | Issue | Location | Impact |
|---|---|---|---|
| **P0 Security** | **Hardcoded AniList OAuth `client_secret` in tracked source code** | `backend/app/api/auth.py:106` | Secret is committed in git history and source (`settings.ANILIST_CLIENT_SECRET or "..."`). Must be removed from code and rotated in AniList developer settings. |
| **P0 Security** | **`VITE_GROQ_API_KEY` in `frontend/.env`** | `frontend/.env` | Any `VITE_*` var is baked into the public JS bundle. Remove it from `frontend/.env` and Render env vars (no longer used in code after Onboarding fix). |
| **P0 Security** | **Main-thread `new Function` execution for remote extensions** | `frontend/src/lib/extensions.ts:266-272, 339` | Docs claim "sandboxed Web Workers", but `installFromUrl()` runs arbitrary remote JS on the main thread with full `localStorage` (Supabase JWT / tracker tokens) access. |
| **P1 Security** | **"Localhost-only" Comixto endpoints have no IP/auth check** | `backend/app/main.py:127`, `backend/app/api/sources.py:159-172` | `POST /api/sources/comixto/token` and `/cache` are publicly writable without auth or localhost verification. |
| **P1 Security** | **`RateLimitAndSecurityMiddleware` is never registered** | `backend/app/core/rate_limit.py` | 79-line rate limiter + 10 MB body guard exists on disk but is never imported or attached in `backend/app/main.py`. |
| **P1 Reliability** | **Infinite broken WebSocket reconnect loop + JWT in query string** | `frontend/src/App.tsx:58-111` | `useGlobalNotifications()` connects to `window.location.origin + '/api/downloads/ws'` (Firebase static host `manga-dl.me`, not Render!), leaks `setTimeout(connect, 10_000)` on unmount (`destroyed` not checked in `onclose`), targets a disabled backend queue, and puts Supabase JWT in URL query params. |
| **P1 Reliability** | **Every non-admin user fires `POST /api/manga/sync` every 30 min -> `403`** | `frontend/src/hooks/useAppSetup.ts:253`, `backend/app/api/manga.py:124-130` | Fires 1.5s after mount and every 30m for all users, always failing with `403` for non-admins and enqueuing into a stopped queue for admin. |

---

## 4. Broken Features (Frontend Calling Nonexistent Backend Endpoints)

These live UI actions call backend routes that **do not exist** (404):

1. **"Mark all as read" context menu on Dashboard** (`frontend/src/pages/Dashboard.tsx:58`) calls `GET /api/manga/{provider}/{id}` -> **404**.
2. **Source Migration search (Settings -> Library)** (`frontend/src/pages/Settings/Library.tsx:106`) calls `GET /api/manga/search?q=...&providers=all` -> **404** (silently returns `[]`).
3. **Manga Detail fallback** (`frontend/src/hooks/useMangaDetail.ts:206`) calls `GET /api/manga/detail/{provider}/{mangaId}` -> **404**.
4. **Backend Library Reader sibling chapter fetch** (`frontend/src/hooks/useReaderData.ts:424`) calls `GET /api/library/{mangaTitle}` -> **404** (only `GET /api/library/` exists), causing the `try` block to fall into `catch` and set `fetchError`.
5. **Updates page download button** (`frontend/src/pages/Updates.tsx:68`) calls `POST /api/downloads/queue` -> returns `{"status": "disabled"}` and fails silently.

---

## 5. Dead, Scrapped, or Orphaned Code Lying Around

### Orphaned Frontend Files (Never Imported)
- `frontend/src/components/manga/MangaInfoCard.tsx` (113 lines)
- `frontend/src/components/manga/MangaTrackerLinks.tsx` (66 lines)
- `frontend/src/lib/batchDetector.ts` (148 lines)
- `frontend/src/lib/offlineCache.ts` (50 lines)
- `frontend/src/lib/p2p.ts` (18 lines — empty stub pulling in `simple-peer` dependency)
- `frontend/src/lib/updates.ts` (74 lines — unused Tauri/GitHub updater)
- `frontend/src/App.css`, `frontend/src/assets/hero.png`, `react.svg`, `vite.svg` (Vite starter leftovers)

### Orphaned / Unused Backend Modules & Endpoints
- `backend/app/core/rate_limit.py` (never mounted)
- `backend/app/core/metadata.py` (never imported)
- `backend/app/schemas/__init__.py` (empty package)
- `backend/app/api/settings.py` (entire router has 0 frontend callers)
- `backend/app/services/device_service.py`, `backend/app/models/device.py`, and `/api/users/device/*` routes (0 frontend callers)
- `backend/app/core/downloader.py` and `backend/app/core/tasks.py` (disabled in `main.py` lifespan)
- `backend/app/api/downloads.py` (`/pause`, `/resume`, `/queue-status`, `/cancel`, `/retry`, `/history`, `/active`, `/ws` — 0 active callers against a stopped queue)
- `backend/app/api/library.py` (`/pdf/...`, `/epub/...`, `/progress/...`, `/pin/...` — 0 frontend callers; `_assert_admin()` on lines 50-52 is a no-op `pass`)
- `backend/app/config.py:59-62` (`MANGADL_GOOGLE_CLIENT_*`, `GOOGLE_CLIENT_*` never read)
- `backend/app/providers/__pycache__/` stale `.pyc` files for deleted providers (`asurascans`, `mangadex`, `mangakatana`, `omegascans`)

### Unwired / Half-Implemented Features & Leftovers
- **Hardcoded admin email (`zenmisan@gmail.com`)** in 6 places (`More.tsx:47`, `useDashboardData.ts:132`, `useMangaDetail.ts:79`, `manga.py:34`, `manga_service.py:61`, `config.py:32`). In `More.tsx`, this hides `/downloads` and `/settings/library` for non-admin users even though both are directly reachable from BottomNav/Settings.
- **Stubbed Trackers (`Settings/Trackers.tsx`)**: Kitsu logs in and stores `kitsu-token` in `localStorage`, which is never read anywhere; MangaUpdates, Shikimori, and Bangumi are token-storage-only with no sync logic.
- **Unused Zustand store fields (`frontend/src/lib/store.ts`)**: `searchTab`, `browseProvider`, `browseResults`, `browsePage`, `browseHasMore`, `lastFetchKey`, `autoBackupEnabled`, `autoBackupInterval` (persisted but never read/written); `syncChargingOnly` is read in `useAppSetup.ts:244` but has no Settings UI toggle.
- **Duplicate / dead hooks & routes**:
  - `frontend/src/lib/queries.ts` exports unused `useMangaDetail` (calling nonexistent route), `useMangaSubscription`, and `useDownloadHistory`.
  - `frontend/src/App.tsx:566-575` duplicates `/login`, `/register`, `/forgot-password`, `/terms`, `/onboarding` inside the shell `<Routes>` even though `if (noShell)` already intercepts them.
  - `/updates` (`UpdatesPage`) is routed (`App.tsx:574`) but not linked anywhere in the navigation UI.
  - `BottomNav` (`App.tsx:360`) checks `item.path === '/settings'`, which no longer exists in `navItems`.
- **Duplicate Settings controls**: `syncWifiOnly` toggle and "Clear temporary image & reading cache" exist in both `Settings/General.tsx` and `Settings/System.tsx`.
- **Competing Android back-button listeners + memory leak**: `useAppSetup.ts:260-294` and `useDashboardData.ts:178-189` both register Capacitor `backButton` listeners; `useDashboardData.ts` returns cleanup inside `.then()` instead of from `useEffect`, leaking on every Dashboard mount.
- **35+ native `alert()` / `window.confirm()` calls** remain despite having a custom `ToastProvider` (`useToast().show` / `useToast().confirm`) in `frontend/src/components/common/Toast.tsx`.
- **Legacy Tauri/Capacitor/MangaOS branding**: `frontend/src-tauri/`, `frontend/android/`, 14+ native deps in `package.json`, and `DownloadHub.tsx` advertising `MangaOS.*` Tauri binaries conflict with the retired-shell architecture documented in `PROJECT_CONTEXT.md`.
- **Extension registry contradiction**: `manhwaget` is listed in both `BUILT_IN_EXTENSIONS` (`js_extensions.py:87`) and `DEPRECATED_EXTENSIONS` (`extensions.ts:32`).
- **"AI Upscaling" (`backend/app/core/ai.py`)**: Is a 2x Pillow Lanczos + UnsharpMask filter, not an AI model.

---

## 6. Docs vs Reality Drift

The 6 core docs (`PROJECT_CONTEXT.md`, `FEATURES.md`, `ARCHITECTURE.md`, `KNOWN_ISSUES.md`, `PROJECT_STATUS.md`, `MASTER_PLAN.md`) are significantly behind the codebase:
- Claim extensions run in "sandboxed Web Workers" (they run on the main thread via `new Function`).
- Claim server-side download queue & background sync are active (commented out in `main.py`; downloads are client-side via `clientDownloader.ts`).
- Claim Tauri/Capacitor and Python providers were fully removed (still present in repo and `main.py`).
- List outdated nav/settings structure (5 settings tabs vs 6; old BottomNav items; 50 extensions vs 52).
- Omit major shipped features: threaded Comments, public `/:username` Profiles, `NovelReader` + EPUB packaging, Gamepad support, image descramblers, client failover, LRU storage eviction, offline tracker queue, and the `manga-dl.me` custom domain.

---

## 7. Recommended Fix Waves (Prioritized)

1. **Wave 1 — Security & Silent Failures (Highest Impact)**:
   - Remove hardcoded AniList `client_secret` from `backend/app/api/auth.py:106` and rotate it.
   - Remove `VITE_GROQ_API_KEY` from `frontend/.env` and Render env vars.
   - Register `RateLimitAndSecurityMiddleware` in `backend/app/main.py` and guard Comixto token/cache endpoints.
   - Fix or remove broken `useGlobalNotifications` WebSocket loop in `App.tsx` and stop firing admin-only `POST /api/manga/sync` for all users in `useAppSetup.ts`.
2. **Wave 2 — Broken User-Facing Flows & UI Polish**:
   - Fix the 4 frontend 404 calls (`Dashboard` mark-all-read, `Settings/Library` source migration search, `useMangaDetail` fallback, `useReaderData` sibling files).
   - Fix Settings search bar `X` overflow (`minWidth: 0`), `ConfirmDialog` Escape/centering/theme, and replace native `alert()`/`confirm()` with `useToast()`.
   - Remove hardcoded `zenmisan@gmail.com` gating in `More.tsx` and across frontend/backend.
3. **Wave 3 — Dead Code & Architecture Cleanup**:
   - Delete the 8 orphaned frontend files + unused `simple-peer` dep, reconcile `manhwaget`, deduplicate `General.tsx` vs `System.tsx` controls, fix the `useDashboardData.ts` backButton leak, and remove unreachable routes in `App.tsx`.
   - Update `DownloadHub.tsx` and refresh `docs/` to match the actual client-first architecture.
