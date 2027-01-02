import { loadArcadeConfig } from "@/lib/gamification/arcade-config"
import { DRILL_MAX_MS, getPlayableConfig, gradeDrill, pickDrill, type Shortcut } from "@/lib/gamification/hotkeys"
import {
  ApiError,
  check,
  handle,
  loadShortNames,
  readJson,
  requirePlayUser,
} from "@/lib/gamification/play-server"
import { toPhnomPenhDayKey } from "@/lib/gamification/learning-path"
import { isUuid } from "@/lib/gamification/server-access"
import { PLAY_XP } from "@/lib/gamification/types"
import { awardXpEvent } from "@/lib/gamification/xp-service"
import { rateLimit } from "@/lib/rate-limit"

export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  return handle(async () => {
    const { user, service } = await requirePlayUser()
    const software = new URL(request.url).searchParams.get("software")
    if (!software) throw new ApiError(400, "Unknown software")
    const rows =
      check(
        await service
          .from("hotkey_runs")
          .select("student_id, score, correct, duration_ms")
          .eq("software", software)
          .not("finished_at", "is", null)
          .order("score", { ascending: false })
          .limit(500)
      ) ?? []

    const best = new Map<string, any>()
    for (const row of rows) if (!best.has(row.student_id)) best.set(row.student_id, row)
    const top = [...best.values()].slice(0, 10)
    const names = await loadShortNames(service, top.map((r) => r.student_id))
    return {
      leaderboard: top.map((r) => ({
        name: names.get(r.student_id) ?? "Student",
        score: r.score,
        correct: r.correct,
        durationMs: r.duration_ms,
        isMe: r.student_id === user.id,
      })),
    }
  })
}

export async function POST(request: Request) {
  return handle(async () => {
    const { user, service } = await requirePlayUser()
    if (!rateLimit(`arcade:${user.id}`, 30, 60_000).ok) {
      throw new ApiError(429, "Slow down a little, then try again")
    }
    const body = await readJson(request)

    if (body.action === "start") {
      const config = getPlayableConfig((await loadArcadeConfig(service)).config)
      const program = config.software.find((p) => p.id === body.software)
      if (!program) throw new ApiError(400, "This software is no longer in the Arcade. Refresh the page.")
      const shortcuts = pickDrill(program.shortcuts, config.drillLength)
      const run = check(
        await service
          .from("hotkey_runs")
          // The run keeps its own copy, so an admin edit cannot change a game in progress.
          .insert({ student_id: user.id, software: program.id, shortcut_ids: shortcuts })
          .select("run_id")
          .single()
      )
      return { runId: run!.run_id, shortcuts, passPct: config.passPct }
    }

    if (body.action !== "finish" || !isUuid(String(body.runId ?? "")) || !Array.isArray(body.answers)) {
      throw new ApiError(400, "Invalid request")
    }
    const run = check(
      await service
        .from("hotkey_runs")
        .select("software, shortcut_ids, started_at, finished_at")
        .eq("run_id", body.runId)
        .eq("student_id", user.id)
        .maybeSingle()
    )
    if (!run) throw new ApiError(404, "Drill not found")
    if (run.finished_at) throw new ApiError(409, "This drill is already finished")

    const now = new Date()
    const durationMs = now.getTime() - new Date(run.started_at).getTime()
    if (durationMs > DRILL_MAX_MS) throw new ApiError(410, "This drill expired. Start a new one.")

    const shortcuts: Shortcut[] = run.shortcut_ids
    // Runs started before this format stored only ids.
    if (shortcuts.some((s) => typeof s?.combo !== "string")) throw new ApiError(410, "This drill expired. Start a new one.")

    const { config } = await loadArcadeConfig(service)
    const result = gradeDrill(shortcuts, body.answers, durationMs, config.passPct)
    const saved = check(
      await service
        .from("hotkey_runs")
        .update({
          correct: result.correct,
          score: result.score,
          duration_ms: durationMs,
          finished_at: now.toISOString(),
        })
        .eq("run_id", body.runId)
        .is("finished_at", null)
        .select("run_id")
    )
    if (!saved?.length) throw new ApiError(409, "This drill is already finished")

    // XP once per software per day, so repeating a drill cannot farm ranks.
    const xp = result.passed
      ? await awardXpEvent(service, {
          studentId: user.id,
          eventType: "hotkey_drill",
          sourceId: `${run.software}:${toPhnomPenhDayKey(now)}`,
          xpAmount: PLAY_XP.hotkey_drill,
        })
      : null
    return { ...result, durationMs, xpAwarded: xp?.awarded ? xp.xpAmount : 0 }
  })
}
