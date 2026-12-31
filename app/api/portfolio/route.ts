import type { SupabaseClient } from "@supabase/supabase-js"
import { ApiError, check, handle, readJson, requireUser, syncBadges } from "@/lib/gamification/play-server"
import {
  buildPortfolioQuest,
  HANDLE_REGEX,
  isOwnUpload,
  MAX_PORTFOLIO_ITEMS,
  type PortfolioRow,
} from "@/lib/gamification/portfolio"
import { isUuid } from "@/lib/gamification/server-access"
import { PLAY_XP } from "@/lib/gamification/types"
import { awardXpEvent } from "@/lib/gamification/xp-service"

export const dynamic = "force-dynamic"

async function loadState(service: SupabaseClient, studentId: string) {
  const [portfolioRes, itemsRes, { badges }] = await Promise.all([
    service.from("portfolios").select("handle, headline, bio, is_public").eq("student_id", studentId).maybeSingle(),
    service
      .from("portfolio_items")
      .select("item_id, title, description, image_url, software_used")
      .eq("student_id", studentId)
      .order("created_at"),
    syncBadges(service, studentId),
  ])
  const portfolio = check(portfolioRes) as PortfolioRow | null
  const items = check(itemsRes) ?? []
  const quest = buildPortfolioQuest({ portfolio, itemCount: items.length, badgeCount: badges.length })
  const xp = quest.completed
    ? await awardXpEvent(service, {
        studentId,
        eventType: "portfolio_quest_completed",
        sourceId: "v1",
        xpAmount: PLAY_XP.portfolio_quest_completed,
      })
    : null
  return { portfolio, items, quest, xpAwarded: xp?.awarded ? xp.xpAmount : 0 }
}

export async function GET() {
  return handle(async () => {
    const { user, service } = await requireUser()
    return loadState(service, user.id)
  })
}

export async function PUT(request: Request) {
  return handle(async () => {
    const { user, service } = await requireUser()
    const body = await readJson(request)
    const handleName = String(body.handle ?? "").trim().toLowerCase()
    if (!HANDLE_REGEX.test(handleName)) {
      throw new ApiError(400, "Link name needs 3 to 30 letters, numbers or dashes")
    }
    const { error } = await service.from("portfolios").upsert({
      student_id: user.id,
      handle: handleName,
      headline: String(body.headline ?? "").trim().slice(0, 120),
      bio: String(body.bio ?? "").trim().slice(0, 1000),
      is_public: Boolean(body.is_public),
      updated_at: new Date().toISOString(),
    })
    if (error?.code === "23505") throw new ApiError(409, "That link name is taken. Choose another one.")
    check({ data: null, error })
    return loadState(service, user.id)
  })
}

export async function POST(request: Request) {
  return handle(async () => {
    const { user, service } = await requireUser()
    const body = await readJson(request)
    const title = String(body.title ?? "").trim().slice(0, 100)
    if (!title) throw new ApiError(400, "Give your render a title")
    if (!isOwnUpload(body.imageUrl, user.id, process.env.NEXT_PUBLIC_SUPABASE_URL!)) {
      throw new ApiError(400, "Upload your render image first")
    }
    const existing = check(await service.from("portfolio_items").select("item_id").eq("student_id", user.id)) ?? []
    if (existing.length >= MAX_PORTFOLIO_ITEMS) {
      throw new ApiError(400, `A portfolio holds up to ${MAX_PORTFOLIO_ITEMS} renders. Remove one first.`)
    }
    check(
      await service.from("portfolio_items").insert({
        student_id: user.id,
        title,
        description: String(body.description ?? "").trim().slice(0, 500),
        image_url: body.imageUrl,
        software_used: String(body.software ?? "").trim().slice(0, 80) || null,
      })
    )
    return loadState(service, user.id)
  })
}

export async function DELETE(request: Request) {
  return handle(async () => {
    const { user, service } = await requireUser()
    const itemId = new URL(request.url).searchParams.get("itemId") ?? ""
    if (!isUuid(itemId)) throw new ApiError(400, "Invalid itemId")
    check(await service.from("portfolio_items").delete().eq("item_id", itemId).eq("student_id", user.id))
    return loadState(service, user.id)
  })
}
