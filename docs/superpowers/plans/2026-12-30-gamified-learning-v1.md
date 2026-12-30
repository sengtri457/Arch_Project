# Gamified Learning v1 Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Add lightweight game-like course progression (sequential chapter unlock gating, optional course prerequisite locking, short 3–5 question chapter quizzes, and server-validated XP / UTC+7 streak / Architecture Career Rank tracking) to ArchTipsBox with zero extra infrastructure cost.

**Architecture:** Approach A — 3-table Event Ledger (`module_quizzes`, `quiz_attempts`, `xp_events` with `UNIQUE (student_id, event_type, source_id)`) + computed unlocks via one pure rules module (`lib/gamification/progression.ts`) + optional nullable `courses.prerequisite_course_id`. Quiz answer keys stay server-only behind admin-only RLS, and unlocks are enforced server-side inside `GET /api/lessons/[lessonId]/video` before signing Bunny Stream URLs.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript strict, Tailwind CSS v4, `@tanstack/react-query`, `@supabase/supabase-js` + `@supabase/ssr`, `framer-motion`, `lucide-react`, `sweetalert2`, Vitest 5.

**Spec:** `docs/superpowers/specs/2026-12-30-gamified-learning-v1-design.md`  
**Backlog:** Issues #81–#90 (Milestones `#9`–`#12`)

## Global Constraints

- Package manager is **pnpm only** (`packageManager` pins `pnpm@10.10.0`).
- Verification gate per code task: `pnpm test && pnpm typecheck && pnpm lint` must exit 0.
- Never expose `SUPABASE_SERVICE_ROLE_KEY` or quiz `correctIndex` answer keys to client browsers.
- Never award XP from an unauthenticated fallback `body.userId` — require verified `supabase.auth.getUser()` session.
- Do not modify `lib/bunny.ts` or `get_lesson_video` RPC.
- Always work on feature branches off `development`, never directly on `main`.

---

### Task 1: Database Schema & RLS Migration *(Issue #81)*

**Files:**
- Create: `supabase/migrations/20261230000000_gamification_v1.sql`

- [ ] **Step 1: Write the idempotent SQL migration**

```sql
-- ============================================================================
-- GAMIFIED LEARNING v1 (LIGHT)
-- Run in Supabase Dashboard > SQL Editor > New query
-- Safe to re-run (idempotent). Ends with NOTIFY pgrst, 'reload schema'.
-- ============================================================================

-- 1. Optional course-to-course prerequisite link (NULL = open on purchase)
ALTER TABLE public.courses
  ADD COLUMN IF NOT EXISTS prerequisite_course_id UUID REFERENCES public.courses(course_id) ON DELETE SET NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'courses_no_self_prerequisite'
  ) THEN
    ALTER TABLE public.courses
      ADD CONSTRAINT courses_no_self_prerequisite
      CHECK (prerequisite_course_id IS NULL OR prerequisite_course_id <> course_id);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_courses_prerequisite ON public.courses(prerequisite_course_id);

-- 2. Chapter quizzes (1 optional quiz per module; answer keys stay server-only)
CREATE TABLE IF NOT EXISTS public.module_quizzes (
  quiz_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  module_id UUID UNIQUE NOT NULL REFERENCES public.course_modules(module_id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  pass_score_pct INT NOT NULL DEFAULT 80 CHECK (pass_score_pct BETWEEN 1 AND 100),
  xp_reward INT NOT NULL DEFAULT 50 CHECK (xp_reward BETWEEN 0 AND 500),
  is_published BOOLEAN NOT NULL DEFAULT true,
  questions_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Student quiz attempts
CREATE TABLE IF NOT EXISTS public.quiz_attempts (
  attempt_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id UUID NOT NULL REFERENCES public.module_quizzes(quiz_id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  answers_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  score_pct INT NOT NULL CHECK (score_pct BETWEEN 0 AND 100),
  passed BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_quiz_attempts_student_quiz
  ON public.quiz_attempts(student_id, quiz_id, passed);

-- 4. Append-only, extensible XP ledger (ready for Phases 2-3 event types)
CREATE TABLE IF NOT EXISTS public.xp_events (
  event_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  source_id TEXT NOT NULL,
  xp_amount INT NOT NULL CHECK (xp_amount > 0),
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (student_id, event_type, source_id)
);

CREATE INDEX IF NOT EXISTS idx_xp_events_student_created
  ON public.xp_events(student_id, created_at DESC);

-- 5. Enable Row Level Security
ALTER TABLE public.module_quizzes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.xp_events ENABLE ROW LEVEL SECURITY;

-- module_quizzes: STRICTLY Admin/Instructor only (prevents correctIndex leak)
DROP POLICY IF EXISTS "Admins and instructors manage module quizzes" ON public.module_quizzes;
CREATE POLICY "Admins and instructors manage module quizzes"
  ON public.module_quizzes
  FOR ALL
  USING (public.is_instructor_or_admin(auth.uid()))
  WITH CHECK (public.is_instructor_or_admin(auth.uid()));

-- quiz_attempts: Students view own rows; staff view all; writes are server-only
DROP POLICY IF EXISTS "Students view own quiz attempts" ON public.quiz_attempts;
CREATE POLICY "Students view own quiz attempts"
  ON public.quiz_attempts
  FOR SELECT
  USING (student_id = auth.uid() OR public.is_instructor_or_admin(auth.uid()));

-- xp_events: Students view own rows; staff view all; writes are server-only
DROP POLICY IF EXISTS "Students view own xp events" ON public.xp_events;
CREATE POLICY "Students view own xp events"
  ON public.xp_events
  FOR SELECT
  USING (student_id = auth.uid() OR public.is_instructor_or_admin(auth.uid()));

NOTIFY pgrst, 'reload schema';
```

