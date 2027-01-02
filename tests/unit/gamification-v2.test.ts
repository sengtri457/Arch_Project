import { readFileSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { isBot, isTrackedPath, parseSiteEvents } from "@/lib/analytics/events"
import { evaluateBadges } from "@/lib/gamification/badges"
import {
  comboFromKeyPress,
  combosMatch,
  DEFAULT_ARCADE_CONFIG,
  getPlayableConfig,
  gradeDrill,
  parseArcadeConfig,
  parseCombo,
  pickChoices,
  pickDrill,
} from "@/lib/gamification/hotkeys"
import { buildWeeklyJam, formatTimeLeft, getJamPhase, isWeeklyJamId, nextWeekendStart, parseJamInput, WEEKLY_BRIEFS } from "@/lib/gamification/jams"
import { buildPortfolioQuest, HANDLE_REGEX, isOwnUpload } from "@/lib/gamification/portfolio"
import { buildSkillTree, type SkillTreeCourse } from "@/lib/gamification/skill-tree"

const press = (key: string, code: string, mods: Partial<Record<"ctrlKey" | "metaKey" | "altKey" | "shiftKey", boolean>> = {}) =>
  comboFromKeyPress({ key, code, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...mods })

describe("Hotkey Arcade", () => {
  it("has unique ids and combos per program, and no combo the browser reserves", () => {
    for (const { shortcuts: list } of DEFAULT_ARCADE_CONFIG.software) {
      expect(new Set(list.map((s) => s.id)).size).toBe(list.length)
      expect(new Set(list.map((s) => s.combo)).size).toBe(list.length)
      for (const s of list) expect(["Ctrl+N", "Ctrl+T", "Ctrl+W"]).not.toContain(s.combo)
    }
  })

  it("reads key presses, including Mac Cmd and a Khmer layout", () => {
    expect(press("Shift", "ShiftLeft", { shiftKey: true })).toBeNull()
    expect(press(" ", "Space")).toBe("Space")
    expect(press("p", "KeyP")).toBe("P")
    expect(press("j", "KeyJ", { metaKey: true })).toBe("Ctrl+J")
    expect(press("ផ", "KeyP")).toBe("P")
    expect(press("D", "KeyD", { ctrlKey: true, shiftKey: true })).toBe("Ctrl+Shift+D")
    expect(combosMatch("Shift+Ctrl+d", "Ctrl+Shift+D")).toBe(true)
    expect(combosMatch("Ctrl+D", "D")).toBe(false)
  })

  it("picks distinct shortcuts and always offers the right answer", () => {
    for (const { shortcuts } of DEFAULT_ARCADE_CONFIG.software) {
      const drill = pickDrill(shortcuts, 10)
      expect(new Set(drill.map((s) => s.id)).size).toBe(10)
      for (const { combo } of drill) {
        const choices = pickChoices(shortcuts, combo)
        expect(new Set(choices).size).toBe(4)
        expect(choices).toContain(combo)
      }
    }
  })

  it("grades answers and gives no speed bonus for wrong ones", () => {
    const drill = pickDrill(DEFAULT_ARCADE_CONFIG.software[0].shortcuts, 10)
    const right = drill.map((s) => s.combo)
    expect(gradeDrill(drill, right, 30_000, 80)).toMatchObject({ correct: 10, score: 1300, passed: true })
    expect(gradeDrill(drill, right, 90_000, 80).score).toBe(1000)
    expect(gradeDrill(drill, [], 0, 80)).toMatchObject({ correct: 0, score: 0, passed: false })
    const seven = [...right.slice(0, 7), 1, null, {}]
    expect(gradeDrill(drill, seven, 60_000, 80)).toMatchObject({ correct: 7, passed: false })
    expect(gradeDrill(drill, seven, 60_000, 70).passed).toBe(true)
  })

  it("reads number and symbol keys by their place on the keyboard", () => {
    expect(press("!", "Digit1", { shiftKey: true })).toBe("Shift+1")
    expect(press("{", "BracketLeft", { ctrlKey: true, shiftKey: true })).toBe("Ctrl+Shift+[")
    expect(press("+", "NumpadAdd", { ctrlKey: true })).toBe("Ctrl+=")
  })

  it("writes typed shortcuts in one form and rejects keys a game cannot read", () => {
    expect(parseCombo("shift + ctrl + d")).toBe("Ctrl+Shift+D")
    expect(parseCombo("Cmd+j")).toBe("Ctrl+J")
    expect(parseCombo("space")).toBe("Space")
    for (const bad of ["", "Ctrl", "Ctrl+", "Ctrl++", "Ctrl+N", "Ctrl+Shift+T", "Alt+F4", "Enter", "constructor+A", "Win+E", "AB"]) {
      expect(parseCombo(bad), bad).toBeNull()
    }
  })

  it("accepts the starting list and explains bad changes", () => {
    expect(parseArcadeConfig(DEFAULT_ARCADE_CONFIG)).toEqual(DEFAULT_ARCADE_CONFIG)
    const line = { id: "a", action: "Line", combo: "l" }
    const save = (rows: unknown[], rest = {}) =>
      parseArcadeConfig({ drillLength: 10, passPct: 80, software: [{ id: "d5", name: " D5 ", shortcuts: rows }], ...rest })
    expect(save([line]).software).toEqual([{ id: "d5", name: "D5", shortcuts: [{ id: "a", action: "Line", combo: "L" }] }])
    expect(() => save([line, { id: "b", action: "Loop", combo: "L" }])).toThrow("L is already used by Line")
    expect(() => save([line, { id: "b", action: "line", combo: "K" }])).toThrow("already in D5")
    expect(() => save([line, { ...line, action: "Arc", combo: "A" }])).toThrow("invalid id")
    expect(() => save([{ ...line, combo: "Ctrl+W" }])).toThrow("cannot use the shortcut")
    expect(() => save([line], { drillLength: 3 })).toThrow("from 4 to 20")
    expect(() => save([line], { passPct: 80.5 })).toThrow("from 10 to 100")
    expect(() => parseArcadeConfig(null)).toThrow()
  })

  it("shows students only visible programs with enough shortcuts", () => {
    const rows = ["A", "B", "C", "D", "E"].map((combo) => ({ id: combo, action: combo, combo }))
    const config = {
      ...DEFAULT_ARCADE_CONFIG,
      software: [
        { id: "ok", name: "Ok", shortcuts: [{ ...rows[0], hidden: true }, ...rows.slice(1)] },
        { id: "few", name: "Few", shortcuts: rows.slice(0, 3) },
        { id: "off", name: "Off", hidden: true, shortcuts: rows },
      ],
    }
    const { software } = getPlayableConfig(config)
    expect(software.map((p) => p.id)).toEqual(["ok"])
    expect(software[0].shortcuts).toHaveLength(4)
  })
})

describe("Render Jams", () => {
  const jam = { starts_at: "2027-01-02T00:00:00Z", ends_at: "2027-01-04T00:00:00Z" }
  const at = (iso: string) => new Date(iso).getTime()

  it("moves through its phases", () => {
    expect(getJamPhase(jam, at("2027-01-01T23:59:59Z"))).toBe("upcoming")
    expect(getJamPhase(jam, at("2027-01-02T00:00:00Z"))).toBe("live")
    expect(getJamPhase(jam, at("2027-01-04T00:00:00Z"))).toBe("voting")
    expect(getJamPhase(jam, at("2027-01-07T00:00:00Z"))).toBe("closed")
    expect(getJamPhase({ ...jam, winner_entry_id: "x" }, at("2027-01-04T01:00:00Z"))).toBe("closed")
  })

  it("defaults to the next Saturday midnight in Phnom Penh", () => {
    expect(nextWeekendStart(at("2026-12-31T03:00:00Z")).toISOString()).toBe("2027-01-01T17:00:00.000Z")
    expect(nextWeekendStart(at("2027-01-02T03:00:00Z")).toISOString()).toBe("2027-01-08T17:00:00.000Z")
  })

  it("always saves a 48-hour window and rejects bad input", () => {
    const parsed = parseJamInput({ title: "A", brief: "B", starts_at: jam.starts_at })
    expect(parsed.ok && parsed.data.ends_at).toBe("2027-01-04T00:00:00.000Z")
    expect(parseJamInput({ title: "A", brief: "B" }).ok).toBe(false)
    expect(parseJamInput({ title: "A", brief: "B", starts_at: jam.starts_at, reference_image_url: "javascript:x" }).ok).toBe(false)
    expect(formatTimeLeft(49 * 3_600_000)).toBe("2d 1h")
    expect(formatTimeLeft(-5)).toBe("0m")
  })
})

describe("Badges and Portfolio Quest", () => {
  it("awards general and course badges only when earned", () => {
    expect(evaluateBadges({ counts: {}, longestStreak: 0 }, [])).toEqual([])
    const ids = evaluateBadges({ counts: { lesson_completed: 1, quiz_passed: 4 }, longestStreak: 7 }, [{ id: "c1", title: "D5" }]).map((b) => b.badge_id)
    expect(ids).toEqual(["skill:c1", "first-lesson", "streak-7"])
  })

  it("completes the quest only when every step is done", () => {
    const portfolio = { handle: "dara", headline: "Hi", bio: "Me", is_public: true }
    const full = { portfolio, itemCount: 3, badgeIds: ["first-lesson"], rendersNeeded: 3, isHidden: false }
    expect(buildPortfolioQuest(full).completed).toBe(true)
    expect(buildPortfolioQuest({ ...full, itemCount: 2 }).completed).toBe(false)
    expect(buildPortfolioQuest({ ...full, rendersNeeded: 5 }).completed).toBe(false)
    expect(buildPortfolioQuest({ ...full, rendersNeeded: 5, badgeIds: ["portfolio-ready"] }).completed).toBe(true)
    expect(buildPortfolioQuest({ ...full, isHidden: true }).completed).toBe(false)
    expect(buildPortfolioQuest({ ...full, portfolio: null, itemCount: 0, badgeIds: [] }).steps.some((s) => s.done)).toBe(false)
    expect(HANDLE_REGEX.test("../admin")).toBe(false)
  })

  it("accepts only images from the student's own folder", () => {
    const base = "https://x.supabase.co"
    const folder = `${base}/storage/v1/object/public/student-uploads`
    expect(isOwnUpload(`${folder}/me/a.png`, "me", base)).toBe(true)
    expect(isOwnUpload(`${folder}/other/a.png`, "me", base)).toBe(false)
    expect(isOwnUpload(`${folder}/me/../other/a.png`, "me", base)).toBe(false)
    expect(isOwnUpload("https://evil.example/a.png", "me", base)).toBe(false)
  })
})

describe("Skill tree", () => {
  const course = (courseId: string, prerequisiteCourseId: string | null): SkillTreeCourse => ({
    courseId, prerequisiteCourseId, slug: courseId, title: courseId, difficulty: null,
    hasAccess: false, prerequisiteLocked: false, completed: false, modules: [],
  })

  it("branches when one course opens several", () => {
    const [root, ...rest] = buildSkillTree([course("a", null), course("b", "a"), course("c", "a"), course("d", "b")])
    expect(rest).toEqual([])
    expect(root.children.map((c) => c.courseId)).toEqual(["b", "c"])
    expect(root.children[0].children[0].courseId).toBe("d")
  })

  it("keeps every course when the parent is unpublished or the links loop", () => {
    expect(buildSkillTree([course("a", "missing")]).map((c) => c.courseId)).toEqual(["a"])
    expect(buildSkillTree([course("a", "b"), course("b", "a")])).toHaveLength(2)
  })
})

describe("Site tracking", () => {
  const visitorId = "11111111-1111-4111-8111-111111111111"

  it("drops query strings, private pages and malformed events", () => {
    const events = parseSiteEvents(
      {
        visitorId,
        events: [
          { type: "page_view", path: "/courses?token=secret", referrer: "https://www.facebook.com/post/1" },
          { type: "page_view", path: "/", referrer: "https://www.archtipsbox.com/about" },
          { type: "click", path: "/", label: "  Get   in Touch " },
          { type: "click", path: "/" },
          { type: "page_view", path: "/account" },
          { type: "hack", path: "/" },
          null,
        ],
      },
      "archtipsbox.com"
    )
    expect(events).toEqual([
      { event_type: "page_view", path: "/courses", label: null, visitor_id: visitorId, referrer_host: "facebook.com" },
      { event_type: "page_view", path: "/", label: null, visitor_id: visitorId, referrer_host: null },
      { event_type: "click", path: "/", label: "Get in Touch", visitor_id: visitorId, referrer_host: null },
    ])
    expect(parseSiteEvents({ visitorId: "me", events: [{ type: "page_view", path: "/" }] }, "x")).toEqual([])
    expect(isTrackedPath("/administrator")).toBe(true)
    expect(isTrackedPath("/admin/courses")).toBe(false)
    expect(isBot("Googlebot/2.1")).toBe(true)
  })
})

describe("Migration security", () => {
  const sql = readFileSync(path.resolve(import.meta.dirname, "../../supabase/migrations/20261231000000_gamification_v2.sql"), "utf8")

  it("locks every new table to the server", () => {
    const tables = [...sql.matchAll(/CREATE TABLE IF NOT EXISTS public\.(\w+)/g)].map((m) => m[1])
    const locked = /FOREACH t IN ARRAY ARRAY\[([^\]]+)\]/.exec(sql)![1]
    expect(tables).toHaveLength(9)
    for (const table of tables) expect(locked).toContain(`'${table}'`)
  })
})

