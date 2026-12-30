import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { CourseProgressionResult } from '@/lib/gamification/types'

const COURSE_ID = '11111111-1111-4111-8111-111111111111'
const STUDENT_ID = '22222222-2222-4222-8222-222222222222'
const LESSON_ID = '33333333-3333-4333-8333-333333333333'
const MODULE_1_ID = '44444444-4444-4444-8444-444444444444'
const MODULE_2_ID = '55555555-5555-4555-8555-555555555555'
const VIDEO_GUID = '66666666-6666-4666-8666-666666666666'

const mockGetUser = vi.fn()
const mockUserRpc = vi.fn()
const mockServiceRpc = vi.fn()
const mockLoadCourseProgression = vi.fn()
const mockLessonMetaRow = vi.fn()
const mockProfileRow = vi.fn()

vi.mock('next/headers', () => ({
  cookies: vi.fn(async () => ({
    getAll: () => [],
    get: () => undefined,
    set: () => {},
  })),
}))

vi.mock('@supabase/ssr', () => ({
  createServerClient: vi.fn(() => ({
    auth: { getUser: mockGetUser },
    rpc: mockUserRpc,
  })),
}))

vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(() => ({
    rpc: mockServiceRpc,
    from: vi.fn((table: string) => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          maybeSingle: vi.fn(async () => {
            if (table === 'lessons') return { data: mockLessonMetaRow(), error: null }
            if (table === 'profiles') return { data: mockProfileRow(), error: null }
            return { data: null, error: null }
          }),
        })),
      })),
    })),
  })),
}))

vi.mock('@/lib/gamification/xp-service', () => ({
  loadCourseProgression: (...args: any[]) => mockLoadCourseProgression(...args),
}))

function buildLockedModuleProgression(): CourseProgressionResult {
  return {
    courseId: COURSE_ID,
    prerequisiteLocked: false,
    prerequisiteCourse: null,
    courseCompleted: false,
    modules: [
      { moduleId: MODULE_1_ID, title: 'Chapter 1', orderIndex: 1, unlocked: true, completed: false, missingRequirements: [], ownMissingRequirements: [{ type: 'quiz', label: 'Pass the Chapter 1 quiz', targetId: MODULE_1_ID }], lessonCount: 1, completedLessonCount: 1, exerciseCount: 0, submittedExerciseCount: 0, hasPublishedQuiz: true, quizPassed: false },
      {
        moduleId: MODULE_2_ID,
        title: 'Chapter 2',
        orderIndex: 2,
        unlocked: false,
        completed: false,
        missingRequirements: [{ type: 'quiz', label: 'Pass the Chapter 1 quiz', targetId: MODULE_1_ID }],
        ownMissingRequirements: [],
        lessonCount: 1,
        completedLessonCount: 0,
        exerciseCount: 0,
        submittedExerciseCount: 0,
        hasPublishedQuiz: false,
        quizPassed: true,
      },
    ],
  }
}

let reqCounter = 0
async function callVideoRoute(lessonId = LESSON_ID) {
  reqCounter += 1
  const { GET } = await import('@/app/api/lessons/[lessonId]/video/route')
  return GET(
    new Request(`http://localhost/api/lessons/${lessonId}/video`, {
      headers: { 'x-forwarded-for': `10.0.0.${reqCounter}` },
    }),
    { params: Promise.resolve({ lessonId }) }
  )
}

