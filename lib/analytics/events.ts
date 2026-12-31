export interface SiteEvent {
  event_type: "page_view" | "click"
  path: string
  label: string | null
  visitor_id: string
  referrer_host: string | null
}

export const MAX_EVENTS_PER_REQUEST = 20
const PRIVATE_PATHS = ["/admin", "/account", "/checkout", "/login", "/auth", "/api"]

export function isTrackedPath(path: string): boolean {
  return !PRIVATE_PATHS.some((p) => path === p || path.startsWith(`${p}/`))
}

export function isBot(userAgent: string | null): boolean {
  return !userAgent || /bot|crawl|spider|slurp|preview|lighthouse|headless/i.test(userAgent)
}

/** Validates what the browser sent. Anything malformed is dropped. */
export function parseSiteEvents(body: any, siteHost: string): SiteEvent[] {
  const visitorId = body?.visitorId
  if (typeof visitorId !== "string" || !/^[0-9a-f-]{36}$/i.test(visitorId)) return []
  if (!Array.isArray(body.events)) return []

  return body.events.slice(0, MAX_EVENTS_PER_REQUEST).flatMap((raw: any): SiteEvent[] => {
    const type = raw?.type
    if (type !== "page_view" && type !== "click") return []
    if (typeof raw.path !== "string" || !raw.path.startsWith("/")) return []
    const path = raw.path.split(/[?#]/)[0].slice(0, 200)
    if (!isTrackedPath(path)) return []

    const label = typeof raw.label === "string" ? raw.label.replace(/\s+/g, " ").trim().slice(0, 80) : ""
    if (type === "click" && !label) return []

    let referrerHost: string | null = null
    if (type === "page_view" && typeof raw.referrer === "string" && raw.referrer) {
      try {
        const host = new URL(raw.referrer).hostname.replace(/^www\./, "")
        if (host && host !== siteHost.split(":")[0].replace(/^www\./, "")) referrerHost = host.slice(0, 100)
      } catch {}
    }
    return [{
      event_type: type,
      path,
      label: type === "click" ? label : null,
      visitor_id: visitorId,
      referrer_host: referrerHost,
    }]
  })
}
