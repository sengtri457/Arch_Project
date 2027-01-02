import { ApiError, check, handle, requirePlayUser, requireUser } from "@/lib/gamification/play-server"
import { checkStudentCourseEntitlement, isUuid } from "@/lib/gamification/server-access"
import type { SkillTreeCourse } from "@/lib/gamification/skill-tree"
import { loadCourseProgression } from "@/lib/gamification/xp-service"

export const dynamic = "force-dynamic"

/**
 * Full skill tree requires Play unlock.
 * Single-course mode (?courseId=) checks course entitlement so enrolled students can use LootVault before finishing Chapter 1.
 * Loot file links are never included.
 */
export async function GET(request: Request) {
  return handle(async () => {
    const courseId = new URL(request.url).searchParams.get("courseId")
    if (courseId && !isUuid(courseId)) throw new ApiError(400, "Invalid courseId")

    const { user, service } = courseId ? await requireUser() : await requirePlayUser()
    if (courseId) {
      const courseAccess = await checkStudentCourseEntitlement(service, user, courseId)
      if (!courseAccess.hasAccess) throw new ApiError(403, "Enroll in this course first")
    }

    let query = service
      .from("courses")
      .select("course_id, slug, title, difficulty, prerequisite_course_id")
      .eq("is_published", true)
      .order("created_at")
      .order("title")
    if (courseId) query = query.eq("course_id", courseId)
    const courses = check(await query) ?? []
    if (courses.length === 0) return { courses: [] }

    const modules =
      check(
        await service
          .from("course_modules")
          .select("module_id, course_id, title, order_index")
          .in("course_id", courses.map((c) => c.course_id))
          .eq("is_published", true)
          .order("order_index")
      ) ?? []
    const loot =
      modules.length > 0
        ? check(
            await service
              .from("module_loot")
              .select("loot_id, module_id, title, description, file_type")
              .in("module_id", modules.map((m) => m.module_id))
              .eq("is_published", true)
              .order("created_at")
          ) ?? []
        : []

    const result = await Promise.all(
      courses.map(async (course): Promise<SkillTreeCourse> => {
        const access = user ? await checkStudentCourseEntitlement(service, user, course.course_id) : null
        const isStaff = access?.isStaffOrBypass ?? false
        const hasAccess = access?.hasAccess ?? false
        const progression = user
          ? await loadCourseProgression(service, {
              studentId: user.id,
              courseIdOrSlug: course.course_id,
              isStaffOrBypass: isStaff,
            })
          : null
        return {
          courseId: course.course_id,
          slug: course.slug,
          title: course.title,
          difficulty: course.difficulty,
          prerequisiteCourseId: course.prerequisite_course_id ?? null,
          hasAccess,
          prerequisiteLocked: progression?.prerequisiteLocked ?? false,
          completed: hasAccess && (progression?.courseCompleted ?? false),
          modules: modules
            .filter((m) => m.course_id === course.course_id)
            .map((m) => {
              const status = progression?.modules.find((s) => s.moduleId === m.module_id)
              const completed = hasAccess && (status?.completed ?? false)
              return {
                moduleId: m.module_id,
                title: m.title,
                orderIndex: m.order_index,
                unlocked: hasAccess && (status?.unlocked ?? false),
                completed,
                loot: loot
                  .filter((l) => l.module_id === m.module_id)
                  .map((l) => ({
                    lootId: l.loot_id,
                    title: l.title,
                    description: l.description,
                    fileType: l.file_type,
                    unlocked: isStaff || (completed && (status?.unlocked ?? false)),
                  })),
              }
            }),
        }
      })
    )
    return { courses: result }
  })
}
