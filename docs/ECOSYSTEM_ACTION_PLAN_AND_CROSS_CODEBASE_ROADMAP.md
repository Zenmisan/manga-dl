# Cross-Codebase Architectural Audit & Action Plan

This document details the exact technical status, architectural gaps, and required work items across all companion repositories in the `manga-dl` ecosystem:

1. [manga-dl-android](file:///home/zenmi/Projects/manga-dl-android) (Native Android - Jetpack Compose, Kotlin)
2. [manga-dl-apple](file:///home/zenmi/Projects/manga-dl-apple) (Native iOS & macOS - SwiftUI, Swift)
3. [manga-dl-linux](file:///home/zenmi/Projects/manga-dl-linux) (Native Linux - C++20, Qt6 / QML, QuickJS-ng)
4. [manga-dl-windows](file:///home/zenmi/Projects/manga-dl-windows) (Native Windows - C# / .NET 8, WinUI 3, ChakraCore/Jint)
5. [manga-dl-selfhost](file:///home/zenmi/Projects/manga-dl-selfhost) (Self-Hosted Deployment - FastAPI, Docker, Celery)

---

## 1. Executive Summary: Cross-Cutting Findings

Across the ecosystem, the core Web client ([manga-dl](file:///home/zenmi/Projects/manga-dl)) has established standard implementations for:
- Resilient source scrapers (including AJAX fallback for WordPress Madara engines and unblocked high-yield sources like WeebCentral).
- Cloud sync (Supabase PostgREST for subscriptions, reading progress, and categories).
- Gamification & Community (Hunter ranks, 21 badges, activity heatmaps, global reader leaderboards, and threaded chapter comments).
- Backup standards (bidirectional `.mangadl` JSON and Tachiyomi `.tachibk` Protobuf).

However, the companion codebases currently exhibit significant drift:
- **Source Drift**: Android and Apple implement native scrapers (Kotlin and Swift), whereas Linux, Windows, and Selfhost execute JavaScript source files via embedded JS engines. The recent Madara AJAX fix, Webtoons selector update, and WeebCentral source implementation have not yet been ported or synced across any of the companion repos.
- **Apple Feature Deficit**: `manga-dl-apple` has an advanced architecture (SwiftUI multiplatform, GRDB SQLite, Metal Ambilight, ZipFoundation), but currently implements only 3 manga sources and 2 novel sources, and has no tracker OAuth integration (AniList/MAL).
- **Selfhost Broken Docker Build**: `manga-dl-selfhost/docker-compose.yml` attempts to build a non-existent `./frontend` directory.
- **Desktop UI Parity Gaps**: Windows and Linux lack the Hunter Leaderboard screen, Threaded Comments sheet, Content-Type filter pills (All / Manga / Novels), and Library Density switchers present in Web and Android.

---

## 2. manga-dl-android

### Current Status
- **Stack**: Jetpack Compose, Kotlin Coroutines/Flow, Room DB (SQLite), OkHttp3 with Cloudflare interceptor, Supabase Auth + PostgREST sync, Firebase Google Sign-In.
- **Source Engine**: Pure native Kotlin sources located in [data/source/manga/](file:///home/zenmi/Projects/manga-dl-android/app/src/main/kotlin/com/mangadl/android/data/source/manga/) and [data/source/novel/](file:///home/zenmi/Projects/manga-dl-android/app/src/main/kotlin/com/mangadl/android/data/source/novel/). QuickJS execution was replaced with native Jsoup scraping.

### Action Items & Required Work
1. **Fix Webtoons Search Selector**:
   - In [WebtoonsSource.kt](file:///home/zenmi/Projects/manga-dl-android/app/src/main/kotlin/com/mangadl/android/data/source/manga/WebtoonsSource.kt#L64), `doc.select(".card_item, .info_area, li[class*=card]")` misses modern search results because list items are unclassed `<li>` tags.
   - Update to direct anchor matching: `doc.select("a[href*=title_no=]")` and extract parent card details.
2. **Implement WeebCentral Native Source**:
   - Create `WeebCentralSource.kt` in `data/source/manga/`.
   - Endpoints: Base URL `https://weebcentral.com`, search `/search/data?text={query}&page={page}`, manga detail `/series/{id}`, chapter list `/series/{id}/full-chapter-list`, page viewer `/chapters/{id}/images`.
   - Register in [SourceManager.kt](file:///home/zenmi/Projects/manga-dl-android/app/src/main/kotlin/com/mangadl/android/data/source/SourceManager.kt).
3. **Add High-Yield Sources**:
   - Implement native Kotlin sources for `FlameScansSource.kt` and `MangaPillSource.kt`.
   - Add Madara support with AJAX fallback: implement `MadaraSource.kt` template supporting `POST /ajax/chapters/` to support `ManhwaTop` and `ZinManga`.
4. **Prune Stale & Dead Sources**:
   - Remove or deprecate dead novel sources: `ReadHiveSource.kt` (site offline) and `NovelBinSource.kt` (domain blocked).
5. **UI & Feature Parity**:
   - Add Content Type Filter pills (`All` | `Manga` | `Novels`) in `LibraryScreen.kt`.
   - Add custom series metadata override dialog (edit title, custom cover image URL, custom synopsis).

---

## 3. manga-dl-apple

### Current Status
- **Stack**: SwiftUI Multiplatform (iOS 16+ / macOS 12+), GRDB.swift (SQLite WAL), URLSession, Kingfisher, ZipFoundation.
- **Source Engine**: Native Swift scrapers in [Shared/Sources/](file:///home/zenmi/Projects/manga-dl-apple/Shared/Sources/).
- **Current Sources**: Only 3 manga ([MangaDexSource.swift](file:///home/zenmi/Projects/manga-dl-apple/Shared/Sources/Manga/MangaDexSource.swift), [MangaKakalotSource.swift](file:///home/zenmi/Projects/manga-dl-apple/Shared/Sources/Manga/MangaKakalotSource.swift), [AsuraScansSource.swift](file:///home/zenmi/Projects/manga-dl-apple/Shared/Sources/Manga/AsuraScansSource.swift)) and 2 novel ([RoyalRoadSource.swift](file:///home/zenmi/Projects/manga-dl-apple/Shared/Sources/Novel/RoyalRoadSource.swift), [NovelBinSource.swift](file:///home/zenmi/Projects/manga-dl-apple/Shared/Sources/Novel/NovelBinSource.swift)).

### Action Items & Required Work
1. **Expand Source Catalog**:
   - Build `WeebCentralSource.swift` using Swift Concurrency (`async/await`) and HTML parsing.
   - Build `MangaKatanaSource.swift`, `OmegaScansSource.swift`, `WebtoonsSource.swift`, and `MangaPillSource.swift`.
   - Build `NovelFireSource.swift` and `NovelFullSource.swift`.
   - Register all in [SourceManager.swift](file:///home/zenmi/Projects/manga-dl-apple/Shared/Sources/Base/SourceManager.swift).
2. **Implement Tracker OAuth (AniList & MyAnimeList)**:
   - Create `Shared/Tracking/TrackerManager.swift` and `TrackerOAuthService.swift`.
   - Use `ASWebAuthenticationSession` with custom URL scheme (`mangadl://auth/tracker/callback`) to handle OAuth redirect loops on both iOS and macOS.
   - Implement GraphQL mutations for AniList (`SaveMediaListEntry`) and REST endpoints for MAL (`PUT /v2/manga/{id}/my_list_status`).
   - Store access and refresh tokens in macOS/iOS Keychain.
3. **Community & Gamification Parity**:
   - Implement `LeaderboardView.swift` (Hunter Leaderboard with top 3 podium and period filtering).
   - Implement `CommentSheet.swift` for chapter comments viewing and posting.
4. **Assets & Resources**:
   - Populate [Resources/](file:///home/zenmi/Projects/manga-dl-apple/Resources/) with the ecosystem typography fonts (`PTSerif-Regular.ttf`, `PTSerif-Bold.ttf`, `Inter-Regular.ttf`, `Inter-Bold.ttf`) for reader styling.

---

## 4. manga-dl-linux

### Current Status
- **Stack**: C++20, Qt 6.4+ Quick (QML), SQLite WAL, QuickJS-ng v0.17.0 worker thread executing bundled JavaScript extensions.
- **Verification**: 20/20 test targets passing in CMake/CTest. Fully independent client without Render proxy dependencies.

### Action Items & Required Work
1. **Synchronize JavaScript Extensions**:
   - Copy updated [madara.template.js](file:///home/zenmi/Projects/manga-dl/backend/app/services/extensions/madara.template.js) to [assets/extensions/madara.template.js](file:///home/zenmi/Projects/manga-dl-linux/assets/extensions/madara.template.js) to enable AJAX chapter loading.
   - Copy updated [webtoons.js](file:///home/zenmi/Projects/manga-dl/backend/app/services/extensions/webtoons.js) to [assets/extensions/webtoons.js](file:///home/zenmi/Projects/manga-dl-linux/assets/extensions/webtoons.js) to fix search card matching.
   - Add [weebcentral.js](file:///home/zenmi/Projects/manga-dl/backend/app/services/extensions/weebcentral.js) into `assets/extensions/`.
   - Delete dead source scripts (`azuki.js`, `manhwaget.js`, `manhwamanhua.js`).
   - Re-generate `assets/extensions/MANIFEST.sha256`.
2. **Implement Missing Screens & Modals**:
   - Build `LeaderboardPage.qml`: Hunter Leaderboard displaying top-3 podium and ranked readers from `GET /api/users/leaderboard`.
   - Build `CommentSheet.qml`: Threaded chapter comments drawer in reader views.
   - Add Library Density & View Mode toggles: support Compact Grid, Standard Grid, and List View in `LibraryPage.qml`.
   - Add Content Type Filter pills (`All` | `Manga` | `Novels`) in Library navigation.
   - Add Series Metadata Edit dialog for manual title/cover/synopsis overrides.

---

## 5. manga-dl-windows

### Current Status
- **Stack**: WinUI 3 (Windows App SDK), C# .NET 8, SQLite (`sqlite-net-pcl`), ChakraCore/Jint running bundled `.js` extensions.
- **Features**: Full tracker OAuth (AniList & MAL via loopback HTTP listener on port 5678), local CBZ/EPUB import, Supabase cloud sync.

### Action Items & Required Work
1. **Synchronize JavaScript Extensions**:
   - Copy updated [madara.template.js](file:///home/zenmi/Projects/manga-dl/backend/app/services/extensions/madara.template.js), [webtoons.js](file:///home/zenmi/Projects/manga-dl/backend/app/services/extensions/webtoons.js), and [weebcentral.js](file:///home/zenmi/Projects/manga-dl/backend/app/services/extensions/weebcentral.js) into [src/MangaDl.App/Assets/extensions/](file:///home/zenmi/Projects/manga-dl-windows/src/MangaDl.App/Assets/extensions/).
   - Update `MangaDl.App.csproj` to include `weebcentral.js` as an embedded content asset.
   - Remove deprecated files (`azuki.js`, `manhwaget.js`, `manhwamanhua.js`).
2. **Implement Missing Screens & Modals**:
   - Build `LeaderboardPage.xaml`: Hunter Leaderboard with period tabs and user search.
   - Build `CommentFlyout.xaml`: Chapter comments overlay in `ReaderPage.xaml` and `NovelReaderPage.xaml`.
   - Add Library Density & List View controls in `LibraryPage.xaml`.
   - Add Content Type Filter pills (`All` | `Manga` | `Novels`).
   - Add Series Metadata Edit modal in `MangaDetailPage.xaml`.
3. **Google Sign-In Implementation**:
   - Currently, Windows only supports Supabase email/password auth. Implement system browser loopback listener for Google OAuth to achieve parity with Web, Android, and Linux.

---

## 6. manga-dl-selfhost

### Current Status
- **Stack**: FastAPI backend, SQLite/PostgreSQL, Celery task queue, Docker Compose.
- **Design Target**: Autonomous local server providing download queue management, API-key authentication, and browser extension support.

### Action Items & Required Work
1. **Fix Broken Docker Compose Build (Critical)**:
   - [docker-compose.yml](file:///home/zenmi/Projects/manga-dl-selfhost/docker-compose.yml#L27-L38) specifies:
     ```yaml
     frontend:
       build:
         context: ./frontend
         dockerfile: Dockerfile
     ```
   - The `./frontend` directory does not exist in `manga-dl-selfhost`.
   - Resolution: Create a lightweight `frontend/` directory with an Nginx Dockerfile that serves the production SPA build (`dist/`) generated by `bun run build` from `manga-dl/frontend`, or configure Docker Compose to pull a pre-built static container image.
2. **Synchronize Extensions**:
   - Copy updated [madara.template.js](file:///home/zenmi/Projects/manga-dl/backend/app/services/extensions/madara.template.js), [webtoons.js](file:///home/zenmi/Projects/manga-dl/backend/app/services/extensions/webtoons.js), and [weebcentral.js](file:///home/zenmi/Projects/manga-dl/backend/app/services/extensions/weebcentral.js) into `backend/app/services/extensions/`.
   - Register `weebcentral` in `backend/app/services/js_extensions.py`.
   - Prune dead extensions (`azuki.js`, `manhwaget.js`, `manhwamanhua.js`).
3. **Router & Schema Alignment**:
   - Ensure `manga-dl-selfhost/backend/app/api/` includes routers for `comments.py` and `leaderboard.py` if self-host community features are desired.

---

## 7. Priority Matrix & Implementation Roadmap

| Priority | Codebase | Area | Work Item |
|---|---|---|---|
| **P0** | `manga-dl-selfhost` | Docker | Fix missing `./frontend` context in `docker-compose.yml` |
| **P0** | `manga-dl-android` | Sources | Fix `WebtoonsSource.kt` search selector bug |
| **P0** | `manga-dl-linux` | Extensions | Sync `madara.template.js`, `webtoons.js`, and `weebcentral.js` |
| **P0** | `manga-dl-windows` | Extensions | Sync `madara.template.js`, `webtoons.js`, and `weebcentral.js` |
| **P1** | `manga-dl-android` | Sources | Add native `WeebCentralSource.kt` and `MadaraSource.kt` (with AJAX fallback) |
| **P1** | `manga-dl-apple` | Sources | Implement `WeebCentralSource.swift` and expand manga source catalog |
| **P1** | `manga-dl-apple` | Trackers | Implement `ASWebAuthenticationSession` AniList & MAL OAuth flow |
| **P2** | `manga-dl-windows` | UI Parity | Add Leaderboard screen, Comment flyout, and Library density toggles |
| **P2** | `manga-dl-linux` | UI Parity | Add Leaderboard page, Comment drawer, and Library density toggles |
| **P2** | `manga-dl-android` | UI Parity | Add Content Type filter pills (All / Manga / Novels) to Library |
