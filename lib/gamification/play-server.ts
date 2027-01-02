import { NextResponse } from "next/server"
import type { SupabaseClient, User } from "@supabase/supabase-js"
import { createClient } from "@/lib/supabase/server"
import { evaluateBadges, type BadgeStats } from "./badges"
import { buildWeeklyJam } from "./jams"
import { hasFinishedChapter, type PlayAccess } from "./play-access"
import { computeDailyStreak } from "./ranks"
import { getServiceClient, isBypassEmail, requireAdminUser } from "./server-access"

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message)
  }
}

/** Throws a readable error, including when the named migration has not been run yet. */
export function check<T>(
  result: { data: T; error: { message: string; code?: string } | null },
  migration = "20261231000000_gamification_v2.sql"
): T {
  if (!result.error) return result.data
  const { code, message } = result.error
  if (code === "PGRST205" || code === "PGRST202" || code === "42P01") {
    throw new ApiError(503, `This feature is not set up yet. Run migration ${migration}.`)
  }
  console.error("[Play API] Database error:", code, message)
  throw new ApiError(500, "Something went wrong. Please try again.")
}

export async function handle(run: () => Promise<unknown>): Promise<NextResponse> {
  const headers = { "Cache-Control": "no-store" }
  try {
    return NextResponse.json(await run(), { headers })
  } catch (err) {
    if (err instanceof ApiError) {
      return NextResponse.json({ error: err.message }, { status: err.status, headers })
    }
    console.error("[Play API] Exception:", err)
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500, headers })
  }
}

export async function readJson(request: Request): Promise<any> {
  const body = await request.json().catch(() => null)
  if (!body || typeof body !== "object") throw new ApiError(400, "Invalid JSON payload")
  return body
}

export async function getSession(): Promise<{ user: User | null; service: SupabaseClient }> {
  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  return { user: data.user, service: getServiceClient() }
}

export async function requireUser(): Promise<{ user: User; service: SupabaseClient }> {
  const { user, service } = await getSession()
  if (!user) throw new ApiError(401, "Sign in first")
  return { user, service }
}

/** Play opens once the student has finished the lessons in one chapter. Staff skip the lock. */
export async function getPlayAccess(service: SupabaseClient, user: User): Promise<PlayAccess> {
  if (isBypassEmail(user.email)) return { unlocked: true, continueHref: "/courses" }
  const [profileRes, progressRes, enrollmentRes] = await Promise.all([
    service.from("profiles").select("role").eq("id", user.id).maybeSingle(),
    service
      .from("lesson_progress")
      .select("lesson_id, course_id, is_completed")
      .eq("student_id", user.id)
      .order("last_watched_at", { ascending: false }),
    service
      .from("course_enrollments")
      .select("course_id")
      .eq("student_id", user.id)
      .eq("status", "active")
      .order("enrolled_at", { ascending: false })
      .limit(1),
  ])
  const role = check(profileRes)?.role
  if (role === "admin" || role === "instructor") return { unlocked: true, continueHref: "/courses" }

  const progress = check(progressRes) ?? []
  const completed = progress.filter((p) => p.is_completed)
  if (completed.length > 0) {
    const courseIds = [...new Set(completed.map((p) => p.course_id))]
    const [chaptersRes, lessonsRes] = await Promise.all([
      service
        .from("course_modules")
        .select("module_id, course_id, order_index")
        .in("course_id", courseIds)
        .eq("is_published", true),
      service.from("lessons").select("lesson_id, course_id, module_id").in("course_id", courseIds),
    ])
    const done = new Set(completed.map((p) => String(p.lesson_id)))
    if (hasFinishedChapter(check(chaptersRes) ?? [], check(lessonsRes) ?? [], done)) {
      return { unlocked: true, continueHref: "/courses" }
    }
  }

  const courseId = progress[0]?.course_id ?? check(enrollmentRes)?.[0]?.course_id
  const course = courseId
    ? check(await service.from("courses").select("slug").eq("course_id", courseId).maybeSingle())
    : null
  return { unlocked: false, continueHref: course?.slug ? `/courses/${course.slug}/modules` : "/courses" }
}