- [ ] **Step 2: Apply migration in Supabase SQL Editor and verify RLS**
  - Paste and run in Supabase Dashboard > SQL Editor.
  - Verify as an authenticated student JWT: `SELECT * FROM public.module_quizzes;` returns 0 rows.
  - Verify duplicate insert into `xp_events` with same `(student_id, event_type, source_id)` fails with unique violation.
  - Verify `UPDATE public.courses SET prerequisite_course_id = course_id` fails with check constraint.

- [ ] **Step 3: Commit**

```bash
git add supabase/migrations/20261230000000_gamification_v1.sql
git commit -m "feat(gamification): add quizzes, attempts, xp_events, and prerequisite_course_id migration"
```

---

### Task 2: Gamification Types, Career Ranks, Streaks & Pure Progression Engine *(Issue #82)*

**Files:**
- Create: `lib/gamification/types.ts`
- Create: `lib/gamification/ranks.ts`
- Create: `lib/gamification/progression.ts`
- Test: `tests/unit/gamification-ranks.test.ts`
- Test: `tests/unit/gamification-progression.test.ts`

- [ ] **Step 1: Write failing tests for ranks & streaks**

Create `tests/unit/gamification-ranks.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { computeRankProgress, computeDailyStreak } from '@/lib/gamification/ranks'

describe('Career Ranks (lib/gamification/ranks.ts)', () => {
  it('starts at Apprentice at 0 XP', () => {
    const res = computeRankProgress(0)
    expect(res.current.title).toBe('Apprentice')
    expect(res.next?.title).toBe('Junior Visualizer')
    expect(res.xpToNext).toBe(150)
    expect(res.progressPct).toBe(0)
  })

  it('promotes at exact threshold and computes mid-rank progress', () => {
    const atJunior = computeRankProgress(150)
    expect(atJunior.current.title).toBe('Junior Visualizer')
    expect(atJunior.next?.title).toBe('3D Artist')
    expect(atJunior.progressPct).toBe(0)

    const mid = computeRankProgress(275)
    expect(mid.current.title).toBe('Junior Visualizer')
    expect(mid.progressPct).toBe(50)
  })

  it('caps cleanly at Studio Director', () => {
    const max = computeRankProgress(2400)
    expect(max.current.title).toBe('Studio Director')
    expect(max.next).toBeNull()
    expect(max.xpToNext).toBe(0)
    expect(max.progressPct).toBe(100)
  })
})

describe('Daily Streaks (UTC+7 Asia/Phnom_Penh)', () => {
  it('counts consecutive days and deduplicates same-day events', () => {
    const now = new Date('2026-12-30T10:00:00+07:00')
    const events = [
      '2026-12-30T08:00:00+07:00',
      '2026-12-30T09:00:00+07:00',
      '2026-12-29T23:30:00+07:00',
      '2026-12-28T01:00:00+07:00',
    ]
    const streak = computeDailyStreak(events, now)
    expect(streak).toEqual({ currentStreak: 3, longestStreak: 3, activeToday: true })
  })

  it('keeps streak alive if active yesterday but not yet today', () => {
    const now = new Date('2026-12-30T10:00:00+07:00')
    const events = ['2026-12-29T18:00:00+07:00', '2026-12-28T18:00:00+07:00']
    const streak = computeDailyStreak(events, now)
    expect(streak).toEqual({ currentStreak: 2, longestStreak: 2, activeToday: false })
  })

  it('resets currentStreak to 0 after missing a full day', () => {
    const now = new Date('2026-12-30T10:00:00+07:00')
    const events = ['2026-12-28T18:00:00+07:00', '2026-12-27T18:00:00+07:00']
    const streak = computeDailyStreak(events, now)
    expect(streak).toEqual({ currentStreak: 0, longestStreak: 2, activeToday: false })
  })
})
```

- [ ] **Step 2: Write failing tests for pure progression rules**

