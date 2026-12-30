# Gamified Learning v1 (Light) — Design Specification

**Project:** ArchTipsBox (`Arch_Project`)  
**Date:** 2026-12-30  
**Status:** Approved for Implementation (Docs & Backlog Locked)  
**Architecture:** Approach A — 3-Table Event Ledger + Computed Unlocks  
**Stack:** Next.js 16 App Router · React 19 · TypeScript · Tailwind v4 · Supabase PostgreSQL · Vitest  
**Extra Infra Cost:** \$0/month (reuses existing Vercel + Supabase + Bunny Stream stack)  
**Linked Backlog:** Issues #81–#90 (Milestones `#9`–`#12`)

---

## 1. Understanding Summary (Light v1)

- **What is being built:** A lightweight, game-like course progression layer inside ArchTipsBox's LMS:
  1. **Chapter Lock / Unlock ("Stage Quests"):** Sequential chapter (`course_modules`) unlocking inside enrolled courses — watch chapter lessons + submit chapter exercise (if attached) + pass short chapter quiz (if attached) to unlock the next chapter immediately.
  2. **Optional Course-to-Course Lock (`prerequisite_course_id`):** Paid courses remain open to start by default, while Admin can optionally link an advanced course (e.g., *Level 2*) to a prerequisite course (e.g., *Level 1*).
  3. **Short Chapter Check Quizzes:** 3–5 simple multiple-choice questions per chapter with instant feedback, unlimited retries, server-side grading, and minimal Admin CRUD in `/admin`.
  4. **Simple XP, Daily Streak & Architecture Career Rank Tracking:** Append-only, server-validated `xp_events` ledger displaying Total XP, Career Rank, progress bar, and UTC+7 Daily Streak on `/dashboard`.
- **Why it exists:** Make learning architectural visualization feel rewarding like progressing through game stages without over-scoping engineering effort or creating weekly admin burden.
- **Who it is for:** Enrolled ArchTipsBox students (chapter progression, quizzes, XP, ranks) and Admin/Instructors (lightweight quiz editor + optional prerequisite selector; full lock bypass).
- **Key constraints:** Zero extra infra cost (\$0/month), server-side validation for answer keys/XP/locks, full desktop + mobile support, zero regressions on Bunny Stream video delivery, Bakong KHQR checkout, or Certificate generation.
- **Explicit non-goals (deferred cleanly to Phases 2–3):** Unlockable Asset Loot, Hotkey Arcade, interactive Skill-Tree graph UI, Portfolio Quest, Public Shareable Badges, and Monthly / 48-Hour Render Jams.

## 2. Assumptions

1. **Backwards compatibility:** Existing enrolled students keep all previously completed `lesson_progress` and `exercise_submissions` — chapters whose requirements are already met automatically evaluate as unlocked.
2. **Deadlock-free rollout:** Chapters with no exercise or no published quiz auto-complete that requirement so Admin can add quizzes gradually without blocking students.
3. **Timezone for streaks:** Daily streaks use `Asia/Phnom_Penh` (UTC+7).
4. **No grading bottleneck:** Submitting a chapter exercise unlocks the next chapter immediately; instructor grading (`exercise_submissions.status = 'graded'`) stays required for Certificates and awards bonus XP (`+60 XP`).
5. **Legacy unassigned lessons:** Any lesson with `module_id = NULL` is treated as part of Chapter 1 so existing courses never lock out students.
6. **Authentication safety on XP:** `app/api/classroom/progress/route.ts` falls back to `body.userId` when unauthenticated — XP awarding strictly requires a verified `user.id` from the Supabase session.

---

## 3. Visual Workflows

### 3.1 Phase 1 Core Loop: Submit-to-Unlock & XP Engine

