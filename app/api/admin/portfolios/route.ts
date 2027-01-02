import { ApiError, check, handle, readJson, requireAdmin } from "@/lib/gamification/play-server"
import { buildPortfolioQuest, RENDERS_NEEDED_RANGE } from "@/lib/gamification/portfolio"
import { loadHiddenIds, loadRendersNeeded, PORTFOLIO_MIGRATION, RENDERS_NEEDED_KEY } from "@/lib/gamification/portfolio-store"
import { isUuid } from "@/lib/gamification/server-access"

export const dynamic = "force-dynamic"

const PAGE_SIZE = 30

export async function GET(request: Request) {
  return handle(async () => {
    const service = await requireAdmin()
    const params = new URL(request.url).searchParams
    const page = Math.max(1, Math.trunc(Number(params.get("page"))) || 1)
    // Only letters, numbers, spaces and dashes, so the text cannot change the filter below.
    const search = (params.get("q") ?? "").replace(/[^\p{L}\p{M}\p{N} -]/gu, "").trim().slice(0, 60)

    let query = service
      .from("portfolios")
      .select("student_id, handle, headline, bio, is_public, updated_at, profiles(full_name)", { count: "exact" })
    if (search) {
      const people = check(await service.from("profiles").select("id").ilike("full_name", `%${search}%`).limit(100)) ?? []
      const filters = [`handle.ilike."%${search}%"`]
      if (people.length > 0) filters.push(`student_id.in.(${people.map((p) => p.id).join(",")})`)
      query = query.or(filters.join(","))
    }
    const [listRes, rendersNeeded] = await Promise.all([
      query.order("updated_at", { ascending: false }).order("student_id").range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1),
      loadRendersNeeded(service),
    ])
    // PGRST103: the page number is past the end, for example after a new search.
    const rows = listRes.error?.code === "PGRST103" ? [] : (check(listRes) ?? [])
    const ids = rows.map((row) => row.student_id as string)
    const [itemsRes, badgesRes, hidden] = ids.length
      ? await Promise.all([
          service.from("portfolio_items").select("item_id, student_id, title, image_url").in("student_id", ids).order("created_at"),
          service.from("student_badges").select("student_id, badge_id").in("student_id", ids),
          loadHiddenIds(service, ids),
        ])
      : [{ data: [], error: null }, { data: [], error: null }, new Set<string>()]
    const items = check(itemsRes) ?? []
    const badges = check(badgesRes) ?? []

    return {
      rendersNeeded,
      total: listRes.count ?? 0,
      pageSize: PAGE_SIZE,
      portfolios: rows.map((row) => {
        const isHidden = hidden.has(row.student_id)
        const own = items
          .filter((item) => item.student_id === row.student_id)
          .map((item) => ({ itemId: item.item_id, title: item.title, imageUrl: item.image_url, isHidden: hidden.has(item.item_id) }))
        const ownBadges = badges.filter((badge) => badge.student_id === row.student_id).map((badge) => badge.badge_id)
        const { steps } = buildPortfolioQuest({
          portfolio: row,
          itemCount: own.filter((item) => !item.isHidden).length,
          badgeIds: ownBadges,
          rendersNeeded,
          isHidden,
        })
        return {
          studentId: row.student_id,
          name: (row.profiles as any)?.full_name || "Student",
          handle: row.handle,
          headline: row.headline,
          bio: row.bio,
          isPublic: row.is_public,
          isHidden,
          stepsDone: steps.filter((step) => step.done).length,
          stepsTotal: steps.length,
          items: own,
        }
      }),
    }
  })
}

/** Hides or shows a whole portfolio, or one render when `itemId` is given. */
export async function PATCH(request: Request) {
  return handle(async () => {
    const service = await requireAdmin()
    const { studentId, itemId, hidden } = await readJson(request)
    if (!isUuid(String(studentId ?? "")) || (itemId !== undefined && !isUuid(String(itemId))) || typeof hidden !== "boolean") {
      throw new ApiError(400, "Invalid request")
    }
    const target = check(
      itemId
        ? await service.from("portfolio_items").select("student_id").eq("item_id", itemId).eq("student_id", studentId).maybeSingle()
        : await service.from("portfolios").select("student_id").eq("student_id", studentId).maybeSingle()
    )
    if (!target) throw new ApiError(404, "The student removed this already. Refresh the page.")

    const table = service.from("portfolio_hidden")
    const targetId = itemId ?? studentId
    check(
      hidden
        ? await table.upsert({ target_id: targetId, student_id: studentId })
        : await table.delete().eq("target_id", targetId),
      PORTFOLIO_MIGRATION
    )
    return { success: true }
  })
}

export async function PUT(request: Request) {
  return handle(async () => {
    const service = await requireAdmin()
    const { rendersNeeded } = await readJson(request)
    const { min, max } = RENDERS_NEEDED_RANGE
    if (!Number.isInteger(rendersNeeded) || rendersNeeded < min || rendersNeeded > max) {
      throw new ApiError(400, `Choose a whole number from ${min} to ${max}`)
    }
    check(
      await service
        .from("play_settings")
        .upsert({ key: RENDERS_NEEDED_KEY, value: rendersNeeded, updated_at: new Date().toISOString() }),
      PORTFOLIO_MIGRATION
    )
    return { rendersNeeded }
  })
}
