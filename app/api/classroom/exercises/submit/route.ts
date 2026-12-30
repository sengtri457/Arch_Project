import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { isModuleUnlocked } from '@/lib/gamification/progression'
import { checkStudentCourseEntitlement, getServiceClient, isUuid } from '@/lib/gamification/server-access'
import { XP_REWARDS } from '@/lib/gamification/types'
import {
  awardXpEvent,
  detectNewlyUnlockedModuleId,
  loadCourseProgression,
} from '@/lib/gamification/xp-service'

export async function POST(request: Request) {
  try {
    const supabase = await createClient()
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser()

    if (authErr || !user) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }

    let body: any
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 })
    }

    const exerciseId = String(body.exerciseId || '').trim()
    const files = Array.isArray(body.files) ? body.files : null
    if (!isUuid(exerciseId) || !files || files.length === 0) {
      return NextResponse.json(
        { error: 'Valid exerciseId and non-empty files array are required' },
        { status: 400 }
      )
    }

    const serviceSupabase = getServiceClient()

    const { data: exerciseRow, error: exErr } = await serviceSupabase
      .from('exercises')
      .select('exercise_id, lesson_id')
      .eq('exercise_id', exerciseId)
      .maybeSingle()

    if (exErr || !exerciseRow) {
      return NextResponse.json({ error: 'Exercise not found' }, { status: 404 })
    }

    const { data: lessonRow, error: lesErr } = await serviceSupabase
      .from('lessons')
      .select('lesson_id, course_id, module_id')
      .eq('lesson_id', exerciseRow.lesson_id)
      .maybeSingle()

    if (lesErr || !lessonRow) {
      return NextResponse.json({ error: 'Lesson not found for exercise' }, { status: 404 })
    }

    const entitlement = await checkStudentCourseEntitlement(
      serviceSupabase,
      user,
      lessonRow.course_id
    )
    if (!entitlement.hasAccess) {
      return NextResponse.json({ error: 'Course access required' }, { status: 403 })
    }

    const beforeProgression = await loadCourseProgression(serviceSupabase, {
      studentId: user.id,
      courseIdOrSlug: lessonRow.course_id,
      isStaffOrBypass: entitlement.isStaffOrBypass,
    })

    if (!entitlement.isStaffOrBypass) {
      if (beforeProgression.prerequisiteLocked) {
        return NextResponse.json(
          {
            error: 'Complete prerequisite course first',
            code: 'COURSE_PREREQUISITE_LOCKED',
            prerequisiteCourse: beforeProgression.prerequisiteCourse,
          },
          { status: 403 }
        )
      }

      const unlocked = lessonRow.module_id
        ? isModuleUnlocked(beforeProgression, lessonRow.module_id)
        : (beforeProgression.modules[0]?.unlocked ?? true)

      if (!unlocked) {
        return NextResponse.json(
          {
            error: 'Complete previous chapter requirements to submit this exercise',
            code: 'MODULE_LOCKED',
          },
          { status: 403 }
        )
      }
    }

    const { data: submission, error: insertErr } = await serviceSupabase
      .from('exercise_submissions')
      .insert({
        exercise_id: exerciseId,
        student_id: user.id,
        submission_files_json: files,
        status: 'submitted',
      })
      .select()
      .maybeSingle()

    if (insertErr) {
      return NextResponse.json({ error: insertErr.message }, { status: 500 })
    }

    const submitAward = await awardXpEvent(serviceSupabase, {
      studentId: user.id,
      eventType: 'exercise_submitted',
      sourceId: exerciseId,
      xpAmount: XP_REWARDS.exercise_submitted,
      metadata: { courseId: lessonRow.course_id, lessonId: lessonRow.lesson_id },
    })

    const afterProgression = await loadCourseProgression(serviceSupabase, {
      studentId: user.id,
      courseIdOrSlug: lessonRow.course_id,
      isStaffOrBypass: entitlement.isStaffOrBypass,
    })

    let totalXpAwarded = submitAward.xpAmount
    if (afterProgression.courseCompleted) {
      const courseAward = await awardXpEvent(serviceSupabase, {
        studentId: user.id,
        eventType: 'course_completed',
        sourceId: lessonRow.course_id,
        xpAmount: XP_REWARDS.course_completed,
      })
      totalXpAwarded += courseAward.xpAmount
    }

    const unlockedNextModuleId = detectNewlyUnlockedModuleId(
      beforeProgression,
      afterProgression,
      lessonRow.module_id
    )

    return NextResponse.json({
      success: true,
      submission,
      xpAwarded: totalXpAwarded,
      unlockedNextModuleId,
    })
  } catch (err: any) {
    console.error('[Exercise Submit API] Exception:', err)
    return NextResponse.json(
      { error: err?.message || 'Failed to submit exercise' },
      { status: 500 }
    )
  }
}
