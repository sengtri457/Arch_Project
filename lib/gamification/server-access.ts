import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js'
import { resolveCourseUuid } from '@/lib/courses-data'

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isUuid(value: string): boolean {
  return UUID_REGEX.test(value.trim())
}

export function isBypassEmail(email?: string | null): boolean {
  if (!email) return false
  const normalized = email.trim().toLowerCase()
  const list = (process.env.NEXT_PUBLIC_BYPASS_EMAILS || '')
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean)
  return list.includes(normalized)
}

export function getServiceClient(): SupabaseClient {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
  )
}

export async function requireAdminUser(supabase: SupabaseClient): Promise<User | null> {
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser()
  if (error || !user) return null

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .maybeSingle()

  if (!profile || !['admin', 'instructor'].includes(profile.role)) return null
  return user
}

export interface EntitlementCourseRow {
  course_id: string
  slug: string
  title: string
  required_plan_id: number | null
  prerequisite_course_id?: string | null
}

export interface StudentEntitlementResult {
  hasAccess: boolean
  isStaffOrBypass: boolean
  course: EntitlementCourseRow | null
}

export interface ActiveSubscriptionSummary {
  plan_id: number
  current_period_end: string | null
}

export function getFallbackRequiredPlanId(slug?: string | null): number | null {
  if (slug === 'photoshop-masterclass') return 3
  if (slug && ['d5-masterclass', 'enscape-masterclass', 'indesign-masterclass'].includes(slug)) {
    return 2
  }
  return null
}

export function hasPlanAccessToCourse(
  course: { slug: string; required_plan_id: number | null },
  subscription: ActiveSubscriptionSummary | null | undefined,
  now = new Date()
): boolean {
  const requiredPlanId = course.required_plan_id ?? getFallbackRequiredPlanId(course.slug)
  if (requiredPlanId === null || requiredPlanId === undefined || !subscription || typeof subscription.plan_id !== 'number') {
    return false
  }
  const isUnexpired = Boolean(
    subscription.current_period_end && new Date(subscription.current_period_end) > now
  )
  return isUnexpired && subscription.plan_id >= requiredPlanId
}

export async function checkStudentCourseEntitlement(
  serviceSupabase: SupabaseClient,
  user: Pick<User, 'id' | 'email'>,
  courseIdOrSlug: string
): Promise<StudentEntitlementResult> {
  const trimmed = courseIdOrSlug.trim()
  if (!trimmed) {
    return { hasAccess: false, isStaffOrBypass: false, course: null }
  }

  const mappedUuid = resolveCourseUuid(trimmed)
  const lookupColumn = isUuid(mappedUuid) ? 'course_id' : 'slug'
  const lookupValue = isUuid(mappedUuid) ? mappedUuid : trimmed

  let { data: course, error: courseErr } = await serviceSupabase
    .from('courses')
    .select('course_id, slug, title, required_plan_id, prerequisite_course_id')
    .eq(lookupColumn, lookupValue)
    .maybeSingle()

  // Fall back when the prerequisite_course_id migration has not been applied yet.
  if (courseErr && courseErr.message?.includes('prerequisite_course_id')) {
    const fallback = await serviceSupabase
      .from('courses')
      .select('course_id, slug, title, required_plan_id')
      .eq(lookupColumn, lookupValue)
      .maybeSingle()
    course = fallback.data ? { ...fallback.data, prerequisite_course_id: null } : null
    courseErr = fallback.error
  }

  if (courseErr || !course) {
    return { hasAccess: false, isStaffOrBypass: false, course: null }
  }

  if (isBypassEmail(user.email)) {
    return { hasAccess: true, isStaffOrBypass: true, course }
  }

  const { data: profile } = await serviceSupabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .maybeSingle()

  if (profile?.role === 'admin' || profile?.role === 'instructor') {
    return { hasAccess: true, isStaffOrBypass: true, course }
  }

  const { data: enrollment } = await serviceSupabase
    .from('course_enrollments')
    .select('status')
    .eq('student_id', user.id)
    .eq('course_id', course.course_id)
    .eq('status', 'active')
    .maybeSingle()

  if (enrollment) {
    return { hasAccess: true, isStaffOrBypass: false, course }
  }

  const requiredPlanId = course.required_plan_id ?? getFallbackRequiredPlanId(course.slug)
  if (requiredPlanId !== null && requiredPlanId !== undefined) {
    const { data: sub } = await serviceSupabase
      .from('user_subscriptions')
      .select('plan_id, current_period_end')
      .eq('user_id', user.id)
      .eq('status', 'active')
      .maybeSingle()

    if (hasPlanAccessToCourse(course, sub)) {
      return { hasAccess: true, isStaffOrBypass: false, course }
    }
  }

  return { hasAccess: false, isStaffOrBypass: false, course }
}
