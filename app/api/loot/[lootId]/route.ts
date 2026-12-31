import { NextResponse } from "next/server"
import { ApiError, check, handle, requireUser } from "@/lib/gamification/play-server"
import { checkStudentCourseEntitlement, isUuid } from "@/lib/gamification/server-access"
import { loadCourseProgression } from "@/lib/gamification/xp-service"

export const dynamic = "force-dynamic"

/** Sends the student to the file only after checking course access and chapter completion. */
export async function GET(_request: Request, { params }: { params: Promise<{ lootId: string }> }) {
  let assetUrl = ""
  const response = await handle(async () => {
    const { user, service } = await requireUser()
    const { lootId } = await params
    if (!isUuid(lootId)) throw new ApiError(404, "Loot not found")
    const loot = check(
      await service
        .from("module_loot")
        .select("module_id, asset_url, course_modules(course_id)")
        .eq("loot_id", lootId)
        .eq("is_published", true)
        .maybeSingle()
    )
    const courseId = (loot?.course_modules as any)?.course_id
    if (!loot || !courseId) throw new ApiError(404, "Loot not found")

    const access = await checkStudentCourseEntitlement(service, user, courseId)
    if (!access.hasAccess) throw new ApiError(403, "Enroll in this course first")
    if (!access.isStaffOrBypass) {
      const progression = await loadCourseProgression(service, {
        studentId: user.id,
        courseIdOrSlug: courseId,
        isStaffOrBypass: false,
      })
      const status = progression.modules.find((m) => m.moduleId === loot.module_id)
      if (!status?.completed || !status.unlocked) {
        throw new ApiError(403, "Finish this chapter to unlock the file")
      }
    }
    assetUrl = loot.asset_url
    return {}
  })
  return assetUrl
    ? NextResponse.redirect(assetUrl, { status: 302, headers: { "Cache-Control": "no-store" } })
    : response
}
