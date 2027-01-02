import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ getUser: vi.fn(), from: vi.fn() }))
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: mocks.getUser } }),
}))
vi.mock("@/lib/gamification/server-access", async (original) => ({
  ...(await original<typeof import("@/lib/gamification/server-access")>()),
  getServiceClient: () => ({ from: mocks.from }),
}))

import { GET as getBadges } from "@/app/api/badges/route"
import { GET as getJams } from "@/app/api/jams/route"

function setupTables(tables: Record<string, { one: unknown; many: unknown[] }>) {
  mocks.from.mockImplementation((name: string) => {
    const table = tables[name] ?? { one: null, many: [] }
    let data: unknown = table.many
    const q: any = { then: (ok: (v: unknown) => void) => ok({ data, error: null }) }
    for (const method of ["select", "eq", "in", "gt", "lt", "order", "limit", "range", "upsert"]) q[method] = () => q
    q.maybeSingle = () => ((data = table.one), q)
    return q
  })
}

const unlockedTables = {
  profiles: { one: { role: "student" }, many: [] },
  course_enrollments: { one: { course_id: "c1" }, many: [{ course_id: "c1" }] },
  user_subscriptions: { one: null, many: [] },
  lesson_progress: { one: null, many: [{ lesson_id: "l1", course_id: "c1", is_completed: true }] },
  course_modules: { one: null, many: [{ module_id: "m1", course_id: "c1", order_index: 1 }] },
  lessons: { one: null, many: [{ lesson_id: "l1", course_id: "c1", module_id: "m1" }] },
  render_jams: { one: null, many: [{ jam_id: "j1" }] },
  xp_events: { one: null, many: [] },
  student_badges: { one: null, many: [] },
}

const lockedTables = {
  profiles: { one: { role: "student" }, many: [] },
  course_enrollments: { one: null, many: [] },
  user_subscriptions: { one: null, many: [] },
  lesson_progress: { one: null, many: [] },
}

describe("Play API locks (/api/jams and /api/badges)", () => {
  beforeEach(() => vi.resetAllMocks())

  it("blocks unauthenticated callers with 401", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null } })
    expect((await getJams()).status).toBe(401)
    expect((await getBadges()).status).toBe(401)
  })

  it("blocks signed-in users without unlocked Play with 403", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: "u1", email: "student@example.com" } } })
    setupTables(lockedTables)
    expect((await getJams()).status).toBe(403)
    expect((await getBadges()).status).toBe(403)
  })

  it("allows unlocked students with 200", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: "u1", email: "student@example.com" } } })
    setupTables(unlockedTables)
    expect((await getJams()).status).toBe(200)
    expect((await getBadges()).status).toBe(200)
  })
})
