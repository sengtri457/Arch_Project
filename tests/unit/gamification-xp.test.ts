import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  AUTO_RESCUED_EXERCISE_PROMPT,
  awardXpEvent,
  detectNewlyUnlockedModuleId,
  getStudentGamificationSummary,
  loadCourseProgression,
} from '@/lib/gamification/xp-service'
import type { CourseProgressionResult } from '@/lib/gamification/types'

const COURSE_ID = '11111111-1111-4111-8111-111111111111'
const STUDENT_ID = '22222222-2222-4222-8222-222222222222'
const LESSON_ID = '33333333-3333-4333-8333-333333333333'
const MODULE_1_ID = '44444444-4444-4444-8444-444444444444'
const MODULE_2_ID = '55555555-5555-4555-8555-555555555555'
const SUBMISSION_ID = '66666666-6666-4666-8666-666666666666'

function createXpMockClient(upsertResult: { data: any; error: any }) {
  return {
    from: vi.fn(() => ({
      upsert: vi.fn(() => ({
        select: vi.fn(async () => upsertResult),
      })),
    })),
  } as any
}

function createProgressionMockClient() {
  const selectedColumns: Record<string, string[]> = {}
  const tables: Record<string, any[]> = {
    courses: [{ course_id: COURSE_ID, slug: 'd5-masterclass', title: 'D5 Masterclass', prerequisite_course_id: null }],
    course_modules: [
      { module_id: MODULE_1_ID, title: 'Chapter 1', order_index: 1 },
      { module_id: MODULE_2_ID, title: 'Chapter 2', order_index: 2 },
    ],
    lessons: [
      { lesson_id: LESSON_ID, module_id: null, order_index: 1 },
      { lesson_id: '77777777-7777-4777-8777-777777777777', module_id: MODULE_2_ID, order_index: 2 },
    ],
    lesson_progress: [{ lesson_id: LESSON_ID }],
    exercises: [{ exercise_id: 'ex-1', lesson_id: LESSON_ID }],
    exercise_submissions: [{ exercise_id: 'ex-1' }],
    module_quizzes: [{ quiz_id: 'q-1', module_id: MODULE_1_ID }],
    quiz_attempts: [{ quiz_id: 'q-1' }],
  }

  const client = {
    selectedColumns,
    from: vi.fn((table: string) => {
      const builder: any = {
        select(cols: string) {
          selectedColumns[table] = [...(selectedColumns[table] || []), cols]
          return builder
        },
        eq() {
          return builder
        },
        in() {
          return builder
        },
        order() {
          return Promise.resolve({ data: tables[table] || [], error: null })
        },
        maybeSingle() {
          return Promise.resolve({ data: (tables[table] || [])[0] ?? null, error: null })
        },
        then(onFulfilled: any, onRejected: any) {
          return Promise.resolve({ data: tables[table] || [], error: null }).then(
            onFulfilled,
            onRejected
          )
        },
      }
      return builder
    }),
  }
  return client
}

const mockGetUser = vi.fn()
const mockServiceClient = vi.fn()
const mockServerSupabase = {
  auth: { getUser: mockGetUser },
  from: vi.fn(),
}

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => mockServerSupabase),
}))

vi.mock('@supabase/ssr', () => ({
  createServerClient: vi.fn(() => mockServerSupabase),
}))

vi.mock('next/headers', () => ({
  cookies: vi.fn(async () => ({
    getAll: () => [],
    set: () => {},
  })),
}))

vi.mock('@supabase/supabase-js', () => ({
  createClient: (...args: any[]) => mockServiceClient(...args),
}))

