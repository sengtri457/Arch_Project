import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ getUser: vi.fn(), from: vi.fn() }))
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: mocks.getUser } }),
}))
vi.mock("@/lib/gamification/server-access", async (original) => ({
  ...(await original<typeof import("@/lib/gamification/server-access")>()),
  getServiceClient: () => ({ from: mocks.from }),
}))

import { GET } from "@/app/api/skill-tree/route"

const COURSE_ID = "11111111-1111-4111-8111-111111111111"

function setupTables(tables: Record<string, { one: unknown; many: unknown[] }>) {
  mocks.from.mockImplementation((name: string) => {
    const table = tables[name] ?? { one: null, many: [] }
    let data: unknown = table.many
    const q: any = { then: (ok: (v: unknown) => void) => ok({ data, error: null }) }
    for (const method of ["select", "eq", "in", "order", "limit"]) q[method] = () => q
    q.maybeSingle = () => ((data = table.one), q)
    return q
  })
}

const baseCourse = {
  course_id: COURSE_ID,
  slug: "d5-masterclass",
  title: "D5 Masterclass",
  difficulty: "beginner",
  required_plan_id: 2,
  prerequisite_course_id: null,
}

describe("GET /api/skill-tree access rules", () => {
  beforeEach(() => vi.resetAllMocks())

  it("rejects invalid courseId with 400", async () => {
    expect((await GET(new Request("http://x/api/skill-tree?courseId=bad-id"))).status).toBe(400)
  })

  it("requires Play unlock for full skill tree", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null } })
    expect((await GET(new Request("http://x/api/skill-tree"))).status).toBe(401)

    mocks.getUser.mockResolvedValue({ data: { user: { id: "u1", email: "student@example.com" } } })
    setupTables({
      profiles: { one: { role: "student" }, many: [] },
      course_enrollments: { one: null, many: [] },
      user_subscriptions: { one: null, many: [] },
      lesson_progress: { one: null, many: [] },
      courses: { one: baseCourse, many: [baseCourse] },
    })
    expect((await GET(new Request("http://x/api/skill-tree"))).status).toBe(403)

    setupTables({
      profiles: { one: { role: "student" }, many: [] },
      course_enrollments: { one: { course_id: COURSE_ID, status: "active" }, many: [{ course_id: COURSE_ID }] },
      user_subscriptions: { one: null, many: [] },
      lesson_progress: { one: null, many: [{ lesson_id: "l1", course_id: COURSE_ID, is_completed: true }] },
      course_modules: { one: null, many: [{ module_id: "m1", course_id: COURSE_ID, title: "Ch 1", order_index: 1 }] },
      lessons: { one: null, many: [{ lesson_id: "l1", course_id: COURSE_ID, module_id: "m1", order_index: 1 }] },
      courses: { one: baseCourse, many: [baseCourse] },
    })
    expect((await GET(new Request("http://x/api/skill-tree"))).status).toBe(200)
  })

  it("gates ?courseId= by course entitlement so enrolled students can view LootVault before finishing chapter 1", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null } })
    expect((await GET(new Request(`http://x/api/skill-tree?courseId=${COURSE_ID}`))).status).toBe(401)

    mocks.getUser.mockResolvedValue({ data: { user: { id: "u1", email: "student@example.com" } } })
    setupTables({
      profiles: { one: { role: "student" }, many: [] },
      course_enrollments: { one: null, many: [] },
      user_subscriptions: { one: null, many: [] },
      courses: { one: baseCourse, many: [baseCourse] },
    })
    expect((await GET(new Request(`http://x/api/skill-tree?courseId=${COURSE_ID}`))).status).toBe(403)

    setupTables({
      profiles: { one: { role: "student" }, many: [] },
      course_enrollments: { one: { status: "active" }, many: [{ course_id: COURSE_ID }] },
      user_subscriptions: { one: null, many: [] },
      lesson_progress: { one: null, many: [] },
      course_modules: { one: null, many: [{ module_id: "m1", course_id: COURSE_ID, title: "Ch 1", order_index: 1 }] },
      lessons: { one: null, many: [{ lesson_id: "l1", course_id: COURSE_ID, module_id: "m1", order_index: 1 }] },
      courses: { one: baseCourse, many: [baseCourse] },
    })
    const res = await GET(new Request(`http://x/api/skill-tree?courseId=${COURSE_ID}`))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.courses).toHaveLength(1)
  })
})