Create `tests/unit/gamification-progression.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { evaluateCourseProgression } from '@/lib/gamification/progression'

const baseModules = [
  { moduleId: 'm1', title: 'Chapter 1', orderIndex: 1, lessonIds: ['l1'], exerciseIds: ['e1'], hasPublishedQuiz: true },
  { moduleId: 'm2', title: 'Chapter 2', orderIndex: 2, lessonIds: ['l2'], exerciseIds: [], hasPublishedQuiz: false },
  { moduleId: 'm3', title: 'Chapter 3', orderIndex: 3, lessonIds: ['l3'], exerciseIds: [], hasPublishedQuiz: false },
]

describe('evaluateCourseProgression (lib/gamification/progression.ts)', () => {
  it('unlocks only Chapter 1 initially and lists missing tasks for Chapter 2', () => {
    const res = evaluateCourseProgression({
      courseId: 'c1',
      modules: baseModules,
      completedLessonIds: new Set(),
      submittedExerciseIds: new Set(),
      passedQuizModuleIds: new Set(),
      isStaffOrBypass: false,
    })

    expect(res.modules[0].unlocked).toBe(true)
    expect(res.modules[1].unlocked).toBe(false)
    expect(res.modules[1].missingRequirements.map((r) => r.type)).toEqual(['lesson', 'exercise', 'quiz'])
  })

  it('unlocks Chapter 2 immediately after Chapter 1 lesson + submit + quiz pass (no grading wait)', () => {
    const res = evaluateCourseProgression({
      courseId: 'c1',
      modules: baseModules,
      completedLessonIds: new Set(['l1']),
      submittedExerciseIds: new Set(['e1']),
      passedQuizModuleIds: new Set(['m1']),
      isStaffOrBypass: false,
    })

    expect(res.modules[0].completed).toBe(true)
    expect(res.modules[1].unlocked).toBe(true)
    expect(res.modules[2].unlocked).toBe(false)
  })

  it('auto-completes missing exercise/quiz so students never deadlock', () => {
    const res = evaluateCourseProgression({
      courseId: 'c1',
      modules: baseModules,
      completedLessonIds: new Set(['l1', 'l2']),
      submittedExerciseIds: new Set(['e1']),
      passedQuizModuleIds: new Set(['m1']),
      isStaffOrBypass: false,
    })

    expect(res.modules[1].completed).toBe(true)
    expect(res.modules[2].unlocked).toBe(true)
  })

  it('locks entire course when optional prerequisiteCourse is incomplete unless staff/bypass', () => {
    const locked = evaluateCourseProgression({
      courseId: 'c2',
      modules: baseModules,
      completedLessonIds: new Set(),
      submittedExerciseIds: new Set(),
      passedQuizModuleIds: new Set(),
      isStaffOrBypass: false,
      prerequisiteCourse: { courseId: 'c1', title: 'D5 Level 1', slug: 'd5-level-1', completed: false },
    })
    expect(locked.prerequisiteLocked).toBe(true)
    expect(locked.modules.every((m) => !m.unlocked)).toBe(true)

    const staff = evaluateCourseProgression({
      courseId: 'c2',
      modules: baseModules,
      completedLessonIds: new Set(),
      submittedExerciseIds: new Set(),
      passedQuizModuleIds: new Set(),
      isStaffOrBypass: true,
      prerequisiteCourse: { courseId: 'c1', title: 'D5 Level 1', slug: 'd5-level-1', completed: false },
    })
    expect(staff.prerequisiteLocked).toBe(false)
    expect(staff.modules.every((m) => m.unlocked)).toBe(true)
  })
})
```

- [ ] **Step 3: Run tests to verify they fail**

Run: `pnpm test tests/unit/gamification-ranks.test.ts tests/unit/gamification-progression.test.ts`  
Expected: FAIL with module-not-found errors.

- [ ] **Step 4: Implement minimal `types.ts`, `ranks.ts`, and `progression.ts`**

Create `lib/gamification/types.ts`:

```ts
export type CoreXpEventType =
  | 'lesson_completed'
  | 'exercise_submitted'
  | 'exercise_graded'
  | 'quiz_passed'
  | 'course_completed'

export type XpEventType = CoreXpEventType | (string & {})

export const XP_REWARDS: Record<CoreXpEventType, number> = {
  lesson_completed: 20,
  exercise_submitted: 40,
  exercise_graded: 60,
  quiz_passed: 50,
  course_completed: 150,
}

export interface QuizQuestion {
  id: string
  prompt: string
  options: string[]
  correctIndex: number
  explanation?: string
}

export type PublicQuizQuestion = Omit<QuizQuestion, 'correctIndex' | 'explanation'>

export interface QuizAttemptSummary {
  attemptCount: number
  bestScorePct: number | null
  passed: boolean
}

export interface MissingRequirement {
  type: 'lesson' | 'exercise' | 'quiz' | 'prerequisite_course'
  label: string
  targetId?: string
}

export interface ModuleProgressionInput {
  moduleId: string
  title: string
  orderIndex: number
  lessonIds: string[]
  exerciseIds: string[]
  hasPublishedQuiz: boolean
}

export interface ModuleProgressionStatus {
  moduleId: string
  title: string
  orderIndex: number
  unlocked: boolean
  completed: boolean
  missingRequirements: MissingRequirement[]
}

export interface PrerequisiteCourseState {
  courseId: string
  title: string
  slug: string
  completed: boolean
}

export interface CourseProgressionResult {
  courseId: string
  prerequisiteLocked: boolean
  prerequisiteCourse: PrerequisiteCourseState | null
  courseCompleted: boolean
  modules: ModuleProgressionStatus[]
}

export interface CareerRank {
  id: string
  title: string
  minXp: number
}

export interface RankProgress {
  totalXp: number
  current: CareerRank
  next: CareerRank | null
  xpIntoRank: number
  xpToNext: number
  progressPct: number
}

export interface DailyStreakResult {
  currentStreak: number
  longestStreak: number
  activeToday: boolean
}

export interface XpEventRecord {
  event_id: string
  event_type: string
  source_id: string
  xp_amount: number
  created_at: string
}

export interface GamificationSummary {
  rank: RankProgress
  streak: DailyStreakResult
  recentEvents: XpEventRecord[]
}
```

Create `lib/gamification/ranks.ts`:

```ts
import { CareerRank, DailyStreakResult, RankProgress } from './types'

export const CAREER_RANKS: CareerRank[] = [
  { id: 'apprentice', title: 'Apprentice', minXp: 0 },
  { id: 'junior_visualizer', title: 'Junior Visualizer', minXp: 150 },
  { id: '3d_artist', title: '3D Artist', minXp: 400 },
  { id: 'senior_archviz_artist', title: 'Senior ArchViz Artist', minXp: 800 },
  { id: 'studio_director', title: 'Studio Director', minXp: 1500 },
]

export function computeRankProgress(rawXp: number): RankProgress {
  const totalXp = Math.max(0, Math.floor(rawXp || 0))
  let currentIdx = 0
  for (let i = 0; i < CAREER_RANKS.length; i++) {
    if (totalXp >= CAREER_RANKS[i].minXp) currentIdx = i
  }

  const current = CAREER_RANKS[currentIdx]
  const next = CAREER_RANKS[currentIdx + 1] ?? null

  if (!next) {
    return {
      totalXp,
      current,
      next: null,
      xpIntoRank: totalXp - current.minXp,
      xpToNext: 0,
      progressPct: 100,
    }
  }

  const span = next.minXp - current.minXp
  const xpIntoRank = totalXp - current.minXp
  return {
    totalXp,
    current,
    next,
    xpIntoRank,
    xpToNext: Math.max(0, next.minXp - totalXp),
    progressPct: Math.min(100, Math.round((xpIntoRank / span) * 100)),
  }
}

function toDayKey(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date)
}

function dayKeyToEpochDay(dayKey: string): number {
  const [y, m, d] = dayKey.split('-').map(Number)
  return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000)
}

export function computeDailyStreak(
  timestamps: string[],
  now: Date = new Date(),
  timeZone: string = 'Asia/Phnom_Penh'
): DailyStreakResult {
  if (!timestamps.length) {
    return { currentStreak: 0, longestStreak: 0, activeToday: false }
  }

  const uniqueDays = Array.from(
    new Set(
      timestamps
        .map((ts) => new Date(ts))
        .filter((d) => !Number.isNaN(d.getTime()))
        .map((d) => dayKeyToEpochDay(toDayKey(d, timeZone)))
    )
  ).sort((a, b) => a - b)

  if (!uniqueDays.length) {
    return { currentStreak: 0, longestStreak: 0, activeToday: false }
  }

  let longestStreak = 1
  let run = 1
  for (let i = 1; i < uniqueDays.length; i++) {
    if (uniqueDays[i] === uniqueDays[i - 1] + 1) {
      run += 1
      if (run > longestStreak) longestStreak = run
    } else {
      run = 1
    }
  }

  const today = dayKeyToEpochDay(toDayKey(now, timeZone))
  const daySet = new Set(uniqueDays)
  const activeToday = daySet.has(today)

  let cursor = activeToday ? today : daySet.has(today - 1) ? today - 1 : null
  let currentStreak = 0
  while (cursor !== null && daySet.has(cursor)) {
    currentStreak += 1
    cursor -= 1
  }

  return { currentStreak, longestStreak, activeToday }
}
```

Create `lib/gamification/progression.ts`:

```ts
import {
  CourseProgressionResult,
  MissingRequirement,
  ModuleProgressionInput,
  ModuleProgressionStatus,
  PrerequisiteCourseState,
} from './types'

export interface EvaluateProgressionInput {
  courseId: string
  modules: ModuleProgressionInput[]
  completedLessonIds: Set<string>
  submittedExerciseIds: Set<string>
  passedQuizModuleIds: Set<string>
  isStaffOrBypass: boolean
  prerequisiteCourse?: PrerequisiteCourseState | null
}

export function getModuleMissingRequirements(
  mod: ModuleProgressionInput,
  completedLessonIds: Set<string>,
  submittedExerciseIds: Set<string>,
  passedQuizModuleIds: Set<string>
): MissingRequirement[] {
  const missing: MissingRequirement[] = []

  const uncompletedLessons = mod.lessonIds.filter((id) => !completedLessonIds.has(id))
  if (uncompletedLessons.length > 0) {
    missing.push({
      type: 'lesson',
      label: `Finish ${uncompletedLessons.length} remaining lesson${uncompletedLessons.length === 1 ? '' : 's'} in ${mod.title}`,
      targetId: uncompletedLessons[0],
    })
  }

  const unsubmittedExercises = mod.exerciseIds.filter((id) => !submittedExerciseIds.has(id))
  if (unsubmittedExercises.length > 0) {
    missing.push({
      type: 'exercise',
      label: `Submit ${unsubmittedExercises.length} exercise task${unsubmittedExercises.length === 1 ? '' : 's'} in ${mod.title}`,
      targetId: unsubmittedExercises[0],
    })
  }

  if (mod.hasPublishedQuiz && !passedQuizModuleIds.has(mod.moduleId)) {
    missing.push({
      type: 'quiz',
      label: `Pass the ${mod.title} quiz`,
      targetId: mod.moduleId,
    })
  }

  return missing
}

export function evaluateCourseProgression(input: EvaluateProgressionInput): CourseProgressionResult {
  const sorted = [...input.modules].sort((a, b) => a.orderIndex - b.orderIndex)
  const prereq = input.prerequisiteCourse ?? null
  const prerequisiteLocked = Boolean(prereq && !prereq.completed && !input.isStaffOrBypass)

  const statuses: ModuleProgressionStatus[] = []
  let prevCompleted = true
  let prevMissing: MissingRequirement[] = []

  for (let i = 0; i < sorted.length; i++) {
    const mod = sorted[i]
    const ownMissing = getModuleMissingRequirements(
      mod,
      input.completedLessonIds,
      input.submittedExerciseIds,
      input.passedQuizModuleIds
    )
    const completed = ownMissing.length === 0

    let unlocked: boolean
    let missingToUnlock: MissingRequirement[] = []

    if (input.isStaffOrBypass) {
      unlocked = true
    } else if (prerequisiteLocked && prereq) {
      unlocked = false
      missingToUnlock = [
        {
          type: 'prerequisite_course',
          label: `Complete ${prereq.title} to unlock this course`,
          targetId: prereq.slug,
        },
      ]
    } else if (i === 0) {
      unlocked = true
    } else {
      unlocked = prevCompleted
      missingToUnlock = unlocked ? [] : prevMissing
    }

    statuses.push({
      moduleId: mod.moduleId,
      title: mod.title,
      orderIndex: mod.orderIndex,
      unlocked,
      completed,
      missingRequirements: missingToUnlock,
    })

    prevCompleted = completed
    prevMissing = ownMissing
  }

  const courseCompleted = sorted.length > 0 && statuses.every((s) => s.completed)

  return {
    courseId: input.courseId,
    prerequisiteLocked,
    prerequisiteCourse: prereq,
    courseCompleted,
    modules: statuses,
  }
}

export function isModuleUnlocked(result: CourseProgressionResult, moduleId: string): boolean {
  const found = result.modules.find((m) => m.moduleId === moduleId)
  if (!found) return !result.prerequisiteLocked
  return found.unlocked
}

export function findModuleForLesson(
  modules: ModuleProgressionInput[],
  lessonId: string
): ModuleProgressionInput | null {
  const sorted = [...modules].sort((a, b) => a.orderIndex - b.orderIndex)
  return sorted.find((m) => m.lessonIds.includes(lessonId)) ?? sorted[0] ?? null
}
```

