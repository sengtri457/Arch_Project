import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { wouldCreatePrerequisiteCycle, type CoursePrerequisiteNode } from '@/lib/gamification/prerequisite'
import { getServiceClient, isUuid, requireAdminUser } from '@/lib/gamification/server-access'

export const dynamic = 'force-dynamic'

export async function PUT(request: Request) {
  const supabase = await createClient()
  const admin = await requireAdminUser(supabase)
  if (!admin) {
    return NextResponse.json({ error: 'Admin or instructor access required' }, { status: 403 })
  }

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 })
  }

  const courseId = String(body.course_id ?? '').trim()
  const rawPrereq = body.prerequisite_course_id
  const prerequisiteCourseId =
    rawPrereq === null || rawPrereq === undefined || String(rawPrereq).trim() === ''
      ? null
      : String(rawPrereq).trim()

  if (!isUuid(courseId)) {
    return NextResponse.json({ error: 'Valid course_id UUID is required' }, { status: 400 })
  }
  if (prerequisiteCourseId !== null && !isUuid(prerequisiteCourseId)) {
    return NextResponse.json({ error: 'prerequisite_course_id must be a UUID or null' }, { status: 400 })
  }

  const serviceSupabase = getServiceClient()
  const { data: allCourses, error: fetchErr } = await serviceSupabase
    .from('courses')
    .select('course_id, prerequisite_course_id')

  if (fetchErr) {
    return NextResponse.json({ error: fetchErr.message }, { status: 500 })
  }

  const nodes = (allCourses || []) as CoursePrerequisiteNode[]
  if (!nodes.some((c) => c.course_id === courseId)) {
    return NextResponse.json({ error: 'Course not found' }, { status: 404 })
  }
  if (prerequisiteCourseId !== null && !nodes.some((c) => c.course_id === prerequisiteCourseId)) {
    return NextResponse.json({ error: 'Prerequisite course not found' }, { status: 404 })
  }

  if (wouldCreatePrerequisiteCycle(courseId, prerequisiteCourseId, nodes)) {
    return NextResponse.json(
      { error: 'Circular prerequisite relationship detected' },
      { status: 400 }
    )
  }

  const { data, error } = await serviceSupabase
    .from('courses')
    .update({ prerequisite_course_id: prerequisiteCourseId })
    .eq('course_id', courseId)
    .select('course_id, prerequisite_course_id')
    .maybeSingle()

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ success: true, course: data })
}
