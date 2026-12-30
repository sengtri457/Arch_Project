import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { isModuleUnlocked } from '@/lib/gamification/progression'
import { sanitizeQuizQuestionsForStudent } from '@/lib/gamification/quiz'
import {
  checkStudentCourseEntitlement,
  getServiceClient,
  isUuid,
} from '@/lib/gamification/server-access'
import type { PublicModuleQuiz, QuizAttemptSummary, QuizQuestion } from '@/lib/gamification/types'
import { loadCourseProgression } from '@/lib/gamification/xp-service'

export const dynamic = 'force-dynamic'

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' }

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ moduleId: string }> }
) {
  try {
    const { moduleId: rawModuleId } = await params
    const moduleId = (rawModuleId || '').trim()
    if (!isUuid(moduleId)) {
      return NextResponse.json({ error: 'Invalid moduleId' }, { status: 400, headers: NO_STORE_HEADERS })
    }

    const supabase = await createClient()
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser()

    if (authErr || !user) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401, headers: NO_STORE_HEADERS }
      )
    }

    const serviceSupabase = getServiceClient()
    const { data: moduleRow, error: modErr } = await serviceSupabase
      .from('course_modules')
      .select('module_id, course_id, title, is_published')
      .eq('module_id', moduleId)
      .maybeSingle()

    if (modErr || !moduleRow) {
      return NextResponse.json(
        { error: 'Module not found' },
        { status: 404, headers: NO_STORE_HEADERS }
      )
    }

    const entitlement = await checkStudentCourseEntitlement(
      serviceSupabase,
      user,
      moduleRow.course_id
    )
    if (!entitlement.hasAccess) {
      return NextResponse.json(
        { error: 'Course access required' },
        { status: 403, headers: NO_STORE_HEADERS }
      )
    }

    if (moduleRow.is_published === false && !entitlement.isStaffOrBypass) {
      return NextResponse.json(
        { error: 'Module not found' },
        { status: 404, headers: NO_STORE_HEADERS }
      )
    }

    const progression = await loadCourseProgression(serviceSupabase, {
      studentId: user.id,
      courseIdOrSlug: moduleRow.course_id,
      isStaffOrBypass: entitlement.isStaffOrBypass,
    })

    if (progression.prerequisiteLocked) {
      return NextResponse.json(
        {
          error: 'Complete prerequisite course first',
          code: 'COURSE_PREREQUISITE_LOCKED',
          prerequisiteCourse: progression.prerequisiteCourse,
          missingRequirements: progression.modules[0]?.missingRequirements ?? [],
        },
        { status: 403, headers: NO_STORE_HEADERS }
      )
    }

    if (!isModuleUnlocked(progression, moduleId)) {
      const targetMod = progression.modules.find((m) => m.moduleId === moduleId)
      return NextResponse.json(
        {
          error: 'Complete previous chapter requirements to unlock this quiz',
          code: 'MODULE_LOCKED',
          missingRequirements: targetMod?.missingRequirements ?? [],
        },
        { status: 403, headers: NO_STORE_HEADERS }
      )
    }

    const { data: quizRow, error: quizErr } = await serviceSupabase
      .from('module_quizzes')
      .select('quiz_id, module_id, title, pass_score_pct, xp_reward, is_published, questions_json')
      .eq('module_id', moduleId)
      .eq('is_published', true)
      .maybeSingle()

    const emptySummary: QuizAttemptSummary = {
      attemptCount: 0,
      bestScorePct: null,
      passed: false,
    }

    if (quizErr || !quizRow) {
      return NextResponse.json(
        { quiz: null, summary: emptySummary },
        { status: 200, headers: NO_STORE_HEADERS }
      )
    }

    const rawQuestions = Array.isArray(quizRow.questions_json)
      ? (quizRow.questions_json as QuizQuestion[])
      : []

    const quiz: PublicModuleQuiz = {
      quizId: quizRow.quiz_id,
      moduleId: quizRow.module_id,
      title: quizRow.title,
      passScorePct: Number(quizRow.pass_score_pct) || 80,
      xpReward: Number(quizRow.xp_reward) || 0,
      questions: sanitizeQuizQuestionsForStudent(rawQuestions),
    }

    const { data: attempts } = await serviceSupabase
      .from('quiz_attempts')
      .select('score_pct, passed')
      .eq('quiz_id', quizRow.quiz_id)
      .eq('student_id', user.id)

    const attemptRows = attempts || []
    const summary: QuizAttemptSummary = {
      attemptCount: attemptRows.length,
      bestScorePct:
        attemptRows.length > 0
          ? Math.max(...attemptRows.map((a: any) => Number(a.score_pct) || 0))
          : null,
      passed: attemptRows.some((a: any) => Boolean(a.passed)),
    }

    return NextResponse.json({ quiz, summary }, { status: 200, headers: NO_STORE_HEADERS })
  } catch (err: any) {
    console.error('[Student Quiz GET API] Exception:', err)
    return NextResponse.json(
      { error: err?.message || 'Failed to load chapter quiz' },
      { status: 500, headers: NO_STORE_HEADERS }
    )
  }
}
