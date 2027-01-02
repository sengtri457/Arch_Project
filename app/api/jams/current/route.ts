import { VOTING_HOURS } from "@/lib/gamification/jams"
import { check, ensureWeeklyJam, handle, requirePlayUser } from "@/lib/gamification/play-server"

export const dynamic = "force-dynamic"

/** Unlocked Play users only: names and times of jams that are not finished. */
export async function GET() {
  return handle(async () => {
    const { service } = await requirePlayUser()
    const now = Date.now()
    await ensureWeeklyJam(service, now)
    const rows = check(
      await service
        .from("render_jams")
        .select("jam_id, title, starts_at, ends_at, winner_entry_id, jam_entries!jam_entries_jam_id_fkey(count)")
        .eq("is_published", true)
        .gt("ends_at", new Date(now - VOTING_HOURS * 3_600_000).toISOString())
        .order("starts_at")
        .limit(10)
    )
    return {
      jams: (rows ?? []).map(({ jam_entries, ...jam }) => ({ ...jam, entry_count: jam_entries[0]?.count ?? 0 })),
    }
  })
}