```mermaid
flowchart TD
    S["Start Unlocked Chapter (Stage N)"] --> W["Watch Chapter Lessons (+20 XP each)"]
    W --> E["Submit Chapter Exercise (+40 XP, if attached)"]
    E --> Q["Take Short Chapter Quiz (3-5 Qs, if attached)"]
    Q --> PASS{"Score >= pass_score_pct?"}

    PASS -->|"No"| RETRY["Show Instant Feedback & Retry"]
    RETRY --> Q

    PASS -->|"Yes"| UNLOCK["Unlock Stage N+1 Immediately"]
    UNLOCK --> XP1["Award Quiz XP (+50 XP, once) & Update UTC+7 Streak"]
    XP1 --> RANK["Update Architecture Career Rank on /dashboard"]

    E -.->|"Async Queue (Does Not Block Student)"| ADMIN["Instructor Grades in /admin"]
    ADMIN --> GRADE{"Status"}
    GRADE -->|"revision_requested"| REV["Student Resubmits"]
    GRADE -->|"graded"| XP2["Award Bonus Grade XP (+60 XP, once)"]
    XP2 --> CERT{"All Lessons Watched & Labs Graded?"}
    CERT -->|"Yes"| ISSUE["Issue Verifiable Certificate + Course Complete XP (+150 XP)"]
```

### 3.2 Future Extension Architecture (Phases 2–3 Plug-Ins)

```mermaid
flowchart LR
    subgraph V1 ["Light v1 (Built Now)"]
        C1["Lessons, Exercises & Quizzes"] --> LEDGER["xp_events Ledger (UNIQUE student, event, source)"]
        C1 --> PROG["Computed Unlocks (progression.ts)"]
    end

    subgraph FUTURE ["Deferred Phases 2-3 (Plug-In Later)"]
        F1["Asset Loot (CDN links)"]
        F2["Hotkey Arcade (Daily-Capped XP)"]
        F3["Skill-Tree Visual Map"]
        F4["Monthly Render Jams"]
        F5["Portfolio Quest & Shareable Badges"]
    end

    PROG --> F1
    PROG --> F3
    F2 --> LEDGER
    F4 --> LEDGER
    F5 --> LEDGER
    LEDGER --> DASH["/dashboard Rank & Streak"]
```

---

## 4. Decision Log

| # | Decision | Alternatives Considered | Why Chosen |
|---|---|---|---|
| D1 | **Phased Light v1 scope** (Unlock Gating + Quizzes + XP/Ranks/Streaks + optional `prerequisite_course_id`) | Build all 7 features at once; Ultra-lean without XP | Cuts initial effort and weekly admin burden while building the reusable XP/progression spine first. |
| D2 | **Submit-to-unlock within courses** (no waiting for manual grading) | Instructor-approved hard gate; quiz-only gate; optional toggle | Eliminates instructor bottlenecks while keeping real homework accountability; grading still gates Certificates and bonus XP. |
| D3 | **Standalone paid courses open + optional `courses.prerequisite_course_id`** | Hard-lock all courses sequentially; no cross-course locks | Protects paying students buying standalone masterclasses while enabling optional *Level 1 → Level 2* chains. |
| D4 | **Approach A: 3-table Event Ledger + Computed Unlocks** | Normalized 6–7 tables + persisted unlocks; columns on existing tables | Prevents answer-key RLS leaks and unlock state drift when Admin reorders modules; keeps DB tiny and extensible. |
| D5 | **Server-only quiz grading & RLS lockdown on `module_quizzes`** | Client-side grading | Prevents students from inspecting `correctIndex` in DevTools/PostgREST. |
| D6 | **Default quiz pass score 80% with unlimited retries** | Hard attempt caps; timed exams | Keeps quizzes light and focused on learning rather than permanently blocking paying students. |
| D7 | **Daily streak timezone: `Asia/Phnom_Penh` (UTC+7)** | UTC; per-user timezone column | Matches ArchTipsBox's primary student audience without extra profile schema. |
| D8 | **Defer 48h Weekly Render Jams, Arcade, Loot, Skill-Tree, Badges** | Launch all in v1 | Avoids empty weekly galleries and large UI scope before v1 completion loops prove engagement. |

