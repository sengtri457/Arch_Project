# Play Access Flow Hardening Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Enforce course entitlement plus 1 finished chapter across all Play tabs (`/play`, `/skill-tree`, `/arcade`, `/jams`, `/quest`) and their backing APIs while keeping public share links and enrolled-course Asset Loot working.

**Architecture:** Reuse a single server-side entitlement check (`course_enrollments` active + unexpired `user_subscriptions` against `required_plan_id`/fallback slug map) inside `getPlayAccess()`, gate all Play API routes with `requirePlayUser()` (with a course-entitlement branch for `/api/skill-tree?courseId=...` used by `LootVault`), remove `alwaysOpen`/`open: true` from Play pages/UI, and hide `JamBanner` for visitors and locked students. Zero database migrations required.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript strict, TanStack React Query, Supabase JS (service role on server), Vitest.

**Design Spec:** [2027-01-02-play-access-flow-design.md](../superpowers/specs/2027-01-02-play-access-flow-design.md)

---

### Task 1: Entitlement-Aware Play Access Core

**Files:**
- Modify: `lib/gamification/server-access.ts:60-146`
- Modify: `lib/gamification/play-access.ts:13-44`
- Modify: `lib/gamification/play-server.ts:65-119`
- Test: `tests/unit/gamification-play-access.test.ts`

**Step 1: Write the failing tests**

Update `tests/unit/gamification-play-access.test.ts` to cover:
- `hasPlanAccessToCourse` (explicit `required_plan_id`, fallback slug map, expired subscription, insufficient tier, null plan with no fallback).
- `filterAccessibleCourseIds` (keeps only courses with direct enrollment or valid subscription).
- `getPlayAccess` returning `hasCourseAccess` and entitlement-safe `continueHref`:
  - Free preview lesson completed without enrollment -> `{ unlocked: false, hasCourseAccess: false, continueHref: "/courses" }`.
  - Expired subscription with completed chapter -> `{ unlocked: false, hasCourseAccess: false, continueHref: "/courses" }`.
  - Active enrollment with incomplete chapter -> `{ unlocked: false, hasCourseAccess: true, continueHref: "/courses/d5-masterclass/modules" }`.
  - Active enrollment with 1 finished chapter -> `{ unlocked: true, hasCourseAccess: true, continueHref: "/courses" }`.
  - Active unexpired subscription meeting `required_plan_id` with 1 finished chapter -> `{ unlocked: true, hasCourseAccess: true, continueHref: "/courses" }`.
  - Staff role (`instructor`/`admin`) and `NEXT_PUBLIC_BYPASS_EMAILS` -> `{ unlocked: true, hasCourseAccess: true, continueHref: "/courses" }`.

