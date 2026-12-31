import { getJamPhase, isWeeklyJamId, parseJamInput } from "@/lib/gamification/jams"
import {
  ApiError,
  check,
  ensureWeeklyJam,
  handle,
  loadShortNames,
  readJson,
  requireAdmin,
} from "@/lib/gamification/play-server"
import { isUuid } from "@/lib/gamification/server-access"
import { PLAY_XP } from "@/lib/gamification/types"
import { awardXpEvent } from "@/lib/gamification/xp-service"

export const dynamic = "force-dynamic"

function requireId(value: unknown, name: string): string {
  const id = String(value ?? "")
  if (!isUuid(id)) throw new ApiError(400, `Invalid ${name}`)
  return id
}

export async function GET() {
  return handle(async () => {
    const service = await requireAdmin()
    await ensureWeeklyJam(service, Date.now())
    const jams =
      check(await service.from("render_jams").select("*").order("starts_at", { ascending: false }).limit(50)) ?? []
    if (jams.length === 0) return { jams: [] }
    const ids = jams.map((j) => j.jam_id)
    const [entriesRes, votesRes] = await Promise.all([
      service.from("jam_entries").select("*").in("jam_id", ids).order("created_at"),
      service.from("jam_votes").select("entry_id").in("jam_id", ids),
    ])
    const entries = check(entriesRes) ?? []
    const votes = check(votesRes) ?? []
    const names = await loadShortNames(service, entries.map((e) => e.student_id))
    return {
      jams: jams.map((jam) => ({
        ...jam,
        entries: entries
          .filter((e) => e.jam_id === jam.jam_id)
          .map((e) => ({
            entry_id: e.entry_id,
            title: e.title,
            image_url: e.image_url,
            is_hidden: e.is_hidden,
            author: names.get(e.student_id) ?? "Student",
            votes: votes.filter((v) => v.entry_id === e.entry_id).length,
          })),
      })),
    }
  })
}

export async function PUT(request: Request) {
  return handle(async () => {
    const service = await requireAdmin()
    const body = await readJson(request)
    const parsed = parseJamInput(body)
    if (!parsed.ok) throw new ApiError(400, parsed.error)
    if (body.jam_id) {
      check(await service.from("render_jams").update(parsed.data).eq("jam_id", requireId(body.jam_id, "jam_id")))
    } else {
      check(await service.from("render_jams").insert(parsed.data))
    }
    return { success: true }
  })
}

export async function POST(request: Request) {
  return handle(async () => {
    const service = await requireAdmin()
    const body = await readJson(request)
    const entryId = requireId(body.entry_id, "entry_id")
    const entry = check(
      await service.from("jam_entries").select("jam_id, student_id, is_hidden").eq("entry_id", entryId).maybeSingle()
    )
    if (!entry) throw new ApiError(404, "Entry not found")
    const jam = check(
      await service.from("render_jams").select("starts_at, ends_at, winner_entry_id").eq("jam_id", entry.jam_id).single()
    )!

    if (body.action === "set_hidden") {
      if (body.hidden && jam.winner_entry_id === entryId) throw new ApiError(409, "The winning entry cannot be hidden")
      check(await service.from("jam_entries").update({ is_hidden: Boolean(body.hidden) }).eq("entry_id", entryId))
      return { success: true }
    }

    if (body.action === "pick_winner") {
      const phase = getJamPhase(jam, Date.now())
      if (phase === "upcoming" || phase === "live") throw new ApiError(409, "Wait until the jam ends")
      if (entry.is_hidden) throw new ApiError(409, "Show this entry before you pick it")
      if (jam.winner_entry_id === entryId) return { success: true }
      check(await service.from("render_jams").update({ winner_entry_id: entryId }).eq("jam_id", entry.jam_id))
      // A corrected pick moves the bonus XP and badge to the new winner.
      const previous = check(
        await service
          .from("xp_events")
          .delete()
          .eq("event_type", "jam_won")
          .eq("source_id", entry.jam_id)
          .neq("student_id", entry.student_id)
          .select("student_id")
      )
      for (const row of previous ?? []) {
        const others = check(
          await service
            .from("xp_events")
            .select("event_id")
            .eq("student_id", row.student_id)
            .eq("event_type", "jam_won")
            .limit(1)
        )
        if (!others?.length) {
          check(
            await service.from("student_badges").delete().eq("student_id", row.student_id).eq("badge_id", "jam-winner")
          )
        }
      }
      await awardXpEvent(service, {
        studentId: entry.student_id,
        eventType: "jam_won",
        sourceId: entry.jam_id,
        xpAmount: PLAY_XP.jam_won,
      })
      return { success: true }
    }

    throw new ApiError(400, "Invalid request")
  })
}

export async function DELETE(request: Request) {
  return handle(async () => {
    const service = await requireAdmin()
    const jamId = requireId(new URL(request.url).searchParams.get("jamId"), "jamId")
    if (isWeeklyJamId(jamId)) {
      const jam = check(await service.from("render_jams").select("ends_at").eq("jam_id", jamId).maybeSingle())
      // Deleting it would only make the next visit create it again.
      if (jam && new Date(jam.ends_at).getTime() > Date.now()) {
        throw new ApiError(409, 'This is the automatic weekly jam. To skip this week, edit it and untick "Show to students".')
      }
    }
    check(await service.from("render_jams").delete().eq("jam_id", jamId))
    return { success: true }
  })
}