- [ ] **Step 5: Run tests to verify pass + typecheck + lint**

Run: `pnpm test tests/unit/gamification-ranks.test.ts tests/unit/gamification-progression.test.ts && pnpm typecheck && pnpm lint`  
Expected: PASS and exit 0.

- [ ] **Step 6: Commit**

```bash
git add lib/gamification/types.ts lib/gamification/ranks.ts lib/gamification/progression.ts tests/unit/gamification-ranks.test.ts tests/unit/gamification-progression.test.ts
git commit -m "feat(gamification): add types, ranks, UTC+7 streaks, and pure progression rules"
```

---

### Task 3: Idempotent XP Service, Summary API & Progress Hooks *(Issue #83)*

**Files:**
- Create: `lib/gamification/xp-service.ts`
- Create: `app/api/gamification/summary/route.ts`
- Create: `app/api/courses/[courseId]/progression/route.ts`
- Modify: `app/api/classroom/progress/route.ts`
- Create: `app/api/classroom/exercises/submit/route.ts`
- Create: `app/api/admin/submissions/[id]/grade/route.ts`
- Modify: `app/admin/submissions/[id]/page.tsx`
- Test: `tests/unit/gamification-xp.test.ts`

- [ ] **Step 1: Write failing test `tests/unit/gamification-xp.test.ts`**

Test `awardXpEvent` returns `{ awarded: true, xpAmount }` on first insert and `{ awarded: false, xpAmount: 0 }` when duplicate conflict returns empty row, plus `getStudentGamificationSummary` computes total XP, rank, and UTC+7 streak cleanly.

- [ ] **Step 2: Run test to verify failure**

Run: `pnpm test tests/unit/gamification-xp.test.ts`  
Expected: FAIL.

- [ ] **Step 3: Implement `lib/gamification/xp-service.ts`**
  - `awardXpEvent(serviceSupabase, { studentId, eventType, sourceId, xpAmount, metadata })`: uses `.upsert(..., { onConflict: 'student_id,event_type,source_id', ignoreDuplicates: true }).select('event_id, xp_amount')`. Returns `{ awarded: Boolean(data?.length), xpAmount: data?.[0]?.xp_amount ?? 0 }`.
  - `getStudentGamificationSummary(serviceSupabase, studentId)`: fetches `xp_events` for `studentId`, sums `xp_amount`, returns `{ rank: computeRankProgress(total), streak: computeDailyStreak(timestamps), recentEvents: rows.slice(0, 10) }`.
  - `loadCourseProgression(serviceSupabase, { studentId, courseIdOrSlug, isStaffOrBypass })`: loads course (`course_id`, `slug`, `title`, `prerequisite_course_id`), published `course_modules`, `lessons`, `exercises`, student `lesson_progress`, `exercise_submissions`, published `module_quizzes` (`quiz_id, module_id` only — **never** `questions_json`), and `quiz_attempts` (`quiz_id, passed`). Assigns `module_id = NULL` lessons to the first published module (legacy safety). Recursively checks prerequisite course completion once (depth 1 guard + cycle protection).

- [ ] **Step 4: Wire routes and authenticated XP hooks**
  - `GET /api/gamification/summary` — require `supabase.auth.getUser()`, return `401` if unauthenticated, `Cache-Control: no-store`.
  - `GET /api/courses/[courseId]/progression` — require auth, check enrollment/subscription/staff/bypass, return `loadCourseProgression`.
  - `app/api/classroom/progress/route.ts` — ONLY when `user?.id` is authenticated (never when using legacy `body.userId` fallback) and `isCompleted === true`, call `awardXpEvent(serviceSupabase, { studentId: user.id, eventType: 'lesson_completed', sourceId: resolvedLessonId, xpAmount: XP_REWARDS.lesson_completed })` and award `course_completed` (`+150 XP`) if `courseCompleted === true`.
  - `POST /api/classroom/exercises/submit/route.ts` — authenticated insert into `exercise_submissions` + idempotent `awardXpEvent('exercise_submitted', exerciseId, 40)`.
  - `POST /api/admin/submissions/[id]/grade/route.ts` — admin/instructor only (`403` otherwise), updates status to `'graded'`, awards `exercise_graded` (`+60 XP`) idempotently. Update `app/admin/submissions/[id]/page.tsx` `handleGrade` to call this endpoint.

- [ ] **Step 5: Run tests, typecheck, lint & commit**