```ts
import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }))

import { filterAccessibleCourseIds, hasFinishedChapter } from "@/lib/gamification/play-access"
import { getPlayAccess } from "@/lib/gamification/play-server"
import { hasPlanAccessToCourse } from "@/lib/gamification/server-access"

const chapters = [
  { module_id: "m2", course_id: "c1", order_index: 2 },
  { module_id: "m1", course_id: "c1", order_index: 1 },
]
const lessons = [
  { lesson_id: "l0", course_id: "c1", module_id: null },
  { lesson_id: "l1", course_id: "c1", module_id: "m1" },
  { lesson_id: "l2", course_id: "c1", module_id: "m2" },
  { lesson_id: "l3", course_id: "c1", module_id: "draft" },
]
const FUTURE = new Date(Date.now() + 86_400_000).toISOString()
const PAST = new Date(Date.now() - 86_400_000).toISOString()

describe("hasPlanAccessToCourse", () => {
  it("checks explicit or fallback required_plan_id against an unexpired active subscription", () => {
    const activeTier2 = { plan_id: 2, current_period_end: FUTURE }
    const expiredTier3 = { plan_id: 3, current_period_end: PAST }
    expect(hasPlanAccessToCourse({ slug: "d5-masterclass", required_plan_id: null }, activeTier2)).toBe(true)
    expect(hasPlanAccessToCourse({ slug: "photoshop-masterclass", required_plan_id: null }, activeTier2)).toBe(false)
    expect(hasPlanAccessToCourse({ slug: "custom-course", required_plan_id: 2 }, activeTier2)).toBe(true)
    expect(hasPlanAccessToCourse({ slug: "custom-course", required_plan_id: null }, activeTier2)).toBe(false)
    expect(hasPlanAccessToCourse({ slug: "d5-masterclass", required_plan_id: 2 }, expiredTier3)).toBe(false)
    expect(hasPlanAccessToCourse({ slug: "d5-masterclass", required_plan_id: 2 }, null)).toBe(false)
  })
})

describe("filterAccessibleCourseIds", () => {
  it("returns courses unlocked by direct enrollment or valid subscription", () => {
    const courses = [
      { course_id: "c1", slug: "d5-masterclass", required_plan_id: 2 },
      { course_id: "c2", slug: "photoshop-masterclass", required_plan_id: 3 },
      { course_id: "c3", slug: "special-course", required_plan_id: null },
    ]
    const ids = filterAccessibleCourseIds(courses, new Set(["c3"]), { plan_id: 2, current_period_end: FUTURE })
    expect([...ids]).toEqual(["c1", "c3"])
  })
})

describe("hasFinishedChapter", () => {
  it("needs every lesson of one chapter, in any order", () => {
    expect(hasFinishedChapter(chapters, lessons, new Set())).toBe(false)
    expect(hasFinishedChapter(chapters, lessons, new Set(["l1"]))).toBe(false)
    expect(hasFinishedChapter(chapters, lessons, new Set(["l0", "l1"]))).toBe(true)
    expect(hasFinishedChapter(chapters, lessons, new Set(["l2"]))).toBe(true)
  })

  it("ignores draft chapters and chapters without lessons", () => {
    expect(hasFinishedChapter(chapters, lessons, new Set(["l3"]))).toBe(false)
    expect(hasFinishedChapter(chapters, [], new Set(["l1"]))).toBe(false)
  })

  it("treats a course without chapters as one chapter", () => {
    const plain = [
      { lesson_id: "a", course_id: "c2", module_id: null },
      { lesson_id: "b", course_id: "c2", module_id: null },
    ]
    expect(hasFinishedChapter([], plain, new Set(["a"]))).toBe(false)
    expect(hasFinishedChapter([], plain, new Set(["a", "b"]))).toBe(true)
  })
})

function fakeService(tables: Record<string, unknown>) {
  return {
    from: (table: string) => {
      const query: any = { then: (resolve: any) => resolve({ data: tables[table] ?? null, error: null }) }
      for (const method of ["select", "eq", "in", "order", "limit", "maybeSingle"]) query[method] = () => query
      return query
    },
  } as any
}
const student = { id: "u1", email: "student@example.com" } as any

describe("getPlayAccess", () => {
  beforeEach(() => vi.stubEnv("NEXT_PUBLIC_BYPASS_EMAILS", "boss@example.com"))

  it("ignores completed free preview lessons when the student has no course access", async () => {
    const service = fakeService({
      profiles: { role: "student" },
      course_enrollments: [],
      user_subscriptions: null,
      lesson_progress: [{ lesson_id: "l2", course_id: "c1", is_completed: true }],
      course_modules: chapters,
      lessons,
      courses: [{ course_id: "c1", slug: "d5-masterclass", required_plan_id: 2 }],
    })
    expect(await getPlayAccess(service, student)).toEqual({
      unlocked: false,
      hasCourseAccess: false,
      continueHref: "/courses",
    })
  })

  it("locks a student with an expired subscription even if a chapter is finished", async () => {
    const service = fakeService({
      profiles: { role: "student" },
      course_enrollments: [],
      user_subscriptions: { plan_id: 3, current_period_end: PAST },
      lesson_progress: [{ lesson_id: "l2", course_id: "c1", is_completed: true }],
      course_modules: chapters,
      lessons,
      courses: [{ course_id: "c1", slug: "d5-masterclass", required_plan_id: 2 }],
    })
    expect(await getPlayAccess(service, student)).toEqual({
      unlocked: false,
      hasCourseAccess: false,
      continueHref: "/courses",
    })
  })

  it("locks an enrolled student without a finished chapter and points to their course", async () => {
    const service = fakeService({
      profiles: { role: "student" },
      course_enrollments: [{ course_id: "c1" }],
      user_subscriptions: null,
      lesson_progress: [{ lesson_id: "l1", course_id: "c1", is_completed: true }],
      course_modules: chapters,
      lessons,
      courses: { course_id: "c1", slug: "d5-masterclass", required_plan_id: 2 },
    })
    expect(await getPlayAccess(service, student)).toEqual({
      unlocked: false,
      hasCourseAccess: true,
      continueHref: "/courses/d5-masterclass/modules",
    })
  })

  it("opens after one finished chapter in an enrolled or subscribed course, and for staff/bypass", async () => {
    const enrolled = fakeService({
      profiles: { role: "student" },
      course_enrollments: [{ course_id: "c1" }],
      user_subscriptions: null,
      lesson_progress: [{ lesson_id: "l2", course_id: "c1", is_completed: true }],
      course_modules: chapters,
      lessons,
    })
    const subscribed = fakeService({
      profiles: { role: "student" },
      course_enrollments: [],
      user_subscriptions: { plan_id: 2, current_period_end: FUTURE },
      courses: [{ course_id: "c1", slug: "d5-masterclass", required_plan_id: 2 }],
      lesson_progress: [{ lesson_id: "l2", course_id: "c1", is_completed: true }],
      course_modules: chapters,
      lessons,
    })
    expect(await getPlayAccess(enrolled, student)).toEqual({ unlocked: true, hasCourseAccess: true, continueHref: "/courses" })
    expect(await getPlayAccess(subscribed, student)).toEqual({ unlocked: true, hasCourseAccess: true, continueHref: "/courses" })
    expect(await getPlayAccess(fakeService({ profiles: { role: "instructor" } }), student)).toEqual({
      unlocked: true,
      hasCourseAccess: true,
      continueHref: "/courses",
    })
    expect(await getPlayAccess(fakeService({}), { ...student, email: "boss@example.com" })).toEqual({
      unlocked: true,
      hasCourseAccess: true,
      continueHref: "/courses",
    })
  })
})
```

