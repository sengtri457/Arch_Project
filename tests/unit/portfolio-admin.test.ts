import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ from: vi.fn(), admin: vi.fn() }))
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({}) }))
vi.mock("@/lib/gamification/server-access", async (original) => ({
  ...(await original<typeof import("@/lib/gamification/server-access")>()),
  getServiceClient: () => ({ from: mocks.from }),
  requireAdminUser: mocks.admin,
}))

import { GET, PATCH, PUT } from "@/app/api/admin/portfolios/route"
import PortfolioPage from "@/app/portfolio/[handle]/page"
import { loadHiddenIds, loadRendersNeeded } from "@/lib/gamification/portfolio-store"

const STUDENT = "d5c66d93-3d02-466d-a77b-6c6a46cd4cf7"
const ITEM = "e6c66d93-3d02-466d-a77b-6c6a46cd4cf7"
const MISSING = { code: "PGRST205", message: "missing" }
const send = (fn: (r: Request) => Promise<Response>, body: unknown) => fn(new Request("http://x/api", { method: "POST", body: JSON.stringify(body) }))
const get = (query = "") => GET(new Request(`http://x/api${query}`))

/** Answers every query on a table with the same result and records the calls. */
function table(data: unknown, error: unknown = null) {
  const calls: [string, ...unknown[]][] = []
  const q: any = new Proxy({}, {
    get: (_t, name: string) =>
      name === "then" ? (ok: (v: unknown) => void) => ok({ data, error, count: 1 }) : (...args: unknown[]) => (calls.push([name, ...args]), q),
  })
  return { q, calls }
}
const useTables = (tables: Record<string, { q: unknown }>) => mocks.from.mockImplementation((name: string) => (tables[name] ?? table([])).q)

beforeEach(() => {
  vi.resetAllMocks()
  vi.spyOn(console, "error").mockImplementation(() => {})
  mocks.admin.mockResolvedValue({ id: "admin" })
})

describe("hidden portfolios", () => {
  it("counts nothing as hidden before the migration, but never ignores another error", async () => {
    useTables({ portfolio_hidden: table(null, MISSING), play_settings: table(null, MISSING) })
    const service = { from: mocks.from } as any
    expect((await loadHiddenIds(service, [STUDENT])).size).toBe(0)
    expect(await loadRendersNeeded(service)).toBe(3)
    useTables({ portfolio_hidden: table(null, { code: "500", message: "down" }) })
    await expect(loadHiddenIds(service, [STUDENT])).rejects.toThrow()
  })

  it("does not open a hidden portfolio", async () => {
    useTables({
      portfolios: table({ student_id: STUDENT, headline: "", bio: "", profiles: null }),
      portfolio_hidden: table([{ target_id: STUDENT }]),
    })
    await expect(PortfolioPage({ params: Promise.resolve({ handle: "hidden-one" }) })).rejects.toThrow(/NOT_FOUND|404/)
  })
})

describe("/api/admin/portfolios", () => {
  it("blocks students", async () => {
    mocks.admin.mockResolvedValue(null)
    expect((await get()).status).toBe(403)
    expect((await send(PATCH, { studentId: STUDENT, hidden: true })).status).toBe(403)
    expect((await send(PUT, { rendersNeeded: 4 })).status).toBe(403)
    expect(mocks.from).not.toHaveBeenCalled()
  })

  it("lists portfolios with hidden marks and steps", async () => {
    useTables({
      portfolios: table([{ student_id: STUDENT, handle: "dara", headline: "Hi", bio: "Me", is_public: true, profiles: { full_name: "Dara Sok" } }]),
      portfolio_items: table([{ item_id: ITEM, student_id: STUDENT, title: "Villa", image_url: "https://x/a.png" }]),
      portfolio_hidden: table([{ target_id: ITEM }]),
      play_settings: table({ value: 4 }),
    })
    expect(await (await get()).json()).toMatchObject({
      rendersNeeded: 4,
      portfolios: [{ name: "Dara Sok", isPublic: true, isHidden: false, stepsDone: 2, stepsTotal: 5, items: [{ itemId: ITEM, isHidden: true }] }],
    })
  })

  it("removes filter characters from the search text", async () => {
    const portfolios = table([])
    useTables({ portfolios })
    await get(`?q=${encodeURIComponent('ដារ៉ា"),is_public.eq.(true%')}`)
    expect(portfolios.calls.find((c) => c[0] === "or")?.[1]).toBe('handle.ilike."%ដារ៉ាispubliceqtrue%"')
  })

  it("hides one render or the whole portfolio, and shows it again", async () => {
    const hidden = table(null)
    useTables({ portfolio_hidden: hidden, portfolios: table({ student_id: STUDENT }), portfolio_items: table({ student_id: STUDENT }) })
    await send(PATCH, { studentId: STUDENT, itemId: ITEM, hidden: true })
    await send(PATCH, { studentId: STUDENT, hidden: true })
    await send(PATCH, { studentId: STUDENT, hidden: false })
    expect(hidden.calls).toEqual([
      ["upsert", { target_id: ITEM, student_id: STUDENT }],
      ["upsert", { target_id: STUDENT, student_id: STUDENT }],
      ["delete"],
      ["eq", "target_id", STUDENT],
    ])
  })

  it("refuses unknown work, bad numbers, and names the migration", async () => {
    useTables({ portfolios: table(null), play_settings: table(null, MISSING) })
    expect((await send(PATCH, { studentId: STUDENT, hidden: true })).status).toBe(404)
    expect((await send(PATCH, { studentId: "x", hidden: true })).status).toBe(400)
    for (const n of [1, 13, 3.5, "4"]) expect((await send(PUT, { rendersNeeded: n })).status).toBe(400)
    const res = await send(PUT, { rendersNeeded: 4 })
    expect(res.status).toBe(503)
    expect((await res.json()).error).toContain("20270104000000_portfolio_admin.sql")
  })
})