describe('XP service (lib/gamification/xp-service.ts)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co'
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key'
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key'
  })

  it('awards XP once and returns awarded=false on duplicate conflict', async () => {
    const firstClient = createXpMockClient({
      data: [{ event_id: 'ev-1', xp_amount: 50 }],
      error: null,
    })
    const first = await awardXpEvent(firstClient, {
      studentId: STUDENT_ID,
      eventType: 'quiz_passed',
      sourceId: MODULE_1_ID,
      xpAmount: 50,
    })
    expect(first).toEqual({ awarded: true, xpAmount: 50 })

    const dupClient = createXpMockClient({ data: [], error: null })
    const dup = await awardXpEvent(dupClient, {
      studentId: STUDENT_ID,
      eventType: 'quiz_passed',
      sourceId: MODULE_1_ID,
      xpAmount: 50,
    })
    expect(dup).toEqual({ awarded: false, xpAmount: 0 })
  })

  it('aggregates total XP, rank, and UTC+7 streak in summary', async () => {
    const nowIso = new Date().toISOString()
    const summaryClient = {
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            order: vi.fn(async () => ({
              data: [
                { event_id: 'e1', event_type: 'quiz_passed', source_id: 'm1', xp_amount: 100, created_at: nowIso },
                { event_id: 'e2', event_type: 'exercise_graded', source_id: 'x1', xp_amount: 60, created_at: nowIso },
              ],
              error: null,
            })),
          })),
        })),
      })),
    } as any

    const summary = await getStudentGamificationSummary(summaryClient, STUDENT_ID)
    expect(summary.rank.totalXp).toBe(160)
    expect(summary.rank.current.title).toBe('Junior Visualizer')
    expect(summary.streak.currentStreak).toBe(1)
    expect(summary.streak.activeToday).toBe(true)
    expect(summary.recentEvents).toHaveLength(2)
  })

  it('loads course progression without selecting questions_json and assigns NULL module_id to Chapter 1', async () => {
    const client = createProgressionMockClient()
    const progression = await loadCourseProgression(client as any, {
      studentId: STUDENT_ID,
      courseIdOrSlug: COURSE_ID,
      isStaffOrBypass: false,
    })

    expect(client.selectedColumns.module_quizzes).toEqual(['quiz_id, module_id'])
    expect(client.selectedColumns.module_quizzes.join(' ')).not.toContain('questions_json')
    expect(progression.modules[0].completed).toBe(true)
    expect(progression.modules[1].unlocked).toBe(true)
  })

  it('detects newly unlocked next module after progression update', () => {
    const before: CourseProgressionResult = {
      courseId: COURSE_ID,
      prerequisiteLocked: false,
      prerequisiteCourse: null,
      courseCompleted: false,
      modules: [
        { moduleId: MODULE_1_ID, title: 'Ch 1', orderIndex: 1, unlocked: true, completed: false, missingRequirements: [], ownMissingRequirements: [], lessonCount: 1, completedLessonCount: 0, exerciseCount: 0, submittedExerciseCount: 0, hasPublishedQuiz: false, quizPassed: true },
        { moduleId: MODULE_2_ID, title: 'Ch 2', orderIndex: 2, unlocked: false, completed: false, missingRequirements: [], ownMissingRequirements: [], lessonCount: 1, completedLessonCount: 0, exerciseCount: 0, submittedExerciseCount: 0, hasPublishedQuiz: false, quizPassed: true },
      ],
    }
    const after: CourseProgressionResult = {
      ...before,
      modules: [
        { ...before.modules[0], completed: true, completedLessonCount: 1 },
        { ...before.modules[1], unlocked: true },
      ],
    }
    expect(detectNewlyUnlockedModuleId(before, after, MODULE_1_ID)).toBe(MODULE_2_ID)
    expect(detectNewlyUnlockedModuleId(after, after, MODULE_1_ID)).toBeNull()
  })

  it('skips draft module lessons and ignores student auto-rescued exercises', async () => {
    const tables: Record<string, any[]> = {
      courses: [{ course_id: COURSE_ID, slug: 'd5-masterclass', title: 'D5 Masterclass', prerequisite_course_id: null }],
      course_modules: [
        { module_id: MODULE_1_ID, title: 'Chapter 1', order_index: 1 },
        { module_id: MODULE_2_ID, title: 'Chapter 2', order_index: 2 },
      ],
      lessons: [
        { lesson_id: LESSON_ID, module_id: MODULE_1_ID, order_index: 1 },
        { lesson_id: 'draft-lesson-id', module_id: 'unpublished-mod-id', order_index: 2 },
      ],
      lesson_progress: [{ lesson_id: LESSON_ID }],
      exercises: [
        { exercise_id: 'auto-ex', lesson_id: LESSON_ID, brief_prompt: AUTO_RESCUED_EXERCISE_PROMPT },
      ],
      exercise_submissions: [],
      module_quizzes: [],
      quiz_attempts: [],
    }
    const client = {
      from: vi.fn((table: string) => {
        const builder: any = {
          select: () => builder,
          eq: () => builder,
          in: () => builder,
          order: () => Promise.resolve({ data: tables[table] || [], error: null }),
          maybeSingle: () => Promise.resolve({ data: (tables[table] || [])[0] ?? null, error: null }),
          then: (onFulfilled: any, onRejected: any) =>
            Promise.resolve({ data: tables[table] || [], error: null }).then(onFulfilled, onRejected),
        }
        return builder
      }),
    } as any

    const progression = await loadCourseProgression(client, {
      studentId: STUDENT_ID,
      courseIdOrSlug: COURSE_ID,
      isStaffOrBypass: false,
    })

    expect(progression.modules[0].lessonCount).toBe(1)
    expect(progression.modules[0].exerciseCount).toBe(0)
    expect(progression.modules[0].completed).toBe(true)
    expect(progression.modules[1].unlocked).toBe(true)
  })

  it('paginates xp_events past 1000 rows in getStudentGamificationSummary', async () => {
    const nowIso = new Date().toISOString()
    const firstPage = Array.from({ length: 1000 }, (_, i) => ({
      event_id: `ev-${i}`,
      event_type: 'lesson_completed',
      source_id: `l-${i}`,
      xp_amount: 1,
      created_at: nowIso,
    }))
    const secondPage = [
      { event_id: 'ev-1000', event_type: 'quiz_passed', source_id: 'm-1', xp_amount: 50, created_at: nowIso },
    ]
    const rangeSpy = vi
      .fn()
      .mockResolvedValueOnce({ data: firstPage, error: null })
      .mockResolvedValueOnce({ data: secondPage, error: null })

    const pagedClient = {
      from: vi.fn(() => ({
        select: () => ({
          eq: () => ({
            order: () => ({ range: rangeSpy }),
          }),
        }),
      })),
    } as any

    const summary = await getStudentGamificationSummary(pagedClient, STUDENT_ID)
    expect(rangeSpy).toHaveBeenCalledTimes(2)
    expect(summary.rank.totalXp).toBe(1050)
    expect(summary.recentEvents).toHaveLength(10)
  })
})