**Step 2: Run test to verify it fails**

Run: `pnpm test tests/unit/gamification-play-access.test.ts`  
Expected: FAIL (`filterAccessibleCourseIds` and `hasPlanAccessToCourse` are not exported, and `getPlayAccess` does not check entitlement or return `hasCourseAccess`).

**Step 3: Implement minimal changes**

1. In `lib/gamification/server-access.ts`, export `getFallbackRequiredPlanId` and add `ActiveSubscriptionSummary` + `hasPlanAccessToCourse`, reusing it inside `checkStudentCourseEntitlement`:

```ts
export interface ActiveSubscriptionSummary {
  plan_id: number
  current_period_end: string | null
}

export function getFallbackRequiredPlanId(slug?: string | null): number | null {
  if (slug === 'photoshop-masterclass') return 3
  if (slug && ['d5-masterclass', 'enscape-masterclass', 'indesign-masterclass'].includes(slug)) {
    return 2
  }
  return null
}

export function hasPlanAccessToCourse(
  course: { slug: string; required_plan_id: number | null },
  subscription: ActiveSubscriptionSummary | null | undefined,
  now = new Date()
): boolean {
  const requiredPlanId = course.required_plan_id ?? getFallbackRequiredPlanId(course.slug)
  if (requiredPlanId === null || requiredPlanId === undefined || !subscription) return false
  const isUnexpired = Boolean(
    subscription.current_period_end && new Date(subscription.current_period_end) > now
  )
  return isUnexpired && subscription.plan_id >= requiredPlanId
}
```

