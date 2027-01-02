import { check, ensureWeeklyJam, handle, requirePlayUser } from "@/lib/gamification/play-server"

export const dynamic = "force-dynamic"

export async function GET() {
  return handle(async () => {
    const { service } = await requirePlayUser()
    await ensureWeeklyJam(service, Date.now())
    const jams = check(
      await service
        .from("render_jams")
        .select("jam_id, title, brief, reference_image_url, starts_at, ends_at, winner_entry_id")
        .eq("is_published", true)
        .order("starts_at", { ascending: false })
        .limit(30)
    )
    return { jams: jams ?? [] }
  })
}
