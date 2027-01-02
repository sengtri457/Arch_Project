import type { CourseGroup } from "@/lib/courses/telegram"
import { check, handle, requireUser } from "@/lib/gamification/play-server"
import { checkStudentCourseEntitlement } from "@/lib/gamification/server-access"

export const dynamic = "force-dynamic"

/** Telegram groups of the courses the signed-in student can open. */
export async function GET() {
  return handle(async () => {
    const { user, service } = await requireUser()
    const rows = check(
      await service.from("course_telegram_groups").select("course_id, invite_url"),
      "20270102000000_course_telegram_groups.sql"
    ) ?? []
    const groups = await Promise.all(
      rows.map(async (row): Promise<CourseGroup | null> => {
        const { hasAccess, course } = await checkStudentCourseEntitlement(service, user, row.course_id)
        return hasAccess && course ? { courseId: row.course_id, title: course.title, url: row.invite_url } : null
      })
    )
    return {
      groups: groups.filter((group) => group !== null).sort((a, b) => a.title.localeCompare(b.title)),
    }
  })
}