2. In `lib/gamification/play-access.ts`, extend `PlayAccess` with `hasCourseAccess: boolean` and add `filterAccessibleCourseIds`:

```ts
import { hasPlanAccessToCourse, type ActiveSubscriptionSummary } from "./server-access"

export interface PlayAccessCourseRow {
  course_id: string
  slug: string
  required_plan_id: number | null
}

export interface PlayAccess {
  unlocked: boolean
  /** True when the student has at least one active enrolled or subscribed course. */
  hasCourseAccess: boolean
  /** Where a locked student should go to enroll or finish a chapter. */
  continueHref: string
}

export function filterAccessibleCourseIds(
  courses: PlayAccessCourseRow[],
  enrolledCourseIds: Set<string>,
  subscription: ActiveSubscriptionSummary | null | undefined,
  now = new Date()
): Set<string> {
  const accessible = new Set<string>(enrolledCourseIds)
  for (const course of courses) {
    if (hasPlanAccessToCourse(course, subscription, now)) {
      accessible.add(course.course_id)
    }
  }
  return accessible
}
```

3. In `lib/gamification/play-server.ts`, update `getPlayAccess` to:
   - Return `{ unlocked: true, hasCourseAccess: true, continueHref: "/courses" }` for bypass emails and `admin`/`instructor`.
   - Fetch `course_enrollments` (all active rows for the user, not `.limit(1)`) and `user_subscriptions` (`status = 'active'`, `maybeSingle()`).
   - If subscription is active and unexpired, fetch `courses` (`course_id, slug, required_plan_id`) and pass through `filterAccessibleCourseIds`. Otherwise `accessibleCourseIds = enrolledCourseIds`.
   - If `accessibleCourseIds.size === 0`, return `{ unlocked: false, hasCourseAccess: false, continueHref: "/courses" }`.
   - Filter `completed` progress rows to `accessibleCourseIds.has(p.course_id)` before querying `course_modules`/`lessons` and calling `hasFinishedChapter`.
   - Compute `continueHref` from the most recently watched **accessible** course (falling back to the first accessible enrolled course id), else `"/courses"`.

**Step 4: Run test to verify it passes**

Run: `pnpm test tests/unit/gamification-play-access.test.ts`  
Expected: PASS

**Step 5: Commit**

```bash
git add lib/gamification/server-access.ts lib/gamification/play-access.ts lib/gamification/play-server.ts tests/unit/gamification-play-access.test.ts
git commit -m "feat(play): require active course entitlement and finished chapter in play access"
```

---

### Task 2: Server-Side Lock on Jams & Badges APIs

**Files:**
- Modify: `app/api/jams/route.ts:1-19`
- Modify: `app/api/jams/[jamId]/route.ts:1-140`
- Modify: `app/api/jams/current/route.ts:1-28`
- Modify: `app/api/badges/route.ts:1-22`
- Modify: `tests/unit/jam-voting.test.ts`
- Modify: `tests/unit/jam-notice.test.ts`
- Create: `tests/unit/play-apis-lock.test.ts`

**Step 1: Write the failing tests**

- Update `tests/unit/jam-voting.test.ts`:
  - Expect `403` for a registered student with no active course/finished chapter on `GET`, `vote`, and `submit`.
  - Expect `401` when unauthenticated.
  - Expect `200` on `GET` and `vote` when enrolled with a finished chapter, and keep the self-vote `400` and pre-deadline hidden-entries tests.
- Update `tests/unit/jam-notice.test.ts`:
  - Expect `401` when logged out, `403` when locked, and `200` with `Cache-Control: no-store` (not `s-maxage=60`) when unlocked.