describe('Gamification API auth and anti-spoof guards', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co'
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key'
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key'
  })

  it('returns 401 from GET /api/gamification/summary when unauthenticated', async () => {
    mockGetUser.mockResolvedValueOnce({ data: { user: null }, error: null })
    const { GET } = await import('@/app/api/gamification/summary/route')
    const res = await GET()
    expect(res.status).toBe(401)
  })

  it('returns 401 from GET /api/courses/[courseId]/progression when unauthenticated', async () => {
    mockGetUser.mockResolvedValueOnce({ data: { user: null }, error: null })
    const { GET } = await import('@/app/api/courses/[courseId]/progression/route')
    const res = await GET(new Request('http://localhost/api/courses/c1/progression'), {
      params: Promise.resolve({ courseId: COURSE_ID }),
    })
    expect(res.status).toBe(401)
  })

  it('returns 403 from POST /api/admin/submissions/[id]/grade for non-admin user', async () => {
    mockGetUser.mockResolvedValueOnce({ data: { user: { id: STUDENT_ID } }, error: null })
    mockServerSupabase.from.mockReturnValueOnce({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          maybeSingle: vi.fn(async () => ({ data: { role: 'student' }, error: null })),
        })),
      })),
    })

    const { POST } = await import('@/app/api/admin/submissions/[id]/grade/route')
    const res = await POST(
      new Request(`http://localhost/api/admin/submissions/${SUBMISSION_ID}/grade`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ score: 90, feedback: 'Good job' }),
      }),
      { params: Promise.resolve({ id: SUBMISSION_ID }) }
    )
    expect(res.status).toBe(403)
  })

  it('rejects unauthenticated /api/classroom/progress spoofed body.userId with 401 and no writes', async () => {
    mockGetUser.mockResolvedValueOnce({ data: { user: null }, error: null })
    const upsertSpy = vi.fn()
    mockServiceClient.mockReturnValue({
      from: vi.fn(() => ({ upsert: upsertSpy })),
    })

    const { POST } = await import('@/app/api/classroom/progress/route')
    const res = await POST(
      new Request('http://localhost/api/classroom/progress', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: STUDENT_ID,
          courseId: COURSE_ID,
          lessonId: LESSON_ID,
          watchedSeconds: 600,
          isCompleted: true,
        }),
      })
    )
    expect(res.status).toBe(401)
    expect(upsertSpy).not.toHaveBeenCalled()
  })

  it('rejects /api/classroom/progress for unenrolled course (403) and locked chapter (403 MODULE_LOCKED)', async () => {
    const createClientFor = (enrolled: boolean, chapter1Done: boolean) => {
      const lessonInMod2 = '77777777-7777-4777-8777-777777777777'
      const tables: Record<string, any[]> = {
        courses: [{ course_id: COURSE_ID, slug: 'd5-masterclass', title: 'D5 Masterclass', required_plan_id: null, prerequisite_course_id: null }],
        profiles: [{ role: 'student' }],
        course_enrollments: enrolled ? [{ status: 'active' }] : [],
        course_modules: [
          { module_id: MODULE_1_ID, title: 'Ch 1', order_index: 1 },
          { module_id: MODULE_2_ID, title: 'Ch 2', order_index: 2 },
        ],
        lessons: [
          { lesson_id: LESSON_ID, course_id: COURSE_ID, module_id: MODULE_1_ID, order_index: 1, is_preview: false },
          { lesson_id: lessonInMod2, course_id: COURSE_ID, module_id: MODULE_2_ID, order_index: 2, is_preview: false },
        ],
        lesson_progress: chapter1Done ? [{ lesson_id: LESSON_ID }] : [],
        exercises: [],
        module_quizzes: [],
      }
      return {
        from: vi.fn((table: string) => {
          const filters: Record<string, any> = {}
          const builder: any = {
            select: () => builder,
            eq: (col: string, val: any) => {
              filters[col] = val
              return builder
            },
            in: () => builder,
            order: () => Promise.resolve({ data: tables[table] || [], error: null }),
            maybeSingle: () => {
              const rows = tables[table] || []
              const match = table === 'lessons' && filters.lesson_id
                ? rows.find((r) => r.lesson_id === filters.lesson_id) ?? null
                : rows[0] ?? null
              return Promise.resolve({ data: match, error: null })
            },
            then: (onFulfilled: any, onRejected: any) =>
              Promise.resolve({ data: tables[table] || [], error: null }).then(onFulfilled, onRejected),
          }
          return builder
        }),
      }
    }

    const { POST } = await import('@/app/api/classroom/progress/route')

    mockGetUser.mockResolvedValueOnce({ data: { user: { id: STUDENT_ID, email: 'student@example.com' } }, error: null })
    mockServiceClient.mockReturnValueOnce(createClientFor(false, false))
    const unenrolledRes = await POST(
      new Request('http://localhost/api/classroom/progress', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ courseId: COURSE_ID, lessonId: '77777777-7777-4777-8777-777777777777', watchedSeconds: 100, isCompleted: true }),
      })
    )
    expect(unenrolledRes.status).toBe(403)

    mockGetUser.mockResolvedValueOnce({ data: { user: { id: STUDENT_ID, email: 'student@example.com' } }, error: null })
    mockServiceClient.mockReturnValueOnce(createClientFor(true, false))
    const lockedRes = await POST(
      new Request('http://localhost/api/classroom/progress', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ courseId: COURSE_ID, lessonId: '77777777-7777-4777-8777-777777777777', watchedSeconds: 100, isCompleted: true }),
      })
    )
    expect(lockedRes.status).toBe(403)
    expect((await lockedRes.json()).code).toBe('MODULE_LOCKED')
  })

  it('rejects /api/classroom/exercises/submit for locked chapter with 403 MODULE_LOCKED', async () => {
    const exerciseUuid = '99999999-9999-4999-8999-999999999999'
    const lockedLessonUuid = '77777777-7777-4777-8777-777777777777'
    const tables: Record<string, any[]> = {
      exercises: [{ exercise_id: exerciseUuid, lesson_id: lockedLessonUuid }],
      courses: [{ course_id: COURSE_ID, slug: 'd5-masterclass', title: 'D5 Masterclass', required_plan_id: null, prerequisite_course_id: null }],
      profiles: [{ role: 'student' }],
      course_enrollments: [{ status: 'active' }],
      course_modules: [
        { module_id: MODULE_1_ID, title: 'Ch 1', order_index: 1 },
        { module_id: MODULE_2_ID, title: 'Ch 2', order_index: 2 },
      ],
      lessons: [
        { lesson_id: LESSON_ID, course_id: COURSE_ID, module_id: MODULE_1_ID, order_index: 1 },
        { lesson_id: lockedLessonUuid, course_id: COURSE_ID, module_id: MODULE_2_ID, order_index: 2 },
      ],
      lesson_progress: [],
      module_quizzes: [],
    }
    const insertSpy = vi.fn()
    mockGetUser.mockResolvedValueOnce({ data: { user: { id: STUDENT_ID, email: 'student@example.com' } }, error: null })
    mockServiceClient.mockReturnValueOnce({
      from: vi.fn((table: string) => {
        const filters: Record<string, any> = {}
        const builder: any = {
          select: () => builder,
          eq: (col: string, val: any) => {
            filters[col] = val
            return builder
          },
          in: () => builder,
          order: () => Promise.resolve({ data: tables[table] || [], error: null }),
          insert: insertSpy,
          maybeSingle: () => {
            const rows = tables[table] || []
            const match = table === 'lessons' && filters.lesson_id
              ? rows.find((r) => r.lesson_id === filters.lesson_id) ?? null
              : rows[0] ?? null
            return Promise.resolve({ data: match, error: null })
          },
          then: (onFulfilled: any, onRejected: any) =>
            Promise.resolve({ data: tables[table] || [], error: null }).then(onFulfilled, onRejected),
        }
        return builder
      }),
    })

    const { POST } = await import('@/app/api/classroom/exercises/submit/route')
    const res = await POST(
      new Request('http://localhost/api/classroom/exercises/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ exerciseId: exerciseUuid, files: [{ url: 'https://example.com/render.png' }] }),
      })
    )
    expect(res.status).toBe(403)
    expect((await res.json()).code).toBe('MODULE_LOCKED')
    expect(insertSpy).not.toHaveBeenCalled()
  })
})