Run: `pnpm test tests/unit/gamification-xp.test.ts && pnpm typecheck && pnpm lint`  
Expected: PASS and exit 0.

```bash
git add lib/gamification/xp-service.ts app/api/gamification/ app/api/courses/\[courseId\]/progression/ app/api/classroom/progress/route.ts app/api/classroom/exercises/submit/ app/api/admin/submissions/\[id\]/grade/ app/admin/submissions/\[id\]/page.tsx tests/unit/gamification-xp.test.ts
git commit -m "feat(gamification): add idempotent XP service, summary/progression APIs, and XP hooks"
```

---

### Task 4: Server-Side Video Delivery Gate *(Issue #84)*

**Files:**
- Modify: `app/api/lessons/[lessonId]/video/route.ts`
- Test: `tests/unit/gamification-video-gate.test.ts`

- [ ] **Step 1: Write failing test `tests/unit/gamification-video-gate.test.ts`**

Verify: locked module returns `403 { code: 'MODULE_LOCKED', missingRequirements }`; incomplete `prerequisite_course_id` returns `403 { code: 'COURSE_PREREQUISITE_LOCKED' }`; preview lessons and staff/bypass pass through; unlocked chapter proceeds to sign URL.

- [ ] **Step 2: Run test to verify failure**

Run: `pnpm test tests/unit/gamification-video-gate.test.ts`  
Expected: FAIL.

- [ ] **Step 3: Add progression check inside `app/api/lessons/[lessonId]/video/route.ts`**

After confirming enrollment/subscription entitlement (and ONLY when `!isPreview && !isStaff && !isBypass && user`):
- Call `loadCourseProgression(serviceClient, { studentId: user.id, courseIdOrSlug: lessonRow.course_id, isStaffOrBypass: false })`.
- If `progression.prerequisiteLocked`, return `403` with `code: 'COURSE_PREREQUISITE_LOCKED'`, `prerequisiteCourse`, and `missingRequirements`.
- Find lesson's module via `findModuleForLesson` (mapping `module_id = NULL` to first module); if `!isModuleUnlocked(progression, mod.moduleId)`, return `403` with `code: 'MODULE_LOCKED'` and `missingRequirements`.
- Leave `enforce_device_session`, rate limiting, and `lib/bunny.ts` signing untouched.

- [ ] **Step 4: Run tests, typecheck, lint & commit**

Run: `pnpm test tests/unit/gamification-video-gate.test.ts && pnpm typecheck && pnpm lint`  
Expected: PASS and exit 0.

```bash
git add app/api/lessons/\[lessonId\]/video/route.ts tests/unit/gamification-video-gate.test.ts
git commit -m "feat(gamification): enforce chapter and prerequisite locks in video API"
```

---

### Task 5: Student Chapter Quiz APIs *(Issue #85)*

**Files:**
- Create: `app/api/quizzes/[moduleId]/route.ts`
- Create: `app/api/quizzes/[moduleId]/submit/route.ts`
- Test: `tests/unit/gamification-quiz.test.ts`

- [ ] **Step 1: Write failing test `tests/unit/gamification-quiz.test.ts`**

Verify:
- `GET` strips `correctIndex` and `explanation` completely from returned questions.
- `POST` grades server-side (`80%` threshold), awards `+50 XP` on first pass, returns `xpAwarded: 0` on retry after already passing, rejects malformed answers with `400`, rejects locked modules with `403`, and reports `nextModuleUnlocked: true` when passing finishes the chapter.

- [ ] **Step 2: Run test to verify failure**

Run: `pnpm test tests/unit/gamification-quiz.test.ts`  
Expected: FAIL.

- [ ] **Step 3: Implement `GET /api/quizzes/[moduleId]` and `POST /api/quizzes/[moduleId]/submit`**
  - Both verify authenticated user (`401`), resolve module → course, check enrollment/staff/bypass (`403`), check `isModuleUnlocked` (`403 MODULE_LOCKED`), and set `Cache-Control: no-store`.
  - `GET` returns `{ quiz: null }` when no published quiz exists, otherwise sanitized questions + `{ attemptCount, bestScorePct, passed }`.
  - `POST` inserts into `quiz_attempts`, calls `awardXpEvent('quiz_passed', moduleId, quiz.xp_reward)` on pass, re-evaluates progression for `nextModuleUnlocked` & `unlockedModuleId`, and returns feedback per question (no raw `correctIndex` leak on fail).

- [ ] **Step 4: Run tests, typecheck, lint & commit**

Run: `pnpm test tests/unit/gamification-quiz.test.ts && pnpm typecheck && pnpm lint`  
Expected: PASS and exit 0.

```bash
git add app/api/quizzes/ tests/unit/gamification-quiz.test.ts
git commit -m "feat(gamification): add student chapter quiz GET and server-graded submit APIs"
```

---

### Task 6: Admin Quiz CRUD API & Circular Prerequisite Validator *(Issue #86)*

**Files:**
- Create: `lib/gamification/prerequisite.ts`
- Create: `app/api/admin/quizzes/route.ts`
- Test: `tests/unit/gamification-prerequisite.test.ts`

- [ ] **Step 1: Write failing test `tests/unit/gamification-prerequisite.test.ts`**

Test self-link (`A → A`), 2-node loop (`A → B → A`), 3-node loop (`A → B → C → A`), valid chain (`A → B → C`), and clearing (`null`).

- [ ] **Step 2: Run test to verify failure**

Run: `pnpm test tests/unit/gamification-prerequisite.test.ts`  
Expected: FAIL.

