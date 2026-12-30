import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  gradeQuizSubmission,
  sanitizeQuizQuestionsForStudent,
  validateStudentQuizAnswers,
} from '@/lib/gamification/quiz'
import type { CourseProgressionResult, QuizQuestion } from '@/lib/gamification/types'

const COURSE_ID = '11111111-1111-4111-8111-111111111111'
const STUDENT_ID = '22222222-2222-4222-8222-222222222222'
const MODULE_1_ID = '44444444-4444-4444-8444-444444444444'
const MODULE_2_ID = '55555555-5555-4555-8555-555555555555'
const QUIZ_ID = '88888888-8888-4888-8888-888888888888'

const sampleQuestions: QuizQuestion[] = [
  { id: 'q1', prompt: 'Best GI setting?', options: ['Low', 'High', 'Off'], correctIndex: 1, explanation: 'High reduces light blotches.' },
  { id: 'q2', prompt: 'Which map controls roughness?', options: ['Albedo', 'Roughness'], correctIndex: 1, explanation: 'Roughness defines glossiness.' },
  { id: 'q3', prompt: 'Key light angle?', options: ['30 deg', '0 deg'], correctIndex: 0, explanation: 'Angled light adds depth.' },
]

const mockGetUser = vi.fn()
const mockEntitlement = vi.fn()
const mockLoadProgression = vi.fn()
const mockAwardXp = vi.fn()
const mockInsertAttempt = vi.fn()
const mockQuizRow = vi.fn()
const mockAttempts = vi.fn()
const mockModuleRow = vi.fn()

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: mockGetUser },
  })),
}))

vi.mock('@/lib/gamification/server-access', async () => {
  const actual = await vi.importActual<typeof import('@/lib/gamification/server-access')>(
    '@/lib/gamification/server-access'
  )
  return {
    ...actual,
    checkStudentCourseEntitlement: (...args: any[]) => mockEntitlement(...args),
    getServiceClient: () => ({
      from: vi.fn((table: string) => ({
        select: vi.fn(() => {
          const builder: any = {
            eq: () => builder,
            maybeSingle: async () => {
              if (table === 'course_modules') return { data: mockModuleRow(), error: null }
              if (table === 'module_quizzes') return { data: mockQuizRow(), error: null }
              return { data: null, error: null }
            },
            then: (onFulfilled: any, onRejected: any) =>
              Promise.resolve({
                data: table === 'quiz_attempts' ? mockAttempts() : [],
                error: null,
              }).then(onFulfilled, onRejected),
          }
          return builder
        }),
        insert: (payload: any) => mockInsertAttempt(payload),
      })),
    }),
  }
})

vi.mock('@/lib/gamification/xp-service', async () => {
  const actual = await vi.importActual<typeof import('@/lib/gamification/xp-service')>(
    '@/lib/gamification/xp-service'
  )
  return {
    ...actual,
    loadCourseProgression: (...args: any[]) => mockLoadProgression(...args),
    awardXpEvent: (...args: any[]) => mockAwardXp(...args),
  }
})

function progressionState(ch2Unlocked: boolean, ch1Unlocked = true): CourseProgressionResult {
  return {
    courseId: COURSE_ID,
    prerequisiteLocked: false,
    prerequisiteCourse: null,
    courseCompleted: false,
    modules: [
      { moduleId: MODULE_1_ID, title: 'Ch 1', orderIndex: 1, unlocked: ch1Unlocked, completed: ch2Unlocked, missingRequirements: [], ownMissingRequirements: [], lessonCount: 1, completedLessonCount: 1, exerciseCount: 0, submittedExerciseCount: 0, hasPublishedQuiz: true, quizPassed: ch2Unlocked },
      { moduleId: MODULE_2_ID, title: 'Ch 2', orderIndex: 2, unlocked: ch2Unlocked, completed: false, missingRequirements: [], ownMissingRequirements: [], lessonCount: 1, completedLessonCount: 0, exerciseCount: 0, submittedExerciseCount: 0, hasPublishedQuiz: false, quizPassed: true },
    ],
  }
}

