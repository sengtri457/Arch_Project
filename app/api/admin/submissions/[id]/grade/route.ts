import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getServiceClient, isUuid, requireAdminUser } from '@/lib/gamification/server-access'
import { XP_REWARDS } from '@/lib/gamification/types'
import { awardXpEvent } from '@/lib/gamification/xp-service'

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const supabase = await createClient()
    const staff = await requireAdminUser(supabase)
    if (!staff) {
      return NextResponse.json({ error: 'Admin or instructor access required' }, { status: 403 })
    }

    const { id: rawId } = await params
    const submissionId = (rawId || '').trim()
    if (!isUuid(submissionId)) {
      return NextResponse.json({ error: 'Invalid submission ID' }, { status: 400 })
    }

    let body: any
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 })
    }

    const serviceSupabase = getServiceClient()
    const { data: existing, error: fetchErr } = await serviceSupabase
      .from('exercise_submissions')
      .select('submission_id, exercise_id, student_id, exercises ( max_score )')
      .eq('submission_id', submissionId)
      .maybeSingle()

    if (fetchErr || !existing) {
      return NextResponse.json({ error: 'Submission not found' }, { status: 404 })
    }

    const exerciseRel = Array.isArray(existing.exercises)
      ? existing.exercises[0]
      : existing.exercises
    const maxScore = Number(exerciseRel?.max_score ?? 100)
    const parsedScore = Number(body.score)
    if (!Number.isInteger(parsedScore) || parsedScore < 0 || parsedScore > maxScore) {
      return NextResponse.json(
        { error: `Score must be a whole number between 0 and ${maxScore}` },
        { status: 400 }
      )
    }

    const feedback = typeof body.feedback === 'string' ? body.feedback.trim() : ''

    const { data: updated, error: updateErr } = await serviceSupabase
      .from('exercise_submissions')
      .update({
        status: 'graded',
        score: parsedScore,
        instructor_feedback: feedback,
        reviewed_at: new Date().toISOString(),
      })
      .eq('submission_id', submissionId)
      .select()
      .maybeSingle()

    if (updateErr) {
      return NextResponse.json({ error: updateErr.message }, { status: 500 })
    }

    const award = await awardXpEvent(serviceSupabase, {
      studentId: existing.student_id,
      eventType: 'exercise_graded',
      sourceId: existing.exercise_id,
      xpAmount: XP_REWARDS.exercise_graded,
      metadata: { submissionId, score: parsedScore },
    })

    return NextResponse.json({
      success: true,
      submission: updated,
      xpAwarded: award.xpAmount,
    })
  } catch (err: any) {
    console.error('[Admin Grade Submission API] Exception:', err)
    return NextResponse.json(
      { error: err?.message || 'Failed to grade submission' },
      { status: 500 }
    )
  }
}