- [ ] **Step 3: Implement `lib/gamification/prerequisite.ts` and `app/api/admin/quizzes/route.ts`**
  - `wouldCreatePrerequisiteCycle(courseId, candidatePrerequisiteId, courses)` traverses parent pointers with a `visited` Set.
  - `app/api/admin/quizzes/route.ts`: reuse `requireAdmin()` + `serviceClient()` pattern from `app/api/admin/modules/route.ts`. Validate `title`, `pass_score_pct` (1–100), `xp_reward` (0–500), `is_published`, and `questions_json` (1–10 questions, 2–4 non-empty options, valid integer `correctIndex`). Implement `GET`, `PUT` (upsert on `module_id`), and `DELETE`.

- [ ] **Step 4: Run tests, typecheck, lint & commit**

Run: `pnpm test tests/unit/gamification-prerequisite.test.ts && pnpm typecheck && pnpm lint`  
Expected: PASS and exit 0.

```bash
git add lib/gamification/prerequisite.ts app/api/admin/quizzes/route.ts tests/unit/gamification-prerequisite.test.ts
git commit -m "feat(gamification): add admin quiz CRUD API and prerequisite cycle guard"
```

---

### Task 7: Classroom Lock/Unlock Sidebar, Stage Quest Checklist & Chapter Quiz UI *(Issue #87)*

**Files:**
- Modify: `lib/react-query/query-keys.ts`
- Create: `lib/react-query/hooks/use-gamification.ts`
- Create: `components/gamification/ChapterQuizCard.tsx`
- Create: `components/gamification/UnlockCelebrationBanner.tsx`
- Modify: `components/course-modules-accordion-sidebar.tsx`
- Modify: `app/courses/[slug]/[lessonId]/page.tsx`

- [ ] **Step 1: Add React Query keys & hooks**
  - Add `gamification` namespace to `lib/react-query/query-keys.ts`.
  - Create `useGamificationSummary`, `useCourseProgression`, `useModuleQuiz`, `useSubmitQuiz` in `lib/react-query/hooks/use-gamification.ts`.
- [ ] **Step 2: Build `ChapterQuizCard.tsx` and `UnlockCelebrationBanner.tsx`**
  - Match ArchTipsBox dark theme (`#141414` / `zinc-900`, `#9ACD32` accent).
  - Support `Not Started`, `Retry — Best: X%`, and `Passed ✓ +XP` states, unlimited retries, instant feedback explanations, and `framer-motion` celebration banner with next-chapter CTA.
- [ ] **Step 3: Update sidebar & classroom page**
  - Add optional `moduleProgression` prop to `components/course-modules-accordion-sidebar.tsx` showing lock icon + missing checklist items on locked chapters.
  - Wire Stage Quest checklist, `ChapterQuizCard`, `UnlockCelebrationBanner`, and clean `403 MODULE_LOCKED` / `COURSE_PREREQUISITE_LOCKED` handling into `app/courses/[slug]/[lessonId]/page.tsx`.
  - Invalidate `progression`, `quiz`, and `summary` queries whenever a lesson completes, exercise submits, or quiz passes.
- [ ] **Step 4: Verify & commit**

Run: `pnpm typecheck && pnpm lint`  
Expected: exit 0. Manually verify locked chapter, quiz fail → retry → pass, instant unlock celebration, and admin bypass on desktop + mobile.

```bash
git add lib/react-query/query-keys.ts lib/react-query/hooks/use-gamification.ts components/gamification/ components/course-modules-accordion-sidebar.tsx app/courses/\[slug\]/\[lessonId\]/page.tsx
git commit -m "feat(gamification): add classroom lock/unlock sidebar, quiz card, and unlock banner"
```

---

### Task 8: Admin Module Quiz Modal & Prerequisite Course Selector *(Issue #88)*

**Files:**
- Create: `components/admin/module-quiz-modal.tsx`
- Modify: `app/admin/courses/[courseId]/edit/page.tsx`

- [ ] **Step 1: Build `components/admin/module-quiz-modal.tsx`**
  - Fields: Title, Published toggle, Pass Score %, XP Reward, dynamic list of 1–10 questions (prompt, 2–4 options, correct answer radio, optional 1-line explanation).
  - Backed by `GET / PUT / DELETE /api/admin/quizzes` with SweetAlert2 feedback.
- [ ] **Step 2: Wire into `app/admin/courses/[courseId]/edit/page.tsx`**
  - Add **"Quiz"** button on each module card opening `ModuleQuizModal`.
  - Add optional **"Prerequisite Course (Optional)"** dropdown (`None — Open on purchase` default), guarded by `wouldCreatePrerequisiteCycle`, saved into `courses.prerequisite_course_id`.
- [ ] **Step 3: Verify & commit**

Run: `pnpm typecheck && pnpm lint`  
Expected: exit 0.

```bash
git add components/admin/module-quiz-modal.tsx app/admin/courses/\[courseId\]/edit/page.tsx
git commit -m "feat(gamification): add admin module quiz editor and prerequisite course dropdown"
```

---

### Task 9: Student Dashboard XP, Streak & Career Rank Panel *(Issue #89)*

**Files:**
- Create: `components/gamification/RankProgressCard.tsx`
- Modify: `app/dashboard/page.tsx`

- [ ] **Step 1: Build `components/gamification/RankProgressCard.tsx`**
  - Displays Career Rank title, Total XP, `#9ACD32` progress bar toward next rank (graceful max-rank state), Daily Streak badge (`Flame` icon), and compact recent 5 XP events feed with empty state for brand-new students.
- [ ] **Step 2: Integrate into `app/dashboard/page.tsx`**
  - Fetch via `useGamificationSummary(userId)` with matching pulse skeleton.
  - Display subtle prerequisite lock hint on any enrolled course whose `prerequisite_course_id` is incomplete.
