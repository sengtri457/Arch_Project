import { NextResponse } from 'next/server'
import { revalidatePath, revalidateTag } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { resolveCourseUuid } from '@/lib/courses-data'
import { validateAdminShowcasePayload } from '@/lib/courses/showcase'
import { getServiceClient, isUuid, requireAdminUser } from '@/lib/gamification/server-access'

export const dynamic = 'force-dynamic'

export async function PUT(request: Request) {
  const supabase = await createClient()
  const admin = await requireAdminUser(supabase)
  if (!admin) {
    return NextResponse.json({ error: 'Admin or instructor access required' }, { status: 403 })
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 })
  }

  const validation = validateAdminShowcasePayload(body)
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 })
  }

  const serviceSupabase = getServiceClient()
  const mappedId = resolveCourseUuid(validation.data.courseId)
  const lookupColumn = isUuid(mappedId) ? 'course_id' : 'slug'
  const lookupValue = isUuid(mappedId) ? mappedId : validation.data.courseId

  const { data: course, error: findErr } = await serviceSupabase
    .from('courses')
    .select('course_id, slug')
    .eq(lookupColumn, lookupValue)
    .maybeSingle()

  if (findErr) {
    return NextResponse.json({ error: findErr.message }, { status: 500 })
  }

  if (!course?.course_id) {
    return NextResponse.json({ error: 'Course not found' }, { status: 404 })
  }

  const { data: updated, error: updateErr } = await serviceSupabase
    .from('courses')
    .update({ showcase_projects: validation.data.showcase_projects })
    .eq('course_id', course.course_id)
    .select('course_id, slug, showcase_projects')
    .maybeSingle()

  if (updateErr) {
    if (updateErr.message?.includes('showcase_projects')) {
      return NextResponse.json(
        {
          error:
            'The showcase_projects column does not exist yet. Run supabase/migrations/20261230020000_course_showcase_projects.sql in Supabase SQL Editor first.',
          code: 'MIGRATION_REQUIRED',
        },
        { status: 503 }
      )
    }
    return NextResponse.json({ error: updateErr.message }, { status: 500 })
  }

  try {
    revalidateTag('courses', { expire: 0 })
    if (course.slug) {
      revalidatePath(`/courses/${course.slug}`)
      revalidatePath(`/courses/${course.slug}/modules`)
    }
  } catch {
    // Allow direct invocation in unit tests outside a Next.js request store.
  }

  return NextResponse.json({
    success: true,
    courseId: updated?.course_id || course.course_id,
    showcase_projects: updated?.showcase_projects || validation.data.showcase_projects,
  })
}
