import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ getUser: vi.fn(), from: vi.fn() }))
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: mocks.getUser } }) }))
vi.mock("@/lib/gamification/server-access", async (original) => ({
  ...(await original<typeof import("@/lib/gamification/server-access")>()),
  getServiceClient: () => ({ from: mocks.from }),
}))

import { GET, POST } from "@/app/api/jams/[jamId]/route"

const JAM = "d5c66d93-3d02-466d-a77b-6c6a46cd4cf7"
const ENTRY = "e6c66d93-3d02-466d-a77b-6c6a46cd4cf7"
const context = { params: Promise.resolve({ jamId: JAM }) }
const post = (body: unknown) => POST(new Request("http://x", { method: "POST", body: JSON.stringify(body) }), context)
const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString()

const upsertVote = vi.fn()

function setup(endedHours: number, opts: { entryOwner?: string; unlocked?: boolean } = {}) {
  const { entryOwner = "other", unlocked = false } = opts
  const jam = { jam_id: JAM, title: "Jam", brief: "", starts_at: hoursAgo(endedHours + 48), ends_at: hoursAgo(endedHours), winner_entry_id: null }
  const entry = { entry_id: ENTRY, student_id: entryOwner, title: "Villa", image_url: "https://x/a.png", software_used: null }
  const tables: Record<string, { one: unknown; many: unknown[] }> = {
    render_jams: { one: jam, many: [jam] },
    jam_entries: { one: entry, many: [entry] },
    profiles: { one: { role: "student" }, many: [] },
    course_enrollments: { one: unlocked ? { course_id: "c1" } : null, many: unlocked ? [{ course_id: "c1" }] : [] },
    user_subscriptions: { one: null, many: [] },
    lesson_progress: { one: null, many: unlocked ? [{ lesson_id: "l1", course_id: "c1", is_completed: true }] : [] },
    course_modules: { one: null, many: [{ module_id: "m1", course_id: "c1", order_index: 1 }] },
    lessons: { one: null, many: [{ lesson_id: "l1", course_id: "c1", module_id: "m1" }] },
  }
  mocks.from.mockImplementation((name: string) => {
    const table = tables[name] ?? { one: null, many: [] }
    let data: unknown = table.many
    const q: any = { then: (ok: (v: unknown) => void) => ok({ data, error: null }) }
    for (const method of ["select", "eq", "in", "order", "limit"]) q[method] = () => q
    q.maybeSingle = () => ((data = table.one), q)
    q.upsert = (row: unknown) => (upsertVote(name, row), q)
    return q
  })
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.getUser.mockResolvedValue({ data: { user: { id: "u1", email: "student@example.com" } } })
})

describe("jam access and voting", () => {
  it("blocks unauthenticated callers on GET and POST", async () => {
    setup(1, { unlocked: true })
    mocks.getUser.mockResolvedValue({ data: { user: null } })
    expect((await GET(new Request("http://x"), context)).status).toBe(401)
    expect((await post({ action: "vote", entryId: ENTRY })).status).toBe(401)
    expect(upsertVote).not.toHaveBeenCalled()
  })

  it("blocks a registered user without an enrolled finished chapter on GET, vote, and submit", async () => {
    setup(1, { unlocked: false })
    expect((await GET(new Request("http://x"), context)).status).toBe(403)
    expect((await post({ action: "vote", entryId: ENTRY })).status).toBe(403)
    setup(-5, { unlocked: false })
    expect((await post({ action: "submit", title: "A", imageUrl: "x" })).status).toBe(403)
    expect(upsertVote).not.toHaveBeenCalled()
  })

  it("lets an unlocked student see entries and vote, but refuses self-votes", async () => {
    setup(1, { unlocked: true })
    expect((await (await GET(new Request("http://x"), context)).json()).entries).toHaveLength(1)
    expect((await post({ action: "vote", entryId: ENTRY })).status).toBe(200)
    expect(upsertVote).toHaveBeenCalledWith("jam_votes", { jam_id: JAM, student_id: "u1", entry_id: ENTRY })

    upsertVote.mockClear()
    setup(1, { entryOwner: "u1", unlocked: true })
    expect((await post({ action: "vote", entryId: ENTRY })).status).toBe(400)
    expect(upsertVote).not.toHaveBeenCalled()
  })

  it("hides other entries before the deadline for unlocked students", async () => {
    setup(-5, { unlocked: true })
    expect(await (await GET(new Request("http://x"), context)).json()).toMatchObject({ entryCount: 1, entries: [] })
  })
})
