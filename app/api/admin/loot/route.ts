import { ApiError, check, handle, readJson, requireAdmin } from "@/lib/gamification/play-server"
import { isUuid } from "@/lib/gamification/server-access"

export const dynamic = "force-dynamic"

const FILE_TYPES = ["archive", "pdf", "preset", "image", "generic"]

export async function GET() {
  return handle(async () => {
    const service = await requireAdmin()
    const [courses, modules, loot] = await Promise.all([
      service.from("courses").select("course_id, title").order("title"),
      service.from("course_modules").select("module_id, course_id, title, order_index").order("order_index"),
      service.from("module_loot").select("*").order("created_at"),
    ])
    return { courses: check(courses) ?? [], modules: check(modules) ?? [], loot: check(loot) ?? [] }
  })
}

export async function PUT(request: Request) {
  return handle(async () => {
    const service = await requireAdmin()
    const body = await readJson(request)
    const title = String(body.title ?? "").trim().slice(0, 120)
    const assetUrl = String(body.asset_url ?? "").trim()
    if (!isUuid(String(body.module_id ?? ""))) throw new ApiError(400, "Choose a chapter")
    if (!title) throw new ApiError(400, "Title is required")
    if (!URL.canParse(assetUrl) || new URL(assetUrl).protocol !== "https:") {
      throw new ApiError(400, "File link must start with https://")
    }
    const row = {
      module_id: body.module_id,
      title,
      description: String(body.description ?? "").trim().slice(0, 500) || null,
      file_type: FILE_TYPES.includes(body.file_type) ? body.file_type : "generic",
      asset_url: assetUrl,
      is_published: body.is_published !== false,
    }
    if (body.loot_id) {
      if (!isUuid(String(body.loot_id))) throw new ApiError(400, "Invalid loot_id")
      check(await service.from("module_loot").update(row).eq("loot_id", body.loot_id))
    } else {
      check(await service.from("module_loot").insert(row))
    }
    return { success: true }
  })
}

export async function DELETE(request: Request) {
  return handle(async () => {
    const service = await requireAdmin()
    const lootId = new URL(request.url).searchParams.get("lootId") ?? ""
    if (!isUuid(lootId)) throw new ApiError(400, "Invalid lootId")
    check(await service.from("module_loot").delete().eq("loot_id", lootId))
    return { success: true }
  })
}
