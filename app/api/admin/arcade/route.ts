import { ARCADE_MIGRATION, loadArcadeConfig } from "@/lib/gamification/arcade-config"
import { parseArcadeConfig, type ArcadeConfig } from "@/lib/gamification/hotkeys"
import { ApiError, check, handle, readJson, requireAdmin } from "@/lib/gamification/play-server"

export const dynamic = "force-dynamic"

export async function GET() {
  return handle(async () => loadArcadeConfig(await requireAdmin()))
}

/** Saves the whole config. `version` is the one the admin page loaded, so two admins cannot overwrite each other. */
export async function PUT(request: Request) {
  return handle(async () => {
    const service = await requireAdmin()
    const body = await readJson(request)
    if (!Number.isInteger(body.version) || body.version < 0) throw new ApiError(400, "Invalid version")
    let config: ArcadeConfig
    try {
      config = parseArcadeConfig(body.config)
    } catch (err) {
      throw new ApiError(400, (err as Error).message)
    }

    const version = body.version + 1
    const row = { config, version, updated_at: new Date().toISOString() }
    const table = service.from("arcade_config")
    const saved = check(
      body.version === 0
        ? await table.upsert({ id: 1, ...row }, { onConflict: "id", ignoreDuplicates: true }).select("version")
        : await table.update(row).eq("id", 1).eq("version", body.version).select("version"),
      ARCADE_MIGRATION
    )
    if (!saved?.length) throw new ApiError(409, "Another admin changed this list. Refresh the page, then try again.")
    return { config, version }
  })
}