describe("weekly render jam", () => {
  const at = (iso: string) => new Date(iso).getTime()

  it("starts on Saturday in Phnom Penh, lasts 48 hours and is published", () => {
    const jam = buildWeeklyJam(at("2027-01-05T10:00:00Z"))
    expect(jam.starts_at).toBe("2027-01-08T17:00:00.000Z")
    expect(at(jam.ends_at) - at(jam.starts_at)).toBe(48 * 3_600_000)
    expect(jam.is_published).toBe(true)
    expect(isWeeklyJamId(jam.jam_id)).toBe(true)
  })

  it("gives the same jam all week and a new id and brief the week after", () => {
    const monday = buildWeeklyJam(at("2027-01-04T02:00:00Z"))
    const friday = buildWeeklyJam(at("2027-01-08T16:59:00Z"))
    const nextWeek = buildWeeklyJam(at("2027-01-11T02:00:00Z"))
    expect(friday).toEqual(monday)
    expect(nextWeek.jam_id).not.toBe(monday.jam_id)
    expect(nextWeek.title).not.toBe(monday.title)
  })

  it("uses every brief before repeating", () => {
    const titles = WEEKLY_BRIEFS.map((_, i) => buildWeeklyJam(at("2027-01-05T10:00:00Z") + i * 7 * 86_400_000).title)
    expect(new Set(titles).size).toBe(WEEKLY_BRIEFS.length)
  })
})