---

## 5. Detailed Design

### 5.1 Data Model & RLS (3 Tables + 1 Nullable Column)

Added in a single idempotent migration `supabase/migrations/20261230000000_gamification_v1.sql`:

1. **`public.courses.prerequisite_course_id`** (`UUID NULL REFERENCES public.courses(course_id) ON DELETE SET NULL`, with `CHECK (prerequisite_course_id IS NULL OR prerequisite_course_id <> course_id)`).
2. **`public.module_quizzes`** (1 optional quiz per `course_modules` row):
   - Columns: `quiz_id`, `module_id (UNIQUE FK)`, `title`, `pass_score_pct (default 80)`, `xp_reward (default 50)`, `is_published (default true)`, `questions_json (JSONB)`, `created_at`, `updated_at`.
   - RLS: **Admin/Instructor only** (`public.is_instructor_or_admin(auth.uid())`). Students never read this table directly.
3. **`public.quiz_attempts`**:
   - Columns: `attempt_id`, `quiz_id (FK)`, `student_id (FK)`, `answers_json (JSONB)`, `score_pct`, `passed`, `created_at`.
   - RLS: Students `SELECT` own rows; inserts happen server-side.
4. **`public.xp_events`**:
   - Columns: `event_id`, `student_id (FK)`, `event_type`, `source_id`, `xp_amount (> 0)`, `metadata_json (JSONB)`, `created_at`.
   - Constraint: **`UNIQUE (student_id, event_type, source_id)`** prevents duplicate XP from retries, refreshes, or double-clicks.
   - RLS: Students `SELECT` own rows; writes happen server-side.

### 5.2 Progression & Lock/Unlock Rules (`lib/gamification/progression.ts`)

- Single pure evaluator shared across progression API, video delivery gate, and UI hints.
- Stage 1 (first published module by `order_index`) is unlocked once optional `prerequisite_course_id` is satisfied.
- Stage `N` unlocks immediately when Stage `N-1` completes:
  1. All lessons in Stage `N-1` have `lesson_progress.is_completed = true`.
  2. Any exercise linked to Stage `N-1`'s lessons has at least one row in `exercise_submissions` (any status — no grading wait).
  3. Any published `module_quizzes` row for Stage `N-1` has at least one `quiz_attempts.passed = true`.
- **Enforcement:** `GET /api/lessons/[lessonId]/video` checks `isModuleUnlocked` & `prerequisiteLocked` after verifying enrollment/subscription and before signing Bunny Stream URLs. Locked responses return `403` with `code: 'MODULE_LOCKED' | 'COURSE_PREREQUISITE_LOCKED'` and `missingRequirements`.
- **Bypasses:** `is_preview = true` lessons, `admin`/`instructor` roles, and `NEXT_PUBLIC_BYPASS_EMAILS` test accounts bypass progression locks.

### 5.3 Light Chapter Quiz Flow & Admin CRUD

- **`GET /api/quizzes/[moduleId]`:** Verifies auth + course access + module unlock, strips `correctIndex` and `explanation`, returns questions + student's best attempt summary (`Cache-Control: no-store`).
- **`POST /api/quizzes/[moduleId]/submit`:** Grades server-side, stores row in `quiz_attempts`, awards `+50 XP` (`quiz_passed`, idempotent) on first pass, re-evaluates course progression, and returns `{ scorePct, passed, passScorePct, xpAwarded, nextModuleUnlocked, unlockedModuleId, feedback }`.
- **`GET / PUT / DELETE /api/admin/quizzes`:** Uses existing `requireAdmin()` + `serviceClient()` pattern from `app/api/admin/modules/route.ts`. Validates 1–10 questions, 2–4 options per question, valid `correctIndex`, `pass_score_pct` 1–100, and `xp_reward` 0–500.
- **UI:** `ChapterQuizCard` sits below the exercise inside `app/courses/[slug]/[lessonId]/page.tsx`; `ModuleQuizModal` opens from a **Quiz** button on each module card inside `app/admin/courses/[courseId]/edit/page.tsx`, alongside the optional **Prerequisite Course** dropdown (protected by `wouldCreatePrerequisiteCycle`).

