import { beforeEach, describe, expect, it, vi } from "vitest"
import { DEFAULT_ARCADE_CONFIG as DEFAULTS } from "@/lib/gamification/hotkeys"

const mocks = vi.hoisted(() => ({ getUser: vi.fn(), from: vi.fn(), admin: vi.fn() }))
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: mocks.getUser } }) }))
vi.mock("@/lib/gamification/server-access", async (original) => ({
  ...(await original<typeof import("@/lib/gamification/server-access")>()),
  getServiceClient: () => ({ from: mocks.from }),
  requireAdminUser: mocks.admin,
}))

import { GET, PUT } from "@/app/api/admin/arcade/route"
import { POST } from "@/app/api/arcade/route"

const send = (fn: (r: Request) => Promise<Response>, body: unknown) => fn(new Request("http://x/api", { method: "POST", body: JSON.stringify(body) }))

/** Answers every query on a table with the same result and records the calls. */
function table(data: unknown, error: unknown = null) {
  const calls: [string, ...unknown[]][] = []
  const q: any = new Proxy({}, {
    get: (_t, name: string) =>
      name === "then" ? (ok: (v: unknown) => void) => ok({ data, error }) : (...args: unknown[]) => (calls.push([name, ...args]), q),
  })
  return { q, calls, arg: (name: string) => calls.find((c) => c[0] === name)?.[1] as any }
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.spyOn(console, "error").mockImplementation(() => {})
  mocks.admin.mockResolvedValue({ id: "admin" })
  mocks.getUser.mockResolvedValue({ data: { user: { id: "u1", email: "a@example.com" } } })
})

describe("/api/admin/arcade", () => {
  it("blocks students", async () => {
    mocks.admin.mockResolvedValue(null)
    expect((await GET()).status).toBe(403)
    expect((await send(PUT, { version: 0, config: DEFAULTS })).status).toBe(403)
    expect(mocks.from).not.toHaveBeenCalled()
  })

  it("starts from the list in the code when nothing is saved or the table is missing", async () => {
    for (const t of [table(null), table(null, { code: "PGRST205", message: "missing" })]) {
      mocks.from.mockReturnValue(t.q)
      expect(await (await GET()).json()).toEqual({ config: DEFAULTS, version: 0 })
    }
  })

  it("names the migration when saving without the table", async () => {
    mocks.from.mockReturnValue(table(null, { code: "PGRST205", message: "missing" }).q)
    const res = await send(PUT, { version: 0, config: DEFAULTS })
    expect(res.status).toBe(503)
    expect((await res.json()).error).toContain("20270103000000_arcade_config.sql")
  })

  it("saves a new version and refuses an old one", async () => {
    const ok = table([{ version: 4 }])
    mocks.from.mockReturnValue(ok.q)
    expect(await (await send(PUT, { version: 3, config: DEFAULTS })).json()).toMatchObject({ version: 4 })
    expect(ok.calls).toContainEqual(["eq", "version", 3])
    mocks.from.mockReturnValue(table([]).q)
    expect((await send(PUT, { version: 3, config: DEFAULTS })).status).toBe(409)
  })

  it("refuses a bad config before touching the database", async () => {
    expect((await send(PUT, { version: 0, config: { ...DEFAULTS, passPct: 0 } })).status).toBe(400)
    expect(mocks.from).not.toHaveBeenCalled()
  })
})

describe("POST /api/arcade", () => {
  const rows = ["A", "B", "C", "D"].map((combo) => ({ id: combo.toLowerCase(), action: combo, combo }))
  const config = { drillLength: 4, passPct: 50, software: [{ id: "d5", name: "D5", shortcuts: rows }] }
  const setup = (run: unknown) => {
    const runs = table(run)
    const tables: Record<string, any> = {
      profiles: table({ role: "admin" }).q,
      arcade_config: table({ config, version: 1 }).q,
      hotkey_runs: runs.q,
    }
    mocks.from.mockImplementation((name: string) => tables[name] ?? table([]).q)
    return runs
  }

  it("starts a game with the saved list and keeps a copy of the questions", async () => {
    const runs = setup({ run_id: "r1" })
    const body = await (await send(POST, { action: "start", software: "d5" })).json()
    expect(body).toMatchObject({ runId: "r1", passPct: 50 })
    expect(body.shortcuts).toHaveLength(4)
    expect(runs.arg("insert").shortcut_ids).toEqual(body.shortcuts)
    expect((await send(POST, { action: "start", software: "sketchup" })).status).toBe(400)
  })

  it("grades from the copy, and asks for a new game when the run has the old format", async () => {
    const runId = "d5c66d93-3d02-466d-a77b-6c6a46cd4cf7"
    const run = { software: "gone", started_at: new Date(Date.now() - 5000).toISOString(), finished_at: null }
    const runs = setup({ ...run, shortcut_ids: rows })
    await send(POST, { action: "finish", runId, answers: ["A", "B", "X", "X"] })
    expect(runs.arg("update")).toMatchObject({ correct: 2 })
    setup({ ...run, shortcut_ids: ["sketchup:line"] })
    expect((await send(POST, { action: "finish", runId, answers: [] })).status).toBe(410)
  })
})