- Create `tests/unit/play-apis-lock.test.ts` verifying `GET /api/jams` and `GET /api/badges` return `401` when signed out and `403` when signed in without active course + finished chapter.

**Step 2: Run tests to verify they fail**

Run: `pnpm test tests/unit/jam-voting.test.ts tests/unit/jam-notice.test.ts tests/unit/play-apis-lock.test.ts`  
Expected: FAIL (endpoints currently allow unauthenticated or locked callers).

**Step 3: Implement minimal changes**

- `app/api/jams/route.ts`: Replace `requireUser` with `requirePlayUser`.
- `app/api/jams/[jamId]/route.ts`: Replace `requireUser` with `requirePlayUser` in both `GET` and `POST`, and remove the now-redundant `assertPlayUnlocked(service, user)` call inside `POST`.
- `app/api/jams/current/route.ts`: Replace `getSession` with `requirePlayUser`; remove `if (response.ok) response.headers.set("Cache-Control", "public, max-age=0, s-maxage=60")` so `handle()` emits `Cache-Control: no-store`.
- `app/api/badges/route.ts`: Replace `requireUser` with `requirePlayUser`.

**Step 4: Run tests to verify they pass**

Run: `pnpm test tests/unit/jam-voting.test.ts tests/unit/jam-notice.test.ts tests/unit/play-apis-lock.test.ts`  
Expected: PASS

**Step 5: Commit**

```bash
git add app/api/jams/route.ts app/api/jams/[jamId]/route.ts app/api/jams/current/route.ts app/api/badges/route.ts tests/unit/jam-voting.test.ts tests/unit/jam-notice.test.ts tests/unit/play-apis-lock.test.ts
git commit -m "feat(play): enforce play unlock across jams and badges APIs"
```

---

### Task 3: Split-Gate `/api/skill-tree` and Guard `<LootVault>`

**Files:**
- Modify: `app/api/skill-tree/route.ts:1-94`
- Modify: `components/play/skill-tree.tsx:21-29` and `284-299`
- Modify: `components/gamification/learning-path/LearningPathShell.tsx:272`
- Create: `tests/unit/skill-tree-access.test.ts`

**Step 1: Write the failing test**

Create `tests/unit/skill-tree-access.test.ts` testing:
1. `GET /api/skill-tree` (no `courseId`): returns `401` when logged out, `403` when locked, `200` when Play is unlocked.
2. `GET /api/skill-tree?courseId=<uuid>`: returns `401` when logged out, `403` when not entitled to that course, `200` when entitled to that course (even before Chapter 1 is finished, so `<LootVault>` works inside enrolled courses).

**Step 2: Run test to verify it fails**

Run: `pnpm test tests/unit/skill-tree-access.test.ts`  
Expected: FAIL (`GET /api/skill-tree` currently uses public `getSession()` for both modes).

**Step 3: Implement minimal changes**

- In `app/api/skill-tree/route.ts`:
  ```ts
  const courseId = new URL(request.url).searchParams.get("courseId")
  if (courseId && !isUuid(courseId)) throw new ApiError(400, "Invalid courseId")

  const { user, service } = courseId ? await requireUser() : await requirePlayUser()
  if (courseId) {
    const courseAccess = await checkStudentCourseEntitlement(service, user, courseId)
    if (!courseAccess.hasAccess) throw new ApiError(403, "Enroll in this course first")
  }
  ```
  (Remove unused `getSession` import.)
- In `components/play/skill-tree.tsx`:
  - Update `useSkillTree(courseId?: string, enabled = true)` so `useQuery` passes `enabled: !loading && enabled`.
  - Update `LootVault({ courseId, enabled = true }: { courseId: string; enabled?: boolean })` to pass `enabled` to `useSkillTree(courseId, enabled)` and return `null` when `!enabled`.
- In `components/gamification/learning-path/LearningPathShell.tsx:272`:
  - Change `<LootVault courseId={course.course_id} />` to `<LootVault courseId={course.course_id} enabled={hasAccess} />`.