### 5.4 XP Economy, Career Ranks & Daily Streaks

| Event Type | Source ID | XP Awarded | Idempotency |
|---|---|---:|---|
| `lesson_completed` | `lesson_id` | `+20 XP` | Once per lesson |
| `exercise_submitted` | `exercise_id` | `+40 XP` | Once per exercise |
| `quiz_passed` | `module_id` | `+50 XP` | Once per chapter quiz |
| `exercise_graded` | `exercise_id` | `+60 XP` | Once per graded lab |
| `course_completed` | `course_id` | `+150 XP` | Once per course |

**Architecture Career Ranks:**
1. **Apprentice** — `0 XP`
2. **Junior Visualizer** — `150 XP`
3. **3D Artist** — `400 XP`
4. **Senior ArchViz Artist** — `800 XP`
5. **Studio Director** — `1,500 XP`

**Daily Streaks:** Calculated from distinct `Asia/Phnom_Penh` (UTC+7) calendar days in `xp_events.created_at`. Active if the student earned XP today or yesterday (giving a natural grace window until end of today).

---

## 6. Edge Cases & Testing Strategy

- **Existing students:** Previously completed lessons/exercises unlock subsequent chapters automatically with zero manual migration.
- **Chapter without quiz or exercise:** Auto-satisfies that step; zero dead ends.
- **Duplicate/replayed requests:** `UNIQUE (student_id, event_type, source_id)` returns `awarded: false` safely.
- **Circular prerequisites (`A → B → A`):** Rejected by `wouldCreatePrerequisiteCycle()` before saving.
- **Locked direct URL access:** Classroom handles `403 MODULE_LOCKED` / `COURSE_PREREQUISITE_LOCKED` gracefully with checklist & link back.
- **Testing:** Pure Vitest unit tests (`tests/unit/gamification-*.test.ts`) for ranks, streaks, progression, idempotent XP, video lock gate, quiz grading/stripping, and prerequisite cycle detection, plus `pnpm typecheck && pnpm lint && pnpm build` and manual staging QA.

---

## 7. Implementation Backlog (Issues #81–#90)

| Issue | Milestone | Title |
|---|---|---|
| **#81** | Phase 1: Schema & Core Engine | Gamification 01: Add Database Schema & RLS for Quizzes, Attempts, XP Ledger, and Prerequisite Course |
| **#82** | Phase 1: Schema & Core Engine | Gamification 02: Implement Gamification Types, Career Ranks & Pure Progression Rules |
| **#83** | Phase 2: Quiz & Progression APIs | Gamification 03: Implement Idempotent XP Service, Summary API & Course Progress Hooks |
| **#84** | Phase 2: Quiz & Progression APIs | Gamification 04: Enforce Server-Side Chapter & Course Prerequisite Locks on Video Delivery |
| **#85** | Phase 2: Quiz & Progression APIs | Gamification 05: Implement Student Chapter Quiz APIs (GET & Server-Graded Submit) |
| **#86** | Phase 2: Quiz & Progression APIs | Gamification 06: Implement Admin Quiz CRUD API & Prerequisite Course Support |
| **#87** | Phase 3: Classroom, Admin & Dashboard UI | Gamification 07: Build Classroom Lock/Unlock Sidebar, Stage Quest Checklist & Chapter Quiz UI |
| **#88** | Phase 3: Classroom, Admin & Dashboard UI | Gamification 08: Build Admin Module Quiz Modal & Prerequisite Course Selector |
| **#89** | Phase 3: Classroom, Admin & Dashboard UI | Gamification 09: Add XP, Daily Streak & Architecture Career Rank Panel to Student Dashboard |
| **#90** | Phase 4: Testing, Security & Docs | Gamification 10: Gamification QA, Security Audit, Regression Suite & Documentation |
