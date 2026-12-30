import { describe, it, expect, vi, beforeEach } from 'vitest'
import { wouldCreatePrerequisiteCycle } from '@/lib/gamification/prerequisite'
import { validateAdminQuizPayload } from '@/lib/gamification/quiz'

const MODULE_ID = '44444444-4444-4444-8444-444444444444'
const COURSE_A_ID = '11111111-1111-4111-8111-111111111111'
const COURSE_B_ID = '22222222-2222-4222-8222-222222222222'

const mockGetUser = vi.fn()
const mockFrom = vi.fn()
const mockServiceFrom = vi.fn()

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: mockGetUser },
    from: mockFrom,
  })),
}))

vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(() => ({
    from: mockServiceFrom,
  })),
}))

describe('wouldCreatePrerequisiteCycle (lib/gamification/prerequisite.ts)', () => {
  it('detects self-links, 2-node loops, and 3-node loops', () => {
    expect(wouldCreatePrerequisiteCycle('A', 'A', [{ course_id: 'A', prerequisite_course_id: null }])).toBe(true)

    const twoNode = [
      { course_id: 'A', prerequisite_course_id: null },
      { course_id: 'B', prerequisite_course_id: 'A' },
    ]
    expect(wouldCreatePrerequisiteCycle('A', 'B', twoNode)).toBe(true)

    const threeNode = [
      { course_id: 'A', prerequisite_course_id: null },
      { course_id: 'B', prerequisite_course_id: 'A' },
      { course_id: 'C', prerequisite_course_id: 'B' },
    ]
    expect(wouldCreatePrerequisiteCycle('A', 'C', threeNode)).toBe(true)
  })

  it('allows valid chains, clearing prerequisites, and ignores unrelated cycles', () => {
    const valid = [
      { course_id: 'A', prerequisite_course_id: null },
      { course_id: 'B', prerequisite_course_id: 'A' },
      { course_id: 'C', prerequisite_course_id: null },
    ]
    expect(wouldCreatePrerequisiteCycle('C', 'B', valid)).toBe(false)
    expect(wouldCreatePrerequisiteCycle('B', null, valid)).toBe(false)

    const unrelatedCycle = [
      { course_id: 'A', prerequisite_course_id: null },
      { course_id: 'X', prerequisite_course_id: 'Y' },
      { course_id: 'Y', prerequisite_course_id: 'X' },
    ]
    expect(wouldCreatePrerequisiteCycle('A', 'X', unrelatedCycle)).toBe(false)
  })
})

