import { getJamPhase } from "@/lib/gamification/jams"
import {
  ApiError,
  assertPlayUnlocked,
  check,
  handle,
  loadShortNames,
  readJson,
  requireUser,
} from "@/lib/gamification/play-server"
import { isOwnUpload } from "@/lib/gamification/portfolio"
import { isUuid } from "@/lib/gamification/server-access"
import { PLAY_XP } from "@/lib/gamification/types"
import { awardXpEvent } from "@/lib/gamification/xp-service"
import type { SupabaseClient } from "@supabase/supabase-js"

export const dynamic = "force-dynamic"

type Context = { params: Promise<{ jamId: string }> }

async function loadJam(service: SupabaseClient, jamId: string) {
  if (!isUuid(jamId)) throw new ApiError(404, "Jam not found")
  const jam = check(
    await service
      .from("render_jams")
      .select("jam_id, title, brief, reference_image_url, starts_at, ends_at, winner_entry_id")
      .eq("jam_id", jamId)
      .eq("is_published", true)
      .maybeSingle()
  )
  if (!jam) throw new ApiError(404, "Jam not found")
  return { ...jam, phase: getJamPhase(jam, Date.now()) }
}

export async function GET(_request: Request, { params }: Context) {
  return handle(async () => {
    const { user, service } = await requireUser()
    const jam = await loadJam(service, (await params).jamId)

    const [entriesRes, votesRes] = await Promise.all([
      service
        .from("jam_entries")
        .select("entry_id, student_id, title, image_url, software_used")
        .eq("jam_id", jam.jam_id)
        .eq("is_hidden", false)
        .order("created_at"),
      service.from("jam_votes").select("entry_id, student_id").eq("jam_id", jam.jam_id),
    ])
    const entries = check(entriesRes) ?? []
    const votes = check(votesRes) ?? []

    // Other entries stay hidden until the deadline so nobody can copy them.
    const visible = entries.filter(
      (e) => jam.phase === "voting" || jam.phase === "closed" || e.student_id === user.id
    )
    const names = await loadShortNames(service, visible.map((e) => e.student_id))
    return {
      jam,
      entryCount: entries.length,
      myVote: votes.find((v) => v.student_id === user.id)?.entry_id ?? null,
      entries: visible.map((e) => ({
        entryId: e.entry_id,
        title: e.title,
        imageUrl: e.image_url,
        software: e.software_used,
        author: names.get(e.student_id) ?? "Student",
        isMine: e.student_id === user.id,
        // Counts appear after voting closes so early votes do not sway the rest.
        votes: jam.phase === "closed" ? votes.filter((v) => v.entry_id === e.entry_id).length : null,
      })),
    }
  })
}

export async function POST(request: Request, { params }: Context) {
  return handle(async () => {
    const { user, service } = await requireUser()
    const jam = await loadJam(service, (await params).jamId)
    const body = await readJson(request)

    // Everyone with an account can see jams and vote. Entering one needs Play to be unlocked.
    if (body.action === "submit") {
      await assertPlayUnlocked(service, user)
      if (jam.phase !== "live") throw new ApiError(409, "This jam is not accepting entries")
      const title = String(body.title ?? "").trim().slice(0, 100)
      if (!title) throw new ApiError(400, "Give your render a title")
      if (!isOwnUpload(body.imageUrl, user.id, process.env.NEXT_PUBLIC_SUPABASE_URL!)) {
        throw new ApiError(400, "Upload your render image first")
      }
      check(
        await service.from("jam_entries").upsert(
          {
            jam_id: jam.jam_id,
            student_id: user.id,
            title,
            image_url: body.imageUrl,
            software_used: String(body.software ?? "").trim().slice(0, 80) || null,
          },
          { onConflict: "jam_id,student_id" }
        )
      )
      const xp = await awardXpEvent(service, {
        studentId: user.id,
        eventType: "jam_entered",
        sourceId: jam.jam_id,
        xpAmount: PLAY_XP.jam_entered,
      })
      return { xpAwarded: xp.awarded ? xp.xpAmount : 0 }
    }

    if (body.action === "vote") {
      if (jam.phase !== "voting") throw new ApiError(409, "Voting is not open")
      const entryId = String(body.entryId ?? "")
      const entry = isUuid(entryId)
        ? check(
            await service
              .from("jam_entries")
              .select("student_id")
              .eq("entry_id", entryId)
              .eq("jam_id", jam.jam_id)
              .eq("is_hidden", false)
              .maybeSingle()
          )
        : null
      if (!entry) throw new ApiError(404, "Entry not found")
      if (entry.student_id === user.id) throw new ApiError(400, "You cannot vote for your own render")
      check(
        await service
          .from("jam_votes")
          .upsert(
            { jam_id: jam.jam_id, student_id: user.id, entry_id: entryId },
            { onConflict: "jam_id,student_id" }
          )
      )
      return { success: true }
    }

    throw new ApiError(400, "Invalid request")
  })
}
