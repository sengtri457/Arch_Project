import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { checkStudentCourseEntitlement, getServiceClient } from '@/lib/gamification/server-access'
import { loadCourseProgression } from '@/lib/gamification/xp-service'

export const dynamic = 'force-dynamic'

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ courseId: string }> }
) {
  try {
    const supabase = await createClient()
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser()

    if (authErr || !user) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }

    const { courseId: rawCourseId } = await params
    const courseIdentifier = decodeURIComponent(rawCourseId || '').trim()
    if (!courseIdentifier) {
      return NextResponse.json({ error: 'courseId is required' }, { status: 400 })
    }

    const serviceSupabase = getServiceClient()
    const entitlement = await checkStudentCourseEntitlement(serviceSupabase, user, courseIdentifier)
    if (!entitlement.course) {
      return NextResponse.json({ error: 'Course not found' }, { status: 404 })
    }
    if (!entitlement.hasAccess) {
      return NextResponse.json({ error: 'Course access required' }, { status: 403 })
    }

    const progression = await loadCourseProgression(serviceSupabase, {
      studentId: user.id,
      courseIdOrSlug: entitlement.course.course_id,
      isStaffOrBypass: entitlement.isStaffOrBypass,
    })

    return NextResponse.json(progression, {
      headers: { 'Cache-Control': 'no-store' },
    })
  } catch (err: any) {
    console.error('[Course Progression API] Exception:', err)
    return NextResponse.json(
      { error: err?.message || 'Failed to load course progression' },
      { status: 500 }
    )
  }
}
