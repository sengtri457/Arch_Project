import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { rateLimit } from '@/lib/rate-limit'
import { isModuleUnlocked } from '@/lib/gamification/progression'
import { gradeQuizSubmission, validateStudentQuizAnswers } from '@/lib/gamification/quiz'
import {
  checkStudentCourseEntitlement,
  getServiceClient,
  isUuid,
} from '@/lib/gamification/server-access'
import { XP_REWARDS, type QuizQuestion, type QuizSubmitResult } from '@/lib/gamification/types'
import {
  awardXpEvent,
  detectNewlyUnlockedModuleId,
  loadCourseProgression,
} from '@/lib/gamification/xp-service'

export const dynamic = 'force-dynamic'

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' }

export async function POST(
  request: Request,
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

    const limiter = rateLimit(`quiz-submit:${user.id}:${moduleId}`, 20, 60_000)
    if (!limiter.ok) {
      return NextResponse.json(
        { error: 'Too many quiz attempts. Please wait a moment before trying again.' },
        {
          status: 429,
          headers: { ...NO_STORE_HEADERS, 'Retry-After': String(limiter.retryAfter) },
        }
      )
    }

    let body: any
    try {
      body = await request.json()
    } catch {
      return NextResponse.json(
        { error: 'Invalid JSON payload' },
        { status: 400, headers: NO_STORE_HEADERS }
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

    const beforeProgression = await loadCourseProgression(serviceSupabase, {
      studentId: user.id,
      courseIdOrSlug: moduleRow.course_id,
      isStaffOrBypass: entitlement.isStaffOrBypass,
    })

    if (beforeProgression.prerequisiteLocked) {
      return NextResponse.json(
        {
          error: 'Complete prerequisite course first',
          code: 'COURSE_PREREQUISITE_LOCKED',
          prerequisiteCourse: beforeProgression.prerequisiteCourse,
          missingRequirements: beforeProgression.modules[0]?.missingRequirements ?? [],
        },
        { status: 403, headers: NO_STORE_HEADERS }
      )
    }

    if (!isModuleUnlocked(beforeProgression, moduleId)) {
      const targetMod = beforeProgression.modules.find((m) => m.moduleId === moduleId)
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
      .select('quiz_id, module_id, pass_score_pct, xp_reward, is_published, questions_json')
      .eq('module_id', moduleId)
      .eq('is_published', true)
      .maybeSingle()

    if (quizErr || !quizRow) {
      return NextResponse.json(
        { error: 'No published quiz found for this module' },
        { status: 404, headers: NO_STORE_HEADERS }
      )
    }

    const questions = Array.isArray(quizRow.questions_json)
      ? (quizRow.questions_json as QuizQuestion[])
      : []
    const validation = validateStudentQuizAnswers(body?.answers, questions)
    if (!validation.ok) {
      return NextResponse.json(
        { error: validation.error },
        { status: 400, headers: NO_STORE_HEADERS }
      )
    }

    const passScorePct = Number(quizRow.pass_score_pct) || 80
    const xpReward = Number(quizRow.xp_reward) || 0
    const graded = gradeQuizSubmission(questions, validation.answers, passScorePct)

    const { error: insertErr } = await serviceSupabase.from('quiz_attempts').insert({
      quiz_id: quizRow.quiz_id,
      student_id: user.id,
      answers_json: validation.answers,
      score_pct: graded.scorePct,
      passed: graded.passed,
    })

    if (insertErr) {
      return NextResponse.json(
        { error: insertErr.message },
        { status: 500, headers: NO_STORE_HEADERS }
      )
    }

    let xpAwarded = 0
    let unlockedModuleId: string | null = null

    if (graded.passed) {
      const quizAward = await awardXpEvent(serviceSupabase, {
        studentId: user.id,
        eventType: 'quiz_passed',
        sourceId: moduleId,
        xpAmount: xpReward,
        metadata: { courseId: moduleRow.course_id, quizId: quizRow.quiz_id, scorePct: graded.scorePct },
      })
      xpAwarded += quizAward.xpAmount

      const afterProgression = await loadCourseProgression(serviceSupabase, {
        studentId: user.id,
        courseIdOrSlug: moduleRow.course_id,
        isStaffOrBypass: entitlement.isStaffOrBypass,
      })

      if (afterProgression.courseCompleted) {
        const courseAward = await awardXpEvent(serviceSupabase, {
          studentId: user.id,
          eventType: 'course_completed',
          sourceId: moduleRow.course_id,
          xpAmount: XP_REWARDS.course_completed,
        })
        xpAwarded += courseAward.xpAmount
      }

      unlockedModuleId = detectNewlyUnlockedModuleId(
        beforeProgression,
        afterProgression,
        moduleId
      )
    }

    const result: QuizSubmitResult = {
      scorePct: graded.scorePct,
      passed: graded.passed,
      passScorePct,
      xpAwarded,
      nextModuleUnlocked: unlockedModuleId !== null,
      unlockedModuleId,
      feedback: graded.feedback,
    }

    return NextResponse.json(result, { status: 200, headers: NO_STORE_HEADERS })
  } catch (err: any) {
    console.error('[Student Quiz Submit API] Exception:', err)
    return NextResponse.json(
      { error: err?.message || 'Failed to submit quiz' },
      { status: 500, headers: NO_STORE_HEADERS }
    )
  }
}
