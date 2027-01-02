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

/** A registered account with no course and no lessons. `endedHours` below zero means the jam is still live. */
function setup(endedHours: number, entryOwner = "other") {
  const jam = { jam_id: JAM, title: "Jam", brief: "", starts_at: hoursAgo(endedHours + 48), ends_at: hoursAgo(endedHours), winner_entry_id: null }
  const entry = { entry_id: ENTRY, student_id: entryOwner, title: "Villa", image_url: "https://x/a.png", software_used: null }
  const tables: Record<string, { one: unknown; many: unknown[] }> = {
    render_jams: { one: jam, many: [jam] },
    jam_entries: { one: entry, many: [entry] },
    profiles: { one: { role: "student" }, many: [] },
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
  mocks.getUser.mockResolvedValue({ data: { user: { id: "new-user", email: "new@example.com" } } })
})

describe("jam voting", () => {
  it("lets any registered user see the entries and vote", async () => {
    setup(1)
    expect((await (await GET(new Request("http://x"), context)).json()).entries).toHaveLength(1)
    expect((await post({ action: "vote", entryId: ENTRY })).status).toBe(200)
    expect(upsertVote).toHaveBeenCalledWith("jam_votes", { jam_id: JAM, student_id: "new-user", entry_id: ENTRY })
  })

  it("needs an account, and refuses a vote for your own render", async () => {
    setup(1, "new-user")
    expect((await post({ action: "vote", entryId: ENTRY })).status).toBe(400)
    mocks.getUser.mockResolvedValue({ data: { user: null } })
    expect((await post({ action: "vote", entryId: ENTRY })).status).toBe(401)
    expect(upsertVote).not.toHaveBeenCalled()
  })

  it("still needs a finished chapter to enter a jam, and hides other entries before the deadline", async () => {
    setup(-5)
    expect((await post({ action: "submit", title: "A", imageUrl: "x" })).status).toBe(403)
    expect(await (await GET(new Request("http://x"), context)).json()).toMatchObject({ entryCount: 1, entries: [] })
  })
})