**Step 4: Run test to verify it passes**

Run: `pnpm test tests/unit/skill-tree-access.test.ts`  
Expected: PASS

**Step 5: Commit**

```bash
git add app/api/skill-tree/route.ts components/play/skill-tree.tsx components/gamification/learning-path/LearningPathShell.tsx tests/unit/skill-tree-access.test.ts
git commit -m "feat(play): lock full skill tree behind play access and guard loot vault"
```

---

### Task 4: Lock All Play Pages, Tabs, Cards & Rails in UI

**Files:**
- Modify: `components/play/play-config.ts:1-17`
- Modify: `components/play/play-ui.tsx:16-62`
- Modify: `components/play/use-play-access.ts:1-25`
- Modify: `components/play/play-gate.tsx:1-36`
- Modify: `components/play/play-cards.tsx:1-34`
- Modify: `components/play/jams.tsx:19` and `296-306`
- Modify: `components/dashboard/dashboard-rail.tsx:54`
- Modify: `app/skill-tree/page.tsx:13`
- Modify: `app/jams/page.tsx:13`
- Modify: `app/jams/[jamId]/page.tsx:10`

**Step 1: Verify current `alwaysOpen` / `open` usages**

Run: `git grep -n -E "alwaysOpen|page\.open|open:" -- app components`  
Expected: Lists the files above and nothing else.

**Step 2: Apply minimal UI edits**

1. `components/play/play-config.ts`: Remove `open?: boolean` and `open: true` from `PLAY_PAGES`.
2. `components/play/play-ui.tsx`: Remove `alwaysOpen` prop; always wrap children in `<PlayGate>{children}</PlayGate>`; show `<Lock>` on every Play nav link when `!unlocked && !isLoading`.
3. `components/play/use-play-access.ts`: Return `hasCourseAccess: Boolean(user && query.data?.hasCourseAccess)`.
4. `components/play/play-gate.tsx`:
   - Remove the `"See the skill tree"` secondary link.
   - Use `hasCourseAccess`:
     - Logged out: `href="/login"`, label `"Sign in"`
     - Logged in with course access: `href={continueHref}`, label `"Go to my course"`
     - Logged in without course access: `href="/courses"`, label `"Browse courses"`
   - Update paragraph copy: `"Enroll in a course and complete all lessons in one chapter to unlock the Skill Tree, Hotkey Arcade, Render Jams, and Portfolio Quest."`
5. `components/play/play-cards.tsx`: Change `const locked = !unlocked && !isLoading && !page.open` to `const locked = !unlocked && !isLoading`.
6. `components/play/jams.tsx`: Remove unused `usePlayAccess` import and the redundant locked-submit `Notice` branch inside `JamDetail` (render `<SubmitForm>` directly when `phase === "live"` because `PlayGate` + `requirePlayUser` already gate the page and API).
7. `components/dashboard/dashboard-rail.tsx:54`: Change `href === "/play" && playLocked` to `(href === "/play" || href === "/skill-tree") && playLocked`.
8. `app/skill-tree/page.tsx`, `app/jams/page.tsx`, `app/jams/[jamId]/page.tsx`: Remove `alwaysOpen`.

**Step 3: Verify no stale `alwaysOpen` or `page.open` references remain**

Run: `git grep -n -E "alwaysOpen|page\.open" -- app components; pnpm typecheck`  
Expected: Zero grep matches; `tsc --noEmit` exits 0.

**Step 4: Commit**

```bash
git add components/play/play-config.ts components/play/play-ui.tsx components/play/use-play-access.ts components/play/play-gate.tsx components/play/play-cards.tsx components/play/jams.tsx components/dashboard/dashboard-rail.tsx app/skill-tree/page.tsx app/jams/page.tsx app/jams/[jamId]/page.tsx
git commit -m "feat(play): lock all play pages, tabs, dashboard cards and skill tree rail link"
```

---

### Task 5: Hide `JamBanner` on `/student-work` and for Locked Students on `/dashboard`

