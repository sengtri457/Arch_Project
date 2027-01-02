export type JamPhase = "upcoming" | "live" | "voting" | "closed"

export const JAM_HOURS = 48
export const VOTING_HOURS = 72
const HOUR_MS = 3_600_000

export interface JamTimes {
  starts_at: string
  ends_at: string
  winner_entry_id?: string | null
}

export function votingEndsAt(jam: JamTimes): number {
  return new Date(jam.ends_at).getTime() + VOTING_HOURS * HOUR_MS
}

export function getJamPhase(jam: JamTimes, now: number): JamPhase {
  if (now < new Date(jam.starts_at).getTime()) return "upcoming"
  if (now < new Date(jam.ends_at).getTime()) return "live"
  if (jam.winner_entry_id || now >= votingEndsAt(jam)) return "closed"
  return "voting"
}

export function formatTimeLeft(ms: number): string {
  const minutes = Math.max(0, Math.ceil(ms / 60_000))
  const days = Math.floor(minutes / 1440)
  const hours = Math.floor((minutes % 1440) / 60)
  if (days > 0) return `${days}d ${hours}h`
  if (hours > 0) return `${hours}h ${minutes % 60}m`
  return `${minutes}m`
}

export interface CurrentJam extends JamTimes {
  jam_id: string
  title: string
  entry_count: number
}

export interface JamNotice {
  jam: CurrentJam
  phase: Exclude<JamPhase, "closed">
  heading: string
  time: string
  button: string
  href: string
}

/** What the Student Work page and dashboard say about jams: an open jam first, then a vote, then the next start. */
export function getJamNotice(jams: CurrentJam[], now: number): JamNotice | null {
  const find = (phase: JamPhase) => jams.find((jam) => getJamPhase(jam, now) === phase)

  const live = find("live")
  if (live) {
    return {
      jam: live,
      phase: "live",
      heading: `This week's jam: ${live.title}`,
      time: `${formatTimeLeft(new Date(live.ends_at).getTime() - now)} left to submit`,
      button: "Join the jam",
      href: `/jams/${live.jam_id}`,
    }
  }
  // A vote with no entries has nothing to show.
  const voting = jams.find((jam) => jam.entry_count > 0 && getJamPhase(jam, now) === "voting")
  if (voting) {
    return {
      jam: voting,
      phase: "voting",
      heading: `Vote for the best render: ${voting.title}`,
      time: `${formatTimeLeft(votingEndsAt(voting) - now)} left to vote`,
      button: "Vote now",
      href: `/jams/${voting.jam_id}`,
    }
  }
  const next = find("upcoming")
  if (!next) return null
  const date = new Date(next.starts_at).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    timeZone: "Asia/Phnom_Penh",
  })
  return { jam: next, phase: "upcoming", heading: `Next jam: ${next.title}`, time: `Starts ${date}`, button: "See jams", href: "/jams" }
}

/** Next Saturday 00:00 in Phnom Penh (UTC+7), the default weekend slot. */
export function nextWeekendStart(now: number): Date {
  const offset = 7 * HOUR_MS
  const local = new Date(now + offset)
  const daysAhead = (6 - local.getUTCDay() + 7) % 7 || 7
  const midnight = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + daysAhead)
  return new Date(midnight - offset)
}

export interface JamInput {
  title: string
  brief: string
  reference_image_url: string | null
  starts_at: string
  ends_at: string
  is_published: boolean
}

export function parseJamInput(body: any): { ok: true; data: JamInput } | { ok: false; error: string } {
  const title = String(body?.title ?? "").trim()
  const brief = String(body?.brief ?? "").trim()
  const image = String(body?.reference_image_url ?? "").trim()
  const start = new Date(body?.starts_at)
  if (!title || title.length > 120) return { ok: false, error: "Title must be 1 to 120 characters" }
  if (!brief || brief.length > 4000) return { ok: false, error: "Brief must be 1 to 4000 characters" }
  if (image && !/^https:\/\//i.test(image)) return { ok: false, error: "Reference image must be an https link" }
  if (!body?.starts_at || Number.isNaN(start.getTime())) return { ok: false, error: "Choose a start time" }
  return {
    ok: true,
    data: {
      title,
      brief,
      reference_image_url: image || null,
      starts_at: start.toISOString(),
      ends_at: new Date(start.getTime() + JAM_HOURS * HOUR_MS).toISOString(),
      is_published: Boolean(body?.is_published),
    },
  }
}

/** Briefs for the automatic weekly jam, used in turn. Admins can edit each jam after it is created. */
export const WEEKLY_BRIEFS: { title: string; brief: string }[] = [
  { title: "Corner Coffee Shop", brief: "Render a small coffee shop on a street corner in the early morning. Show soft low sun, one open door and at least three materials up close." },
  { title: "Concrete House at Dusk", brief: "Render a two-floor concrete house ten minutes after sunset. Balance the blue sky with warm light from inside." },
  { title: "One Room, One Window", brief: "Render a bedroom lit by a single window. Use no lamps. Make the viewer notice how the light moves across the room." },
  { title: "Market Under a Roof", brief: "Render an open-air market with a large roof. Show how people move through it and how daylight reaches the stalls." },
  { title: "Courtyard After Rain", brief: "Render a planted courtyard just after rain. Show wet stone, clear reflections and a sky that is starting to open." },
  { title: "Tiny Library", brief: "Render a library for a village of 500 people. Keep it under 80 square meters and show one good place to read." },
  { title: "Kitchen for Two Cooks", brief: "Render a kitchen that two people can work in at once. Show real wear on the counter and light on the food." },
  { title: "Riverside Pavilion", brief: "Render a pavilion beside a river. Use timber as the main material and show the building in its landscape from far away." },
  { title: "Studio at Night", brief: "Render an architecture studio the night before a deadline. Show models, paper and screens, and keep the image readable in low light." },
  { title: "Bamboo Classroom", brief: "Render a classroom built from bamboo for a hot climate. Show shade, moving air and a view to the outside." },
  { title: "Old Shophouse, New Life", brief: "Render an old shophouse given a new use. Keep the original front and make the new parts easy to tell apart." },
  { title: "Stairs as the Hero", brief: "Render an interior where the staircase is the main subject. Try a low camera and strong shadows." },
]

const WEEKLY_ID_PREFIX = "48000000-0000-4000-8000-"

export function isWeeklyJamId(jamId: string): boolean {
  return jamId.toLowerCase().startsWith(WEEKLY_ID_PREFIX)
}

/** The automatic jam for the coming weekend. The id depends on the week, so a week can never get two. */
export function buildWeeklyJam(now: number): JamInput & { jam_id: string } {
  const start = nextWeekendStart(now).getTime()
  const week = Math.floor(start / (7 * 24 * HOUR_MS))
  return {
    ...WEEKLY_BRIEFS[week % WEEKLY_BRIEFS.length],
    jam_id: WEEKLY_ID_PREFIX + week.toString(16).padStart(12, "0"),
    reference_image_url: null,
    starts_at: new Date(start).toISOString(),
    ends_at: new Date(start + JAM_HOURS * HOUR_MS).toISOString(),
    is_published: true,
  }
}