describe('validateAdminQuizPayload (lib/gamification/quiz.ts)', () => {
  const validQuestion = {
    id: 'q1',
    prompt: 'What controls reflection sharpness?',
    options: ['Roughness', 'Opacity', 'Scale'],
    correctIndex: 0,
    explanation: 'Lower roughness creates sharper reflections.',
  }

  it('accepts valid 1-question and 5-question payloads with defaults', () => {
    const one = validateAdminQuizPayload({
      module_id: MODULE_ID,
      title: 'Chapter 1 Check',
      questions_json: [validQuestion],
    })
    expect(one.ok).toBe(true)
    if (one.ok) {
      expect(one.data.pass_score_pct).toBe(80)
      expect(one.data.xp_reward).toBe(50)
      expect(one.data.is_published).toBe(true)
    }

    const five = validateAdminQuizPayload({
      module_id: MODULE_ID,
      title: 'Chapter 2 Check',
      pass_score_pct: 60,
      xp_reward: 75,
      is_published: false,
      questions_json: Array.from({ length: 5 }, (_, idx) => ({ ...validQuestion, id: `q${idx + 1}` })),
    })
    expect(five.ok).toBe(true)
  })

  it('rejects invalid titles, scores, XP bounds, question counts, options, and correctIndex', () => {
    const base = { module_id: MODULE_ID, title: 'Valid', questions_json: [validQuestion] }

    expect(validateAdminQuizPayload({ ...base, module_id: 'bad-id' }).ok).toBe(false)
    expect(validateAdminQuizPayload({ ...base, title: '   ' }).ok).toBe(false)
    expect(validateAdminQuizPayload({ ...base, title: 'x'.repeat(151) }).ok).toBe(false)
    expect(validateAdminQuizPayload({ ...base, pass_score_pct: 0 }).ok).toBe(false)
    expect(validateAdminQuizPayload({ ...base, pass_score_pct: 101 }).ok).toBe(false)
    expect(validateAdminQuizPayload({ ...base, xp_reward: -1 }).ok).toBe(false)
    expect(validateAdminQuizPayload({ ...base, xp_reward: 501 }).ok).toBe(false)
    expect(validateAdminQuizPayload({ ...base, questions_json: [] }).ok).toBe(false)
    expect(
      validateAdminQuizPayload({
        ...base,
        questions_json: Array.from({ length: 11 }, (_, idx) => ({ ...validQuestion, id: `q${idx}` })),
      }).ok
    ).toBe(false)
    expect(
      validateAdminQuizPayload({
        ...base,
        questions_json: [{ ...validQuestion, options: ['Only one'], correctIndex: 0 }],
      }).ok
    ).toBe(false)
    expect(
      validateAdminQuizPayload({
        ...base,
        questions_json: [{ ...validQuestion, options: ['A', 'B', 'C', 'D', 'E'], correctIndex: 0 }],
      }).ok
    ).toBe(false)
    expect(
      validateAdminQuizPayload({
        ...base,
        questions_json: [{ ...validQuestion, options: ['A', '  '], correctIndex: 0 }],
      }).ok
    ).toBe(false)
    expect(
      validateAdminQuizPayload({
        ...base,
        questions_json: [{ ...validQuestion, correctIndex: 3 }],
      }).ok
    ).toBe(false)
    expect(
      validateAdminQuizPayload({
        ...base,
        questions_json: [
          { ...validQuestion, id: 'dup-id' },
          { ...validQuestion, id: 'dup-id' },
        ],
      }).ok
    ).toBe(false)
  })
})

describe('Admin quizzes API authorization', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetUser.mockResolvedValue({ data: { user: { id: 'student-1' } }, error: null })
    mockFrom.mockReturnValue({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          maybeSingle: vi.fn(async () => ({ data: { role: 'student' }, error: null })),
        })),
      })),
    })
  })

  it('rejects non-admin/non-instructor requests with 403 on GET, PUT, and DELETE', async () => {
    const { GET, PUT, DELETE } = await import('@/app/api/admin/quizzes/route')

    const getRes = await GET(new Request(`http://localhost/api/admin/quizzes?moduleId=${MODULE_ID}`))
    expect(getRes.status).toBe(403)

    const putRes = await PUT(new Request('http://localhost/api/admin/quizzes', { method: 'PUT', body: '{}' }))
    expect(putRes.status).toBe(403)

    const delRes = await DELETE(new Request(`http://localhost/api/admin/quizzes?moduleId=${MODULE_ID}`, { method: 'DELETE' }))
    expect(delRes.status).toBe(403)
  })

  it('rejects non-admin (403) and circular chains (400) on PUT /api/admin/courses/prerequisite', async () => {
    const { PUT } = await import('@/app/api/admin/courses/prerequisite/route')

    const forbiddenRes = await PUT(
      new Request('http://localhost/api/admin/courses/prerequisite', {
        method: 'PUT',
        body: JSON.stringify({ course_id: COURSE_A_ID, prerequisite_course_id: COURSE_B_ID }),
      })
    )
    expect(forbiddenRes.status).toBe(403)

    mockGetUser.mockResolvedValueOnce({ data: { user: { id: 'admin-1' } }, error: null })
    mockFrom.mockReturnValueOnce({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          maybeSingle: vi.fn(async () => ({ data: { role: 'admin' }, error: null })),
        })),
      })),
    })
    mockServiceFrom.mockReturnValueOnce({
      select: vi.fn(async () => ({
        data: [
          { course_id: COURSE_A_ID, prerequisite_course_id: null },
          { course_id: COURSE_B_ID, prerequisite_course_id: COURSE_A_ID },
        ],
        error: null,
      })),
    })

    const cycleRes = await PUT(
      new Request('http://localhost/api/admin/courses/prerequisite', {
        method: 'PUT',
        body: JSON.stringify({ course_id: COURSE_A_ID, prerequisite_course_id: COURSE_B_ID }),
      })
    )
    expect(cycleRes.status).toBe(400)
  })
})
