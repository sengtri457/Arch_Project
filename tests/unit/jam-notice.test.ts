import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ getUser: vi.fn(), from: vi.fn() }))
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: mocks.getUser } }),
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

function setupTables(tables: Record<string, { one: unknown; many: unknown[] }>) {
  mocks.from.mockImplementation((name: string) => {
    const table = tables[name] ?? { one: null, many: [] }
    let data: unknown = table.many
    const q: any = { then: (ok: (v: unknown) => void) => ok({ data, error: null }) }
    for (const method of ["select", "eq", "in", "gt", "lt", "order", "limit", "upsert"]) q[method] = () => q
    q.maybeSingle = () => ((data = table.one), q)
    return q
  })
}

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

  it("rejects unauthenticated visitors with 401", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null } })
    expect((await GET()).status).toBe(401)
  })

  it("rejects signed-in users without unlocked Play with 403", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: "u1", email: "student@example.com" } } })
    setupTables({
      profiles: { one: { role: "student" }, many: [] },
      course_enrollments: { one: null, many: [] },
      user_subscriptions: { one: null, many: [] },
      lesson_progress: { one: null, many: [] },
    })
    expect((await GET()).status).toBe(403)
  })

  it("returns current jams with no-store for an unlocked student", async () => {
    const { entry_count, ...row } = jam("Cafe", 0, 2)
    mocks.getUser.mockResolvedValue({ data: { user: { id: "u1", email: "student@example.com" } } })
    setupTables({
      profiles: { one: { role: "student" }, many: [] },
      course_enrollments: { one: { course_id: "c1" }, many: [{ course_id: "c1" }] },
      user_subscriptions: { one: null, many: [] },
      lesson_progress: { one: null, many: [{ lesson_id: "l1", course_id: "c1", is_completed: true }] },
      course_modules: { one: null, many: [{ module_id: "m1", course_id: "c1", order_index: 1 }] },
      lessons: { one: null, many: [{ lesson_id: "l1", course_id: "c1", module_id: "m1" }] },
      render_jams: { one: null, many: [{ ...row, jam_entries: [{ count: entry_count }] }] },
    })
    const res = await GET()
    expect(res.status).toBe(200)
    expect(res.headers.get("Cache-Control")).toBe("no-store")
    expect(await res.json()).toEqual({ jams: [{ ...row, entry_count: 2 }] })
  })
})