describe('Video delivery lock gate (GET /api/lessons/[lessonId]/video)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co'
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key'
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key'
    process.env.NEXT_PUBLIC_BYPASS_EMAILS = ''
    process.env.BUNNY_STREAM_PULL_ZONE_HOST = 'video.archtipsbox.com'
    process.env.BUNNY_STREAM_TOKEN_SECURITY_KEY = 'test-signing-secret'
    process.env.BUNNY_STREAM_FORMAT = 'hls'

    mockGetUser.mockResolvedValue({ data: { user: { id: STUDENT_ID, email: 'student@example.com' } } })
    mockUserRpc.mockResolvedValue({ data: [{ video_source: 'bunny', video_url: VIDEO_GUID }], error: null })
    mockServiceRpc.mockResolvedValue({ data: { allowed: true }, error: null })
    mockProfileRow.mockReturnValue({ role: 'student' })
    mockLessonMetaRow.mockReturnValue({
      lesson_id: LESSON_ID,
      course_id: COURSE_ID,
      module_id: MODULE_2_ID,
      is_preview: false,
    })
  })

  it('returns 403 MODULE_LOCKED even when get_lesson_video RPC succeeds', async () => {
    mockLoadCourseProgression.mockResolvedValueOnce(buildLockedModuleProgression())
    const res = await callVideoRoute()
    const json = await res.json()

    expect(res.status).toBe(403)
    expect(json.code).toBe('MODULE_LOCKED')
    expect(json.missingRequirements).toEqual([
      { type: 'quiz', label: 'Pass the Chapter 1 quiz', targetId: MODULE_1_ID },
    ])
    expect(mockServiceRpc).not.toHaveBeenCalled()
  })

  it('returns 403 COURSE_PREREQUISITE_LOCKED when prerequisite course is incomplete', async () => {
    mockLoadCourseProgression.mockResolvedValueOnce({
      courseId: COURSE_ID,
      prerequisiteLocked: true,
      prerequisiteCourse: { courseId: 'prereq-1', title: 'D5 Level 1', slug: 'd5-level-1', completed: false },
      courseCompleted: false,
      modules: [
        {
          moduleId: MODULE_1_ID,
          title: 'Chapter 1',
          orderIndex: 1,
          unlocked: false,
          completed: false,
          missingRequirements: [
            { type: 'prerequisite_course', label: 'Complete D5 Level 1 to unlock this course', targetId: 'd5-level-1' },
          ],
          ownMissingRequirements: [],
          lessonCount: 1,
          completedLessonCount: 0,
          exerciseCount: 0,
          submittedExerciseCount: 0,
          hasPublishedQuiz: false,
          quizPassed: true,
        },
      ],
    })
    const res = await callVideoRoute()
    const json = await res.json()

    expect(res.status).toBe(403)
    expect(json.code).toBe('COURSE_PREREQUISITE_LOCKED')
    expect(json.prerequisiteCourse?.slug).toBe('d5-level-1')
  })

  it('bypasses locks for preview lessons even when RPC omits is_preview', async () => {
    mockLessonMetaRow.mockReturnValue({
      lesson_id: LESSON_ID,
      course_id: COURSE_ID,
      module_id: MODULE_2_ID,
      is_preview: true,
    })
    const res = await callVideoRoute()
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(json.url).toContain('bcdn_token=')
    expect(mockLoadCourseProgression).not.toHaveBeenCalled()
  })

  it('bypasses locks for admin/instructor roles', async () => {
    mockProfileRow.mockReturnValue({ role: 'admin' })
    const res = await callVideoRoute()
    expect(res.status).toBe(200)
    expect(mockLoadCourseProgression).not.toHaveBeenCalled()
  })

  it('bypasses locks for NEXT_PUBLIC_BYPASS_EMAILS accounts', async () => {
    process.env.NEXT_PUBLIC_BYPASS_EMAILS = 'qa@archtipsbox.com'
    mockGetUser.mockResolvedValue({ data: { user: { id: STUDENT_ID, email: 'qa@archtipsbox.com' } } })
    const res = await callVideoRoute()
    expect(res.status).toBe(200)
    expect(mockLoadCourseProgression).not.toHaveBeenCalled()
  })

  it('allows unlocked chapters and unassigned module_id=NULL lessons mapped to Chapter 1', async () => {
    mockLessonMetaRow.mockReturnValue({
      lesson_id: LESSON_ID,
      course_id: COURSE_ID,
      module_id: null,
      is_preview: false,
    })
    mockLoadCourseProgression.mockResolvedValueOnce(buildLockedModuleProgression())
    const res = await callVideoRoute()
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(json.format).toBe('hls')
    expect(json.url).toContain(VIDEO_GUID)
  })
})
