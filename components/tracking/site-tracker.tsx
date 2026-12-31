"use client"

import { useEffect } from "react"
import { usePathname } from "next/navigation"
import { isTrackedPath, MAX_EVENTS_PER_REQUEST } from "@/lib/analytics/events"

interface QueuedEvent {
  type: "page_view" | "click"
  path: string
  label?: string
  referrer?: string
}

const VISITOR_KEY = "atb_visitor"
const FLUSH_MS = 4000

let queue: QueuedEvent[] = []
let timer: ReturnType<typeof setTimeout> | null = null
let lastPath: string | null = null

function getVisitorId(): string | null {
  try {
    let id = localStorage.getItem(VISITOR_KEY)
    if (!id) {
      id = crypto.randomUUID()
      localStorage.setItem(VISITOR_KEY, id)
    }
    return id
  } catch {
    return null
  }
}

function flush() {
  if (timer) clearTimeout(timer)
  timer = null
  const visitorId = queue.length > 0 ? getVisitorId() : null
  if (!visitorId) {
    queue = []
    return
  }
  while (queue.length > 0) {
    const events = queue.splice(0, MAX_EVENTS_PER_REQUEST)
    // sendBeacon still delivers while the page is closing.
    navigator.sendBeacon("/api/track", JSON.stringify({ visitorId, events }))
  }
}

function track(event: QueuedEvent) {
  if (navigator.doNotTrack === "1" || !isTrackedPath(event.path)) return
  queue.push(event)
  timer ??= setTimeout(flush, FLUSH_MS)
}

/** Counts page views and link or button clicks for the admin Traffic tab. */
export function SiteTracker() {
  const pathname = usePathname()

  useEffect(() => {
    if (pathname === lastPath) return
    track({ type: "page_view", path: pathname, referrer: lastPath === null ? document.referrer : undefined })
    lastPath = pathname
  }, [pathname])

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const el = (e.target as Element | null)?.closest?.("a, button, [data-track]")
      if (!el) return
      const label =
        el.getAttribute("data-track") ||
        el.getAttribute("aria-label") ||
        el.textContent?.trim() ||
        el.querySelector("img")?.alt
      if (label) track({ type: "click", path: window.location.pathname, label: label.slice(0, 200) })
    }
    const onHide = () => {
      if (document.visibilityState === "hidden") flush()
    }
    document.addEventListener("click", onClick, true)
    document.addEventListener("visibilitychange", onHide)
    return () => {
      document.removeEventListener("click", onClick, true)
      document.removeEventListener("visibilitychange", onHide)
    }
  }, [])

  return null
}
