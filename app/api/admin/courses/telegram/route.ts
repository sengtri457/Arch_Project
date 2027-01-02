import { parseTelegramLink } from "@/lib/courses/telegram"
import { ApiError, check, handle, readJson, requireAdmin } from "@/lib/gamification/play-server"
import { isUuid } from "@/lib/gamification/server-access"

export const dynamic = "force-dynamic"

const MIGRATION = "20270102000000_course_telegram_groups.sql"

export async function GET(request: Request) {
  return handle(async () => {
    const service = await requireAdmin()
    const courseId = new URL(request.url).searchParams.get("courseId") ?? ""
    if (!isUuid(courseId)) throw new ApiError(400, "Invalid courseId")
    const row = check(
      await service.from("course_telegram_groups").select("invite_url").eq("course_id", courseId).maybeSingle(),
      MIGRATION
    )
    return { url: row?.invite_url ?? "" }
  })
}

/** Saves the link. An empty link removes the group from the course. */
export async function PUT(request: Request) {
  return handle(async () => {
    const service = await requireAdmin()
    const body = await readJson(request)
    const courseId = String(body.courseId ?? "")
    if (!isUuid(courseId)) throw new ApiError(400, "Invalid courseId")

    if (!String(body.url ?? "").trim()) {
      check(await service.from("course_telegram_groups").delete().eq("course_id", courseId), MIGRATION)
      return { url: "" }
    }
    const url = parseTelegramLink(body.url)
    if (!url) throw new ApiError(400, "Paste a Telegram link, for example https://t.me/+AbCdEfGh1234")
    check(
      await service
        .from("course_telegram_groups")
        .upsert({ course_id: courseId, invite_url: url, updated_at: new Date().toISOString() }),
      MIGRATION
    )
    return { url }
  })
}