- [ ] **Step 3: Verify & commit**

Run: `pnpm typecheck && pnpm lint`  
Expected: exit 0.

```bash
git add components/gamification/RankProgressCard.tsx app/dashboard/page.tsx
git commit -m "feat(gamification): display XP, UTC+7 streak, and career rank on dashboard"
```

---

### Task 10: Full QA, Security Audit, Regression Checks & Docs *(Issue #90)*

**Files:**
- Modify: `AGENTS.md`
- Modify: `docs/superpowers/plans/2026-12-30-gamified-learning-v1.md`

- [ ] **Step 1: Run full automated gates**

Run: `pnpm test && pnpm typecheck && pnpm lint && pnpm build`  
Expected: all 4 exit 0.

- [ ] **Step 2: Execute security & regression matrix**
  - Direct PostgREST query to `module_quizzes` as student returns 0 rows.
  - `GET /api/quizzes/[moduleId]` never includes `correctIndex`.
  - Locked lesson video returns `403 MODULE_LOCKED`; incomplete prerequisite course returns `403 COURSE_PREREQUISITE_LOCKED`.
  - Replaying lesson completion / exercise submit / grade / quiz submit awards XP strictly once.
  - Spoofed `body.userId` on `/api/classroom/progress` without auth session never awards XP.
  - Non-admin requests to `/api/admin/quizzes` and `/api/admin/submissions/[id]/grade` return `403`.
  - Existing students with completed progress remain unlocked; Bunny Stream, Bakong KHQR checkout, device limits, and Certificates show zero regressions.

- [ ] **Step 3: Update `AGENTS.md` and commit**

Document the 3 tables (`module_quizzes`, `quiz_attempts`, `xp_events`), `courses.prerequisite_course_id`, video gate hook, and Phase 2–3 extension points (Asset Loot, Hotkey Arcade, Skill-Tree, Badges, Render Jams).

```bash
git add AGENTS.md docs/superpowers/plans/2026-12-30-gamified-learning-v1.md
git commit -m "docs(gamification): document shipped v1 architecture and QA sign-off"
```


---

## Implementation Status & QA Matrix (2026-12-30)

All 10 issues (#81-#90) are implemented on stacked branches targeting `development` (merge in order):

| Issue | Branch | PR | Status |
|---|---|---|---|
| #81 | `feat/gamification-01-schema` | #95 | Code complete (remote SQL Editor migration pending) |
| #82 | `feat/gamification-02-core-engine` | #96 | Complete |
| #83 | `feat/gamification-03-xp-service` | #97 | Complete |
| #84 | `feat/gamification-04-video-gate` | #98 | Complete |
| #85 | `feat/gamification-05-student-quiz-api` | #99 | Complete |
| #86 | `feat/gamification-06-admin-quiz-api` | #100 | Complete |
| #87 | `feat/gamification-07-classroom-ui` | #101 | Complete |
| #88 | `feat/gamification-08-admin-ui` | #102 | Complete |
| #89 | `feat/gamification-09-dashboard-ui` | #103 | Complete |
| #90 | `feat/gamification-10-qa-docs` | Pending | Automated QA, security checks & docs |

### Automated Security & Regression Matrix
- `module_quizzes` RLS restricts reads/writes to `public.is_instructor_or_admin(auth.uid())` and revokes `anon` (verified in `tests/unit/gamification-security-regression.test.ts`).
- `GET /api/quizzes/[moduleId]` strips `correctIndex` and `explanation` and sets `Cache-Control: no-store` (verified in `tests/unit/gamification-quiz.test.ts`).
- `GET /api/lessons/[lessonId]/video` returns `403 MODULE_LOCKED` / `COURSE_PREREQUISITE_LOCKED` even when `get_lesson_video` RPC succeeds, while preserving preview/staff/bypass access and `lib/bunny.ts` signing (verified in `tests/unit/gamification-video-gate.test.ts`).
- `xp_events` enforces `UNIQUE (student_id, event_type, source_id)` and `awardXpEvent` returns `awarded: false` on duplicates (verified in `tests/unit/gamification-xp.test.ts` and `gamification-security-regression.test.ts`).
- Unauthenticated `body.userId` spoof to `POST /api/classroom/progress` awards `0` XP (verified in `tests/unit/gamification-xp.test.ts`).
- Non-admin requests to `/api/admin/quizzes` and `/api/admin/submissions/[id]/grade` return `403` (verified in `tests/unit/gamification-prerequisite.test.ts` and `tests/unit/gamification-xp.test.ts`).
- Circular `prerequisite_course_id` links are rejected by `wouldCreatePrerequisiteCycle` (verified in `tests/unit/gamification-prerequisite.test.ts`).
- Pre-existing unrelated ESLint errors remaining outside Gamification v1 scope: `app/admin/courses/new/page.tsx:185` (`prefer-const`) and `tests/unit/gumroad-checkout.test.ts:143-144` (`@typescript-eslint/no-require-imports`). Fixed pre-existing `prefer-const` in `app/admin/courses/[courseId]/edit/page.tsx:693` as part of Issue #88.

### Phase 2-3 Extension Hooks
- Emit new event types into `public.xp_events` using the existing `awardXpEvent` helper (e.g. `arcade_completed`, `jam_submitted`, `badge_earned`).
- Plug Asset Loot, Skill-Tree visualizations, Portfolio Quest, and Shareable Badges into `loadCourseProgression` / `CourseProgressionResult` without altering the core schema or video lock gate.
