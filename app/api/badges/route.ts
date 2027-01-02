import { BADGES } from "@/lib/gamification/badges"
import { handle, requirePlayUser, syncBadges } from "@/lib/gamification/play-server"

export const dynamic = "force-dynamic"

export async function GET() {
  return handle(async () => {
    const { user, service } = await requirePlayUser()
    const { badges, stats } = await syncBadges(service, user.id)
    const earnedIds = new Set(badges.map((b) => b.badge_id))
    return {
      earned: badges,
      next: BADGES.filter((b) => !earnedIds.has(b.id)).map((b) => ({
        id: b.id,
        title: b.title,
        description: b.description,
        current: Math.min(b.progress(stats), b.target),
        target: b.target,
      })),
    }
  })
}