**Files:**
- Modify: `app/student-work/page.tsx:6` and `72`
- Modify: `components/play/jam-notice.tsx:1-55`

**Step 1: Verify all `JamBanner` usages**

Run: `git grep -n "JamBanner" -- app components`  
Expected: Only `app/student-work/page.tsx`, `components/dashboard/student-dashboard-view.tsx`, and `components/play/jam-notice.tsx`.

**Step 2: Apply minimal edits**

1. `app/student-work/page.tsx`: Remove the `JamBanner` import (line 6) and `<JamBanner className="mb-10" />` (line 72).
2. `components/play/jam-notice.tsx`: Import `usePlayAccess`, pass `enabled: unlocked` to `useQuery` in `useJamNotice()`, and return `null` whenever `!unlocked`:

```ts
function useJamNotice() {
  const { unlocked } = usePlayAccess()
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!unlocked) return
    const timer = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [unlocked])
  const { data } = useQuery({
    queryKey: queryKeys.play.currentJams,
    queryFn: () => fetchJson<{ jams: CurrentJam[] }>("/api/jams/current"),
    enabled: unlocked,
    refetchInterval: 300_000,
  })
  return unlocked && data ? getJamNotice(data.jams, now) : null
}
```

**Step 3: Typecheck**

Run: `pnpm typecheck`  
Expected: Exit code 0.

**Step 4: Commit**

```bash
git add app/student-work/page.tsx components/play/jam-notice.tsx
git commit -m "feat(play): hide render jam banner for visitors and locked students"
```

---

### Task 6: Align Sitemap, Chatbot Site Info & Architecture Docs

**Files:**
- Modify: `app/sitemap.ts:18`
- Modify: `lib/chatbot/site-info-service.ts:84`
- Modify: `AGENTS.md:34`

**Step 1: Apply minimal edits**

1. `app/sitemap.ts:18`: Remove `{ url: \`${base}/skill-tree\`, ... }` from `staticRoutes`.
2. `lib/chatbot/site-info-service.ts:84`: Update the Play Hub string to:
   `"Interactive Play Hub: Skill Tree, Hotkey Arcade, Weekly Render Jams & Portfolio Quest (/play). All Play tabs unlock after a student enrolls in or subscribes to a course and finishes all lessons in one chapter."`
3. `AGENTS.md:34`: Update the Gamification v2 Play lock sentence to reflect that `/play`, `/skill-tree`, `/arcade`, `/jams`, `/quest`, and their APIs require active course entitlement + 1 finished chapter (while `/portfolio/*`, `/badges/*`, and enrolled-course `LootVault` via `/api/skill-tree?courseId=...` remain accessible).

**Step 2: Run chatbot and unit tests**

Run: `pnpm test tests/unit/chatbot.test.ts`  
Expected: PASS

**Step 3: Commit**

```bash
git add app/sitemap.ts lib/chatbot/site-info-service.ts AGENTS.md
git commit -m "docs(play): align sitemap, chatbot info and AGENTS.md with locked play flow"
```

---

### Task 7: End-to-End Verification & Implementation PR

**Step 1: Run full verification suite**

Run inside `d:\Contribute\ArchProject\archviz-portfolio-website`:

```powershell
pnpm typecheck; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
pnpm lint; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
pnpm test; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
pnpm build; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
```

Expected: All four commands exit `0`.

**Step 2: Confirm public share routes and LootVault stay intact**

- Check `app/portfolio/[handle]/page.tsx`, `app/badges/[shareId]/page.tsx`, and `app/api/loot/[lootId]/route.ts` were not unintentionally modified.
- Check `git diff development --stat` matches only the planned files.

**Step 3: Push implementation branch & open PR targeting `development`**

```powershell
git push -u origin feat/play-access-flow
gh pr create --base development --head feat/play-access-flow --title "feat(play): require course entitlement and finished chapter for all Play tabs"
```