describe('Quiz helpers (lib/gamification/quiz.ts)', () => {
  it('strips correctIndex and explanation completely for students', () => {
    const sanitized = sanitizeQuizQuestionsForStudent(sampleQuestions)
    expect(sanitized).toEqual([
      { id: 'q1', prompt: 'Best GI setting?', options: ['Low', 'High', 'Off'] },
      { id: 'q2', prompt: 'Which map controls roughness?', options: ['Albedo', 'Roughness'] },
      { id: 'q3', prompt: 'Key light angle?', options: ['30 deg', '0 deg'] },
    ])
    expect(JSON.stringify(sanitized)).not.toContain('correctIndex')
    expect(JSON.stringify(sanitized)).not.toContain('explanation')
  })

  it('validates answer length, integer type, and option bounds', () => {
    expect(validateStudentQuizAnswers([1, 1, 0], sampleQuestions)).toEqual({ ok: true, answers: [1, 1, 0] })
    expect(validateStudentQuizAnswers([1, 1], sampleQuestions).ok).toBe(false)
    expect(validateStudentQuizAnswers([1, 1, 5], sampleQuestions).ok).toBe(false)
    expect(validateStudentQuizAnswers([1, '1', 0], sampleQuestions).ok).toBe(false)
  })

  it('grades strictly against passScorePct without exposing correctIndex', () => {
    const pass = gradeQuizSubmission(sampleQuestions, [1, 1, 0], 80)
    expect(pass.scorePct).toBe(100)
    expect(pass.passed).toBe(true)
    expect(JSON.stringify(pass)).not.toContain('correctIndex')

    const fail = gradeQuizSubmission(sampleQuestions, [0, 1, 0], 80)
    expect(fail.scorePct).toBe(67)
    expect(fail.passed).toBe(false)
    expect(fail.feedback[0].correct).toBe(false)
    expect(fail.feedback[0].explanation).toBe('High reduces light blotches.')
  })
})

