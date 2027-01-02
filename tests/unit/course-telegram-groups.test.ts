import { beforeEach, describe, expect, it, vi } from "vitest"
import { parseTelegramLink } from "@/lib/courses/telegram"

const mocks = vi.hoisted(() => ({ getUser: vi.fn(), from: vi.fn(), entitlement: vi.fn(), admin: vi.fn() }))
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: mocks.getUser } }) }))
vi.mock("@/lib/gamification/server-access", async (original) => ({
  ...(await original<typeof import("@/lib/gamification/server-access")>()),
  getServiceClient: () => ({ from: mocks.from }),
  checkStudentCourseEntitlement: mocks.entitlement,
  requireAdminUser: mocks.admin,
}))

import { GET } from "@/app/api/course-groups/route"
import { PUT } from "@/app/api/admin/courses/telegram/route"

const COURSE = "d5c66d93-3d02-466d-a77b-6c6a46cd4cf7"
const put = (body: unknown) => PUT(new Request("http://x/api", { method: "PUT", body: JSON.stringify(body) }))

beforeEach(() => {
  vi.resetAllMocks()
  mocks.getUser.mockResolvedValue({ data: { user: { id: "u1", email: "a@example.com" } } })
})

describe("parseTelegramLink", () => {
  it("accepts invite links and group names", () => {
    expect(parseTelegramLink(" https://t.me/+AbCd_Ef-Gh12 ")).toBe("https://t.me/+AbCd_Ef-Gh12")
    expect(parseTelegramLink("t.me/examplegroup")).toBe("https://t.me/examplegroup")
  })
  it("rejects other links", () => {
    for (const bad of ["", "https://evil.com/+AbCdEfGh12", "javascript:alert(1)", "https://t.me.evil.com/+AbCdEfGh12", "https://t.me/"]) {
      expect(parseTelegramLink(bad)).toBeNull()
    }
  })
})

describe("GET /api/course-groups", () => {
  it("needs a signed-in user", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null } })
    expect((await GET()).status).toBe(401)
    expect(mocks.from).not.toHaveBeenCalled()
  })

  it("returns only the links of courses the student has", async () => {
    mocks.from.mockReturnValue({
      select: async () => ({
        data: [
          { course_id: "mine", invite_url: "https://t.me/+minemine" },
          { course_id: "other", invite_url: "https://t.me/+otherother" },
        ],
        error: null,
      }),
    })
    mocks.entitlement.mockImplementation(async (_s, _u, id) => ({ hasAccess: id === "mine", course: { title: "D5" } }))
    expect(await (await GET()).json()).toEqual({ groups: [{ courseId: "mine", title: "D5", url: "https://t.me/+minemine" }] })
  })

  it("names the migration when the table is missing", async () => {
    mocks.from.mockReturnValue({ select: async () => ({ data: null, error: { code: "PGRST205", message: "missing" } }) })
    const res = await GET()
    expect(res.status).toBe(503)
    expect((await res.json()).error).toContain("20270102000000_course_telegram_groups.sql")
  })
})

describe("PUT /api/admin/courses/telegram", () => {
  it("blocks students", async () => {
    mocks.admin.mockResolvedValue(null)
    expect((await put({ courseId: COURSE, url: "https://t.me/+AbCdEfGh12" })).status).toBe(403)
  })
  it("saves a valid link, rejects a bad one and removes an empty one", async () => {
    mocks.admin.mockResolvedValue({ id: "admin" })
    const upsert = vi.fn().mockResolvedValue({ data: null, error: null })
    const eq = vi.fn().mockResolvedValue({ data: null, error: null })
    mocks.from.mockReturnValue({ upsert, delete: () => ({ eq }) })
    expect((await put({ courseId: COURSE, url: "https://evil.com" })).status).toBe(400)
    expect(upsert).not.toHaveBeenCalled()
    expect((await put({ courseId: COURSE, url: "https://t.me/+AbCdEfGh12" })).status).toBe(200)
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ course_id: COURSE, invite_url: "https://t.me/+AbCdEfGh12" }))
    expect(await (await put({ courseId: COURSE, url: " " })).json()).toEqual({ url: "" })
    expect(eq).toHaveBeenCalledWith("course_id", COURSE)
  })
})
