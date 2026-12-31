import { isBot, parseSiteEvents } from "@/lib/analytics/events"
import { getServiceClient } from "@/lib/gamification/server-access"
import { getClientIp, rateLimit } from "@/lib/rate-limit"

export const dynamic = "force-dynamic"

/** Always answers 204: tracking must never show an error to a visitor. */
export async function POST(request: Request) {
  const done = new Response(null, { status: 204 })
  if (isBot(request.headers.get("user-agent"))) return done
  if (!rateLimit(`track:${getClientIp(request)}`, 60, 60_000).ok) return done

  const text = await request.text().catch(() => "")
  if (text.length > 20_000) return done
  let body: unknown
  try {
    body = JSON.parse(text)
  } catch {
    return done
  }
  const events = parseSiteEvents(body, request.headers.get("host") ?? "")
  if (events.length > 0) {
    const { error } = await getServiceClient().from("site_events").insert(events)
    if (error) console.warn("[Track] Events not saved:", error.message)
  }
  return done
}
