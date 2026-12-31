import { check, handle, requireAdmin } from "@/lib/gamification/play-server"

export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  return handle(async () => {
    const service = await requireAdmin()
    const days = Number(new URL(request.url).searchParams.get("days"))
    return check(await service.rpc("get_site_traffic", { p_days: [7, 30, 90].includes(days) ? days : 7 }))
  })
}