describe('Student quiz API routes', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetUser.mockResolvedValue({ data: { user: { id: STUDENT_ID, email: 'student@example.com' } }, error: null })
    mockModuleRow.mockReturnValue({ module_id: MODULE_1_ID, course_id: COURSE_ID, title: 'Chapter 1' })
    mockEntitlement.mockResolvedValue({ hasAccess: true, isStaffOrBypass: false, course: { course_id: COURSE_ID } })
    mockQuizRow.mockReturnValue({
      quiz_id: QUIZ_ID,
      module_id: MODULE_1_ID,
      title: 'Chapter 1 Check',
      pass_score_pct: 80,
      xp_reward: 50,
      is_published: true,
      questions_json: sampleQuestions,
    })
    mockAttempts.mockReturnValue([])
    mockInsertAttempt.mockResolvedValue({ error: null })
    mockAwardXp.mockResolvedValue({ awarded: true, xpAmount: 50 })
    mockLoadProgression.mockResolvedValue(progressionState(false))
  })

  it('GET returns 401 when unauthenticated', async () => {
    mockGetUser.mockResolvedValueOnce({ data: { user: null }, error: null })
    const { GET } = await import('@/app/api/quizzes/[moduleId]/route')
    const res = await GET(new Request('http://localhost'), { params: Promise.resolve({ moduleId: MODULE_1_ID }) })
    expect(res.status).toBe(401)
  })

  it('GET strips answer keys and sets Cache-Control: no-store', async () => {
    mockAttempts.mockReturnValue([{ score_pct: 67, passed: false }])
    const { GET } = await import('@/app/api/quizzes/[moduleId]/route')
    const res = await GET(new Request('http://localhost'), { params: Promise.resolve({ moduleId: MODULE_1_ID }) })
    const raw = await res.text()
    const json = JSON.parse(raw)

    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(raw).not.toContain('correctIndex')
    expect(raw).not.toContain('explanation')
    expect(json.summary).toEqual({ attemptCount: 1, bestScorePct: 67, passed: false })
  })

  it('GET returns { quiz: null } when no published quiz exists', async () => {
    mockQuizRow.mockReturnValue(null)
    const { GET } = await import('@/app/api/quizzes/[moduleId]/route')
    const res = await GET(new Request('http://localhost'), { params: Promise.resolve({ moduleId: MODULE_1_ID }) })
    const json = await res.json()
    expect(res.status).toBe(200)
    expect(json.quiz).toBeNull()
  })

  it('GET and POST return 403 MODULE_LOCKED when module is locked', async () => {
    mockLoadProgression.mockResolvedValue(progressionState(false, false))
    const { GET } = await import('@/app/api/quizzes/[moduleId]/route')
    const getRes = await GET(new Request('http://localhost'), { params: Promise.resolve({ moduleId: MODULE_1_ID }) })
    expect(getRes.status).toBe(403)
    expect((await getRes.json()).code).toBe('MODULE_LOCKED')

    const { POST } = await import('@/app/api/quizzes/[moduleId]/submit/route')
    const postRes = await POST(
      new Request('http://localhost', { method: 'POST', body: JSON.stringify({ answers: [1, 1, 0] }) }),
      { params: Promise.resolve({ moduleId: MODULE_1_ID }) }
    )
    expect(postRes.status).toBe(403)
    expect((await postRes.json()).code).toBe('MODULE_LOCKED')
  })

  it('POST returns 400 for malformed answers', async () => {
    const { POST } = await import('@/app/api/quizzes/[moduleId]/submit/route')
    const res = await POST(
      new Request('http://localhost', { method: 'POST', body: JSON.stringify({ answers: [99] }) }),
      { params: Promise.resolve({ moduleId: MODULE_1_ID }) }
    )
    expect(res.status).toBe(400)
  })

  it('POST awards XP on first pass and reports nextModuleUnlocked, then awards 0 XP on retry', async () => {
    mockLoadProgression
      .mockResolvedValueOnce(progressionState(false))
      .mockResolvedValueOnce(progressionState(true))

    const { POST } = await import('@/app/api/quizzes/[moduleId]/submit/route')
    const firstRes = await POST(
      new Request('http://localhost', { method: 'POST', body: JSON.stringify({ answers: [1, 1, 0] }) }),
      { params: Promise.resolve({ moduleId: MODULE_1_ID }) }
    )
    const firstJson = await firstRes.json()
    expect(firstRes.status).toBe(200)
    expect(firstJson.passed).toBe(true)
    expect(firstJson.xpAwarded).toBe(50)
    expect(firstJson.nextModuleUnlocked).toBe(true)
    expect(firstJson.unlockedModuleId).toBe(MODULE_2_ID)
    expect(mockInsertAttempt).toHaveBeenCalledTimes(1)

    mockAwardXp.mockResolvedValueOnce({ awarded: false, xpAmount: 0 })
    mockLoadProgression
      .mockResolvedValueOnce(progressionState(true))
      .mockResolvedValueOnce(progressionState(true))

    const retryRes = await POST(
      new Request('http://localhost', { method: 'POST', body: JSON.stringify({ answers: [1, 1, 0] }) }),
      { params: Promise.resolve({ moduleId: MODULE_1_ID }) }
    )
    const retryJson = await retryRes.json()
    expect(retryRes.status).toBe(200)
    expect(retryJson.passed).toBe(true)
    expect(retryJson.xpAwarded).toBe(0)
    expect(retryJson.nextModuleUnlocked).toBe(false)
  })

  it('returns 404 for unpublished modules requested by students on GET and POST', async () => {
    mockModuleRow.mockReturnValue({ module_id: MODULE_1_ID, course_id: COURSE_ID, title: 'Draft', is_published: false })
    const { GET } = await import('@/app/api/quizzes/[moduleId]/route')
    const getRes = await GET(new Request('http://localhost'), { params: Promise.resolve({ moduleId: MODULE_1_ID }) })
    expect(getRes.status).toBe(404)

    const { POST } = await import('@/app/api/quizzes/[moduleId]/submit/route')
    const postRes = await POST(
      new Request('http://localhost', { method: 'POST', body: JSON.stringify({ answers: [1, 1, 0] }) }),
      { params: Promise.resolve({ moduleId: MODULE_1_ID }) }
    )
    expect(postRes.status).toBe(404)
  })

  it('rate-limits rapid POST /api/quizzes/[moduleId]/submit calls with 429', async () => {
    const rateLimitedUser = 'rate-limit-student-id'
    mockGetUser.mockResolvedValue({ data: { user: { id: rateLimitedUser, email: 'rl@example.com' } }, error: null })
    const { POST } = await import('@/app/api/quizzes/[moduleId]/submit/route')

    let lastStatus = 200
    for (let i = 0; i < 21; i++) {
      const res = await POST(
        new Request('http://localhost', { method: 'POST', body: JSON.stringify({ answers: [0, 0, 0] }) }),
        { params: Promise.resolve({ moduleId: MODULE_1_ID }) }
      )
      lastStatus = res.status
    }
    expect(lastStatus).toBe(429)
  })
})
