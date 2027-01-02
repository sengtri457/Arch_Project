import { VOTING_HOURS } from "@/lib/gamification/jams"
import { check, ensureWeeklyJam, getSession, handle } from "@/lib/gamification/play-server"

export const dynamic = "force-dynamic"

/** Public: names and times of jams that are not finished, for the Student Work page and dashboard notices. */
export async function GET() {
  const response = await handle(async () => {
    const { service } = await getSession()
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
  // The answer is the same for every visitor, so the CDN may share it for a minute.
  if (response.ok) response.headers.set("Cache-Control", "public, max-age=0, s-maxage=60")
  return response
}