export async function requirePlayUser(): Promise<{ user: User; service: SupabaseClient }> {
  const session = await requireUser()
  await assertPlayUnlocked(session.service, session.user)
  return session
}

export async function assertPlayUnlocked(service: SupabaseClient, user: User): Promise<void> {
  const { unlocked } = await getPlayAccess(service, user)
  if (!unlocked) throw new ApiError(403, "Finish a chapter to unlock Play")
}

export async function requireAdmin(): Promise<SupabaseClient> {
  const admin = await requireAdminUser(await createClient())
  if (!admin) throw new ApiError(403, "Admin or instructor access required")
  return getServiceClient()
}

/** Public pages and leaderboards show "Dara S." instead of the full account name. */
export function shortName(fullName: string | null | undefined): string {
  const parts = (fullName ?? "").trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return "Student"
  return parts.length === 1 ? parts[0] : `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`
}

export async function loadShortNames(service: SupabaseClient, ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map()
  const rows = check(await service.from("profiles").select("id, full_name").in("id", [...new Set(ids)]))
  return new Map((rows ?? []).map((r: any) => [r.id, shortName(r.full_name)]))
}

/**
 * Keeps one jam on the calendar every week. When no published jam is open or due by the end of the
 * coming weekend, this adds the automatic one. An unpublished weekly jam means "skip this week".
 */
export async function ensureWeeklyJam(service: SupabaseClient, now: number): Promise<void> {
  const jam = buildWeeklyJam(now)
  const planned = check(
    await service
      .from("render_jams")
      .select("jam_id")
      .eq("is_published", true)
      .gt("ends_at", new Date(now).toISOString())
      .lt("starts_at", jam.ends_at)
      .limit(1)
  )
  if (planned?.length) return
  check(await service.from("render_jams").upsert(jam, { onConflict: "jam_id", ignoreDuplicates: true }))
}

async function loadBadgeStats(service: SupabaseClient, studentId: string) {
  const counts: Record<string, number> = {}
  const timestamps: string[] = []
  const courseIds: string[] = []
  const pageSize = 1000
  for (let offset = 0; ; offset += pageSize) {
    const rows =
      check(
        await service
          .from("xp_events")
          .select("event_type, source_id, created_at")
          .eq("student_id", studentId)
          .order("created_at")
          .order("event_id")
          .range(offset, offset + pageSize - 1)
      ) ?? []
    for (const row of rows) {
      counts[row.event_type] = (counts[row.event_type] ?? 0) + 1
      timestamps.push(row.created_at)
      if (row.event_type === "course_completed") courseIds.push(row.source_id)
    }
    if (rows.length < pageSize) break
  }
  const stats: BadgeStats = { counts, longestStreak: computeDailyStreak(timestamps).longestStreak }
  return { stats, courseIds }
}

export interface StudentBadgeRow {
  share_id: string
  badge_id: string
  title: string
  description: string
  earned_at: string
}

/** Saves any newly earned badges, then returns all of them. Safe to call often. */
export async function syncBadges(service: SupabaseClient, studentId: string) {
  const { stats, courseIds } = await loadBadgeStats(service, studentId)
  const courses =
    courseIds.length > 0
      ? check(await service.from("courses").select("course_id, title").in("course_id", courseIds)) ?? []
      : []
  const earned = evaluateBadges(
    stats,
    courses.map((c: any) => ({ id: c.course_id, title: c.title }))
  )
  if (earned.length > 0) {
    check(
      await service.from("student_badges").upsert(
        earned.map((b) => ({ ...b, student_id: studentId })),
        { onConflict: "student_id,badge_id", ignoreDuplicates: true }
      )
    )
  }
  const badges = (check(
    await service
      .from("student_badges")
      .select("share_id, badge_id, title, description, earned_at")
      .eq("student_id", studentId)
      .order("earned_at", { ascending: false })
  ) ?? []) as StudentBadgeRow[]
  return { badges, stats }
}
