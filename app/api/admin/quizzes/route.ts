import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { validateAdminQuizPayload } from '@/lib/gamification/quiz'
import { getServiceClient, isUuid, requireAdminUser } from '@/lib/gamification/server-access'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const supabase = await createClient()
  const admin = await requireAdminUser(supabase)
  if (!admin) {
    return NextResponse.json({ error: 'Admin or instructor access required' }, { status: 403 })
  }

  const { searchParams } = new URL(request.url)
  const moduleId = searchParams.get('moduleId')?.trim() || ''
  const courseId = searchParams.get('courseId')?.trim() || ''

  const serviceSupabase = getServiceClient()

  if (moduleId) {
    if (!isUuid(moduleId)) {
      return NextResponse.json({ error: 'Invalid moduleId' }, { status: 400 })
    }
    const { data, error } = await serviceSupabase
      .from('module_quizzes')
      .select('*')
      .eq('module_id', moduleId)
      .maybeSingle()

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 })
    }
    return NextResponse.json({ success: true, quiz: data ?? null })
  }

  if (courseId) {
    let resolvedCourseId = courseId
    if (!isUuid(courseId)) {
      const { data: course } = await serviceSupabase
        .from('courses')
        .select('course_id')
        .eq('slug', courseId)
        .maybeSingle()
      if (!course?.course_id) {
        return NextResponse.json({ success: true, quizzes: [] })
      }
      resolvedCourseId = course.course_id
    }

    const { data: modules, error: modErr } = await serviceSupabase
      .from('course_modules')
      .select('module_id')
      .eq('course_id', resolvedCourseId)

    if (modErr) {
      return NextResponse.json({ error: modErr.message }, { status: 500 })
    }
    const moduleIds = (modules || []).map((m: any) => m.module_id)
    if (moduleIds.length === 0) {
      return NextResponse.json({ success: true, quizzes: [] })
    }

    const { data: quizzes, error: quizErr } = await serviceSupabase
      .from('module_quizzes')
      .select('*')
      .in('module_id', moduleIds)

    if (quizErr) {
      return NextResponse.json({ error: quizErr.message }, { status: 500 })
    }
    return NextResponse.json({ success: true, quizzes: quizzes || [] })
  }

  return NextResponse.json({ error: 'moduleId or courseId query parameter is required' }, { status: 400 })
}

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

  const validation = validateAdminQuizPayload(body)
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 })
  }

  const serviceSupabase = getServiceClient()
  const { data: moduleExists } = await serviceSupabase
    .from('course_modules')
    .select('module_id')
    .eq('module_id', validation.data.module_id)
    .maybeSingle()

  if (!moduleExists) {
    return NextResponse.json({ error: 'Module not found' }, { status: 404 })
  }

  const { data, error } = await serviceSupabase
    .from('module_quizzes')
    .upsert(
      {
        ...validation.data,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'module_id' }
    )
    .select()
    .maybeSingle()

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ success: true, quiz: data })
}

export async function DELETE(request: Request) {
  const supabase = await createClient()
  const admin = await requireAdminUser(supabase)
  if (!admin) {
    return NextResponse.json({ error: 'Admin or instructor access required' }, { status: 403 })
  }

  const { searchParams } = new URL(request.url)
  const moduleId = searchParams.get('moduleId')?.trim() || ''
  if (!isUuid(moduleId)) {
    return NextResponse.json({ error: 'Valid moduleId query parameter is required' }, { status: 400 })
  }

  const serviceSupabase = getServiceClient()
  const { error } = await serviceSupabase
    .from('module_quizzes')
    .delete()
    .eq('module_id', moduleId)

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ success: true })
}
