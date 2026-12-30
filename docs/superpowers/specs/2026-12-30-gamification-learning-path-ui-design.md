# ArchTipsBox 3-Column Gamified Learning Path UI Design

**Date:** 2026-12-30
**Route:** `/courses/[slug]/modules`
**Scope:** Pure frontend UI upgrade using existing Gamification v1 APIs (zero database or backend changes)

## Understanding Summary

- **Goal:** Replace the 2-column card grid on `/courses/[slug]/modules` with a 3-column Duolingo-inspired S-curve Learning Path adapted to ArchTipsBox's Dark Studio aesthetic (`#060010` / `#141414` / `#9ACD32`).
- **Why:** Turn course progression into a clear visual stage map showing cleared stages, the active next step, locked requirements, daily XP, and Architecture Career Rank.
- **Audience:** Enrolled ArchTipsBox students navigating curriculum stages, with read-only preview and enrollment prompts for guests or unenrolled visitors.
- **Non-goals:** No changes to `/dashboard` or classroom video/quiz logic (only two HTML scroll anchors added to `app/courses/[slug]/modules/[moduleId]/page.tsx`). No new DB tables, leaderboards, gems, shop, daily watch-minute deltas, or custom mascot illustrations.

## Decision Log

| Decision | Chosen Option | Alternatives Considered | Rationale |
|---|---|---|---|
| Placement | Replace `/courses/[slug]/modules` grid, keep `/dashboard` as multi-course overview | Replace `/dashboard`; add new `/learn/[slug]` route | Course modules page is already the per-course entry point; avoids duplicating routes or cluttering the multi-course dashboard. |
| Visual theme | Dark Studio (`#060010` / `#090612` / `#9ACD32`) with tactile 3D node depth and Lucide icons | Light mode clone; custom mascots | Matches existing ArchTipsBox identity without jarring theme switches or placeholder clip art. |
| Backend scope | Pure frontend using Gamification v1 hooks (`useCourseProgression`, `useGamificationSummary`, `useClassroomProgress`, `useEnrolledCourses`, `useClassroomAccess`) | Add opt-in weekly leaderboard & daily watch-minute tables | Delivers immediate value with zero schema risk; omits dead `Shop` / `Leaderboards` links. |
| Node granularity | Per-lesson + Studio Lab + Chapter Quiz + Stage Trophy nodes with click popover | Instant navigation; module-only nodes | Gives crisp Duolingo-style interaction revealing title, duration, XP reward, and lock reasons before entering the classroom. |
| Desktop shell | Dedicated 3-column app shell with `data-sticky-layout`, left rail nav, right sticky stats rail, compact footer links, and mobile bottom bar | Keep global top navbar and bottom footer | Maximizes focus and mirrors the reference 3-column rhythm while keeping every link verified and real. |

## Architecture

- **`lib/gamification/learning-path.ts`:** Pure functions (`buildLearningPathUnits`, `computeTodayXpInPhnomPenh`, `buildDailyAndStageQuests`) producing deterministic S-curve offsets (`[-72, 72]`, milestones centered at `0`), single active `current` node selection, lock reasons, deep-link URLs, and 3 real quests.
- **`components/gamification/learning-path/LearningPathLeftRail.tsx`:** Sticky desktop left rail and fixed mobile bottom nav with 5 real routes (`LEARN`, `COURSE INFO`, `DASHBOARD`, `COURSES`, `ACCOUNT` / `SIGN IN`).
- **`components/gamification/learning-path/PathNodePopover.tsx`:** Accessible click popover with node metadata, XP pill, contextual 3D action CTA or lock reason + jump link, Escape and outside-click dismissal.
- **`components/gamification/learning-path/LearningPathCanvas.tsx`:** Unit banners (Active lime, Completed dark emerald, Upcoming/Locked recessed dark), curved SVG connector spine, tactile circular/crest nodes, and anchored popovers.
- **`components/gamification/learning-path/LearningPathRightRail.tsx`:** Sticky right rail (top course switcher / streak / XP / rank strip, Architecture Career Rank card, Daily & Stage Quests card, real footer links) plus compact collapsible strip for `< xl` viewports.
- **`components/gamification/learning-path/LearningPathShell.tsx`:** Client orchestrator wired to existing React Query hooks, sticky center header, prerequisite/completion banners, and scroll-to-top button.

## Non-Functional Requirements

- **Performance:** Server-rendered course metadata and modules; client progression hydrates via React Query with reserved skeleton dimensions. Animations use GPU `transform`/`opacity` only and respect `prefers-reduced-motion`.
- **Security:** Client UI never bypasses server locks or exposes `correctIndex`, server secrets, or raw video URLs.
- **Accessibility & Responsive:** WCAG AA contrast (`>= 4.5:1`), `>= 44x44px` tap targets, visible keyboard focus rings, zero horizontal overflow from `375px` up, and `data-sticky-layout` on `<main>` so `body` uses `overflow-x: clip`.
- **Reliability:** Graceful skeletons and inline retry UI when gamification queries are loading or fail; fallback preview mode for guests and unenrolled visitors.
