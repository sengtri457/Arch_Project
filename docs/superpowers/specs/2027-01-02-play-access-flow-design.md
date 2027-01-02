# Play Access Flow Hardening — Design Specification

**Project:** ArchTipsBox (`Arch_Project`)  
**Date:** 2027-01-02  
**Status:** Draft for Review (Ready to Adjust Before Implementation)  
**Target Branch:** `development`  
**Architecture:** Approach A — Live Entitlement + Chapter Gate (Zero DB Migrations)  
**Stack:** Next.js 16 App Router · React 19 · TypeScript strict · Tailwind v4 · Supabase PostgreSQL · Vitest  
**Extra Infra Cost:** \$0/month

---

## 1. Understanding Summary

- **What is being changed:** Tighten the Play flow so **all Play tabs** (`/play`, `/skill-tree`, `/arcade`, `/jams`, `/jams/[jamId]`, `/quest`) and their backing APIs unlock globally only after a student finishes all lessons in at least **1 chapter** of a **purchased/enrolled course** (direct active `course_enrollments` or unexpired active `user_subscriptions` meeting the course's `required_plan_id` / fallback slug plan).
- **Why it exists:** Prevent visitors and non-enrolled users (including anyone who only watched free preview lessons or whose subscription expired) from accessing or playing in any Play tab before buying a course and finishing a chapter's lessons.
- **Who it is for:** Enrolled ArchTipsBox students (subject to the chapter lock), visitors and non-enrolled users (blocked from Play tabs and directed to sign in or browse/buy courses), and staff (`admin` / `instructor`) or `NEXT_PUBLIC_BYPASS_EMAILS` accounts (bypass the lock as today).
- **Entry points & notices:** Hide `JamBanner` on public `/student-work` and on `/dashboard` while Play is locked; keep `Play` and `Skill tree` links visible with lock indicators in the Dashboard and Learning Path (never in the public site header); keep course-level **Asset Loot** (`LootVault`) working inside enrolled courses' Learning Path (`/courses/[slug]/modules`).
- **Migration rule:** Enforce strictly right away via live calculation from active course access + `lesson_progress` — no grandfathering and no database schema migration required.
- **Explicit non-goals:** No per-chapter Play unlocking, no quiz/exercise requirement to unlock Play, no changes to public shareable links (`/portfolio/[handle]`, `/badges/[shareId]`), and no changes to video, checkout, or certificate gating.

---

## 2. Non-Functional Requirements & Assumptions

### Non-Functional Requirements
- **Security (hard requirement):** Enforcement happens **server-side** on every Play API route (not just hidden in the UI). Active course entitlement (`course_enrollments` or unexpired `user_subscriptions`) is verified together with completed lessons in a published chapter so free preview lessons or expired plans cannot bypass the lock.
- **Performance *(assumption)*:** Play access checks stay lightweight (parallel indexed Supabase queries in `getPlayAccess`, cached on the client via TanStack React Query under `queryKeys.gamification.playAccess` and invalidated whenever a lesson is completed) with no noticeable delay on dashboard or classroom loads.
- **Scale *(assumption)*:** Designed for the current ArchTipsBox LMS traffic profile (hundreds to low thousands of students, tens of courses/chapters); live server-side calculation fits comfortably within Vercel serverless limits.
- **Reliability *(assumption)*:** Fail closed — if entitlement or chapter progress cannot be verified, treat Play as locked rather than accidentally opening it.
- **Maintenance *(assumption)*:** Keep Play access logic centralized in `lib/gamification/server-access.ts`, `lib/gamification/play-access.ts`, and `lib/gamification/play-server.ts`; keep sitemap (`app/sitemap.ts`), chatbot copy (`lib/chatbot/site-info-service.ts`), and `AGENTS.md` aligned with the new rule; verify all rules with Vitest (`pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build` green).

### Assumptions
1. Admin, instructor, and `NEXT_PUBLIC_BYPASS_EMAILS` accounts continue to bypass the Play lock.
2. Publicly shared portfolios (`/portfolio/[handle]`) and badge links (`/badges/[shareId]`) remain publicly viewable even if the student's subscription later expires (admins can still hide them via Admin > Portfolios).
3. Courses without published `course_modules` continue to count as a single chapter (all lessons in that course must be completed), matching existing `hasFinishedChapter` behavior.
4. `app/sitemap.ts` (`/skill-tree`) and chatbot site info (`lib/chatbot/site-info-service.ts`) will be updated so they no longer advertise Skill Tree or Render Jams as open to everyone.

---

## 3. Design Approaches Explored

| Approach | Summary | Complexity | Extensibility | Risk | Maintenance |
|---|---|---|---|---|---|
| **A. Live Server-Side Entitlement + Chapter Gate *(Recommended)*** | Extend `getPlayAccess()` in `lib/gamification/play-server.ts` using shared entitlement helpers from `lib/gamification/server-access.ts`, require `requirePlayUser()` on all Play APIs (with a course-entitlement split on `/api/skill-tree?courseId=...` for `LootVault`), remove `alwaysOpen` / `open: true`, and hide `JamBanner` unless unlocked. | Low | High — single helper easily supports future Play tabs or rule tweaks | Low — zero DB migration, always reflects current enrollment, subscription expiry, and chapter edits | Low — reuses existing `server-access.ts` and `play-access.ts` patterns |
| **B. Persisted `play_unlocked_at` Table/Column (DB Migration)** | Add a Supabase column/table storing unlock timestamps; set on lesson completion and revoke on expiry. | Medium–High | Medium | High — state drifts when subscriptions expire, enrollments are revoked, or admins add/reorder lessons | High — requires backfill SQL, triggers/webhooks, and reconciliation jobs |
| **C. Next.js Edge Middleware Gate** | Redirect locked requests to Play routes inside `middleware.ts`. | Medium | Low — does not cover API security by itself | High — middleware should not execute multi-table service-role joins on every navigation; APIs still need direct checks | Medium — duplicates lock logic across Edge and Node runtimes |

**Why Approach A was chosen:** It enforces the exact rule strictly and immediately with **zero database migrations**, **zero stale-state drift**, and a single source of truth shared across pages, UI gates, and API routes.

---

## 4. Detailed Design

### 4.1 Access Control Flow

```mermaid
flowchart TD
    REQ["Request to Play Page or API"] --> AUTH{"Authenticated user?"}
    AUTH -->|"No"| DENY401["Lock UI (Sign in) / API 401"]
    AUTH -->|"Yes"| BYPASS{"Bypass email or staff role?"}
    BYPASS -->|"Yes"| ALLOW["Unlocked (allow request)"]
    BYPASS -->|"No"| FETCH["Parallel fetch: course_enrollments (active), user_subscriptions (active), lesson_progress"]
    FETCH --> ENT["Compute accessible courseIds (direct enrollment or unexpired plan >= required_plan_id)"]
    ENT --> HAS_COURSE{"Any accessible course?"}
    HAS_COURSE -->|"No"| DENY_NO_COURSE["Locked: hasCourseAccess=false, continueHref='/courses' / API 403"]
    HAS_COURSE -->|"Yes"| FILTER["Keep only completed lesson_progress rows in accessible courseIds"]
    FILTER --> CHECK_CH{"hasFinishedChapter() for any accessible course?"}
    CHECK_CH -->|"Yes"| ALLOW
    CHECK_CH -->|"No"| DENY_CH["Locked: hasCourseAccess=true, continueHref='/courses/[slug]/modules' / API 403"]
```

### 4.2 Route & API Access Matrix

| Route / Endpoint | Previous Behavior | New Behavior |
|---|---|---|
| `/play` | `PlayGate` (`getPlayAccess`, no entitlement check) | `PlayGate` (entitlement + 1 finished chapter) |
| `/skill-tree` | `alwaysOpen` (`open: true`) | `PlayGate` (entitlement + 1 finished chapter) |
| `/arcade` | `PlayGate` (`getPlayAccess`, no entitlement check) | `PlayGate` (entitlement + 1 finished chapter) |
| `/jams` | `alwaysOpen` (`open: true`) | `PlayGate` (entitlement + 1 finished chapter) |
| `/jams/[jamId]` | `alwaysOpen` (submit locked only) | `PlayGate` (entitlement + 1 finished chapter) |
| `/quest` | `PlayGate` (`getPlayAccess`, no entitlement check) | `PlayGate` (entitlement + 1 finished chapter) |
| `/portfolio/[handle]` | Public share link | Public share link (unchanged) |
| `/badges/[shareId]` | Public share link | Public share link (unchanged) |
| `GET /api/play-access` | `requireUser()` -> `{ unlocked, continueHref }` | `requireUser()` -> `{ unlocked, hasCourseAccess, continueHref }` (entitlement-aware) |
| `GET/POST /api/arcade` | `requirePlayUser()` | `requirePlayUser()` (now entitlement-aware) |
| `GET/PUT/POST/DELETE /api/portfolio` | `requirePlayUser()` | `requirePlayUser()` (now entitlement-aware) |
| `GET /api/badges` | `requireUser()` | `requirePlayUser()` |
| `GET /api/jams` | `requireUser()` | `requirePlayUser()` |
| `GET/POST /api/jams/[jamId]` | `requireUser()` for GET & `vote`; `assertPlayUnlocked` for `submit` | `requirePlayUser()` for GET, `vote`, AND `submit` |
| `GET /api/jams/current` | Public `getSession()` + `Cache-Control: s-maxage=60` | `requirePlayUser()` + `Cache-Control: no-store` |
| `GET /api/skill-tree` (no `courseId`) | Public `getSession()` | `requirePlayUser()` |
| `GET /api/skill-tree?courseId=<uuid>` | Public `getSession()` | `requireUser()` + `checkStudentCourseEntitlement()` (`403` if `!hasAccess`), preserving `<LootVault>` inside enrolled courses before Chapter 1 finishes |
| `GET /api/loot/[lootId]` | `requireUser()` + course access + chapter completion | Unchanged |

### 4.3 UI & Navigation Behavior

- **`components/play/play-config.ts`:** Remove `open?: boolean` and `open: true` from all entries in `PLAY_PAGES`.
- **`components/play/play-ui.tsx`:** Remove the `alwaysOpen` prop; always wrap page content in `<PlayGate>` and render a `<Lock>` icon on every Play nav tab while `!unlocked && !isLoading`.
- **`components/play/play-gate.tsx`:** Remove the dead-end `"See the skill tree"` secondary button. Update copy to explain enrolling in a course and completing all lessons in one chapter. Show primary CTA based on state:
  - Logged out -> `"Sign in"` (`/login`)
  - Signed in with active course access (`hasCourseAccess === true`) -> `"Go to my course"` (`continueHref`)
  - Signed in without active course access (`hasCourseAccess === false`) -> `"Browse courses"` (`/courses`)
- **`components/play/use-play-access.ts`:** Expose `hasCourseAccess` alongside `user`, `unlocked`, `continueHref`, `isLoading`, `error`.
- **`components/play/play-cards.tsx`:** Remove `!page.open` so all 4 Play cards on the dashboard render the locked state while `!unlocked && !isLoading`.
- **`components/dashboard/dashboard-rail.tsx`:** Render `<Lock>` on both `/play` and `/skill-tree` when `playLocked` is true.
- **`components/play/jams.tsx`:** Remove the now-redundant locked-submit `Notice` branch and unused `usePlayAccess` import in `JamDetail` (protected by `PlayGate` + server `requirePlayUser()`).
- **`components/play/jam-notice.tsx` & `app/student-work/page.tsx`:** Remove `<JamBanner />` from `/student-work`. In `useJamNotice()`, call `usePlayAccess()`, pass `enabled: unlocked` to `useQuery`, and return `null` when `!unlocked` so `/dashboard` hides the banner and skips calling `/api/jams/current` while locked.
- **`components/play/skill-tree.tsx` & `components/gamification/learning-path/LearningPathShell.tsx`:** Add `enabled = true` to `useSkillTree` and `LootVault`; pass `enabled={hasAccess}` in `LearningPathShell` so un-enrolled visitors viewing a course preview never trigger a `401`/`403` fetch for LootVault.
- **`app/sitemap.ts`:** Remove `/skill-tree` from `staticRoutes`.
- **`lib/chatbot/site-info-service.ts` & `AGENTS.md`:** Update the Play Hub description so it reflects that all Play tabs require active course access + 1 finished chapter (no longer stating Skill Tree or jam voting are open to everyone).

### 4.4 Error Handling & Edge Cases

- **Free preview lessons (`is_preview = true`) completed without owning the course:** Filtered out because the course is not in `accessibleCourseIds`. Play stays locked, and `continueHref` stays `"/courses"` (never pointing into the previewed unowned course).
- **Expired subscription (`current_period_end <= now`) or insufficient plan tier (`plan_id < required_plan_id`):** Course is excluded from `accessibleCourseIds` using the same `getFallbackRequiredPlanId` mapping as `checkStudentCourseEntitlement`.
- **Course with `required_plan_id = null` and no fallback mapping:** Accessible only via an active `course_enrollments` row (matches `checkStudentCourseEntitlement`).
- **Course without published `course_modules`:** Continues to count as 1 chapter (all lessons in that course must be completed), only if the student has active access to that course.
- **Unpublished/draft `course_modules`:** Skipped by `hasFinishedChapter` so draft lessons cannot unlock Play.
- **Client cache freshness:** `queryKeys.gamification.playAccess` lives under the `["gamification"]` query key prefix, so completing a lesson refreshes Play unlock state immediately.
- **Fail-closed on DB errors:** All Supabase queries go through `check(...)`, throwing `ApiError(500|503)` rather than defaulting to unlocked.

### 4.5 Testing Strategy

- **Unit tests (Vitest):**
  - `tests/unit/gamification-play-access.test.ts`: Test `hasPlanAccessToCourse`, `filterAccessibleCourseIds`, and `getPlayAccess` for free preview lessons, expired subscriptions, valid subscriptions (explicit `required_plan_id` and fallback slug map), direct enrollments, `hasCourseAccess` + `continueHref`, staff bypass, and bypass emails.
  - `tests/unit/jam-voting.test.ts`: Update to expect `403` for locked users (even registered users with no course/chapter) on `GET`, `vote`, and `submit`, and `200` once enrolled + 1 chapter finished.
  - `tests/unit/jam-notice.test.ts`: Update `GET /api/jams/current` tests to expect `401` when logged out, `403` when locked, and `200` with `Cache-Control: no-store` when unlocked.
  - `tests/unit/play-apis-lock.test.ts`: New route tests confirming `401`/`403` on `/api/jams` and `/api/badges` when unauthenticated or locked.
  - `tests/unit/skill-tree-access.test.ts`: New route tests confirming full `/api/skill-tree` enforces `requirePlayUser()`, while `/api/skill-tree?courseId=<uuid>` allows enrolled students (`200`) and rejects non-enrolled users (`403`) and unauthenticated callers (`401`).
- **Full verification gate before merging implementation:** `pnpm typecheck && pnpm lint && pnpm test && pnpm build`.

---

## 5. Decision Log

| # | Decision | Alternatives Considered | Why Chosen |
|---|---|---|---|
| D1 | **Global unlock after finishing 1 chapter in an accessible course** | Per-chapter Play unlocks; progressive tab-by-tab unlocks; full-course lock | Matches existing Play architecture while closing the purchase/entitlement gap with minimal friction for paying students. |
| D2 | **Lock ALL Play tabs (`/play`, `/skill-tree`, `/arcade`, `/jams`, `/quest`)**; keep `/portfolio/*` and `/badges/*` public | Leave Skill Tree open as preview; keep current split (Skill Tree + Jam viewing/voting open) | Directly satisfies the requirement that Play tabs are unavailable until a student buys a course and finishes a chapter; preserves shared links already sent externally. |
| D3 | **Lessons-only completion + active enrollment or unexpired subscription** | Require lessons + exercises + quiz; direct enrollment only (exclude subscriptions) | Keeps Play accessible to active subscribers and avoids blocking students on manual lab grading or optional quizzes. |
| D4 | **Strict live enforcement immediately, zero DB migration, no grandfathering** | Grandfather past Play users with migration; persist `play_unlocked_at` column | Prevents stale unlock state on subscription expiry or chapter edits, keeps rollout simple and bug-free with \$0 schema risk. |
| D5 | **Hide `JamBanner` on `/student-work` and locked `/dashboard`; keep `Play` & `Skill tree` links with lock icons in Dashboard/Learning Path; keep `LootVault` in enrolled courses** | Keep `JamBanner` as teaser; hide all Play links completely | Avoids advertising locked jams to visitors while letting students discover Play unlocks and access their enrolled course's Asset Loot. |
| D6 | **Split `/api/skill-tree` contract (full tree = `requirePlayUser`, `?courseId=` = `requireUser` + course entitlement)** | Lock `?courseId=` behind `requirePlayUser` too | Keeps `<LootVault>` inside enrolled courses' Learning Path working seamlessly even before Chapter 1 finishes, without exposing the full Skill Tree to non-enrolled or locked users. |
