import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ from: vi.fn() }))
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: null } }) } }),
}))
vi.mock("@/lib/gamification/server-access", async (original) => ({
  ...(await original<typeof import("@/lib/gamification/server-access")>()),
  getServiceClient: () => ({ from: mocks.from }),
}))

import { GET } from "@/app/api/jams/current/route"
import { getJamNotice, type CurrentJam } from "@/lib/gamification/jams"

const NOW = Date.parse("2027-01-02T05:30:00Z")
const jam = (id: string, startHours: number, entry_count = 1, winner: string | null = null): CurrentJam => ({
  jam_id: id,
  title: id,
  starts_at: new Date(NOW + startHours * 3_600_000).toISOString(),
  ends_at: new Date(NOW + (startHours + 48) * 3_600_000).toISOString(),
  winner_entry_id: winner,
  entry_count,
})

describe("getJamNotice", () => {
  it("shows an open jam first, then a vote, then the next start", () => {
    const voting = jam("Cafe", -50)
    const live = jam("Library", -10)
    const next = jam("Stairs", 155.5)
    expect(getJamNotice([voting, live, next], NOW)).toMatchObject({ phase: "live", time: "1d 14h left to submit", href: "/jams/Library" })
    expect(getJamNotice([voting, next], NOW)).toMatchObject({ phase: "voting", time: "2d 22h left to vote", href: "/jams/Cafe" })
    expect(getJamNotice([next], NOW)).toMatchObject({ phase: "upcoming", time: "Starts 9 January", href: "/jams" })
  })

  it("skips a vote with no entries and a jam that has a winner", () => {
    expect(getJamNotice([jam("Empty", -50, 0), jam("Won", -50, 3, "entry")], NOW)).toBeNull()
  })
})

describe("GET /api/jams/current", () => {
  beforeEach(() => vi.resetAllMocks())

  it("answers a visitor without an account", async () => {
    const { entry_count, ...row } = jam("Cafe", 0, 2)
    mocks.from.mockImplementation(() => {
      const q: any = {
        then: (ok: (v: unknown) => void) => ok({ data: [{ ...row, jam_entries: [{ count: entry_count }] }], error: null }),
      }
      for (const method of ["select", "eq", "gt", "lt", "order", "limit"]) q[method] = () => q
      return q
    })
    const res = await GET()
    expect(res.status).toBe(200)
    expect(res.headers.get("Cache-Control")).toContain("s-maxage=60")
    expect(await res.json()).toEqual({ jams: [{ ...row, entry_count: 2 }] })
  })
})
