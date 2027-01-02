import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }))

import { hasFinishedChapter } from "@/lib/gamification/play-access"
import { getPlayAccess } from "@/lib/gamification/play-server"

const chapters = [
  { module_id: "m2", course_id: "c1", order_index: 2 },
  { module_id: "m1", course_id: "c1", order_index: 1 },
]
const lessons = [
  { lesson_id: "l0", course_id: "c1", module_id: null },
  { lesson_id: "l1", course_id: "c1", module_id: "m1" },
  { lesson_id: "l2", course_id: "c1", module_id: "m2" },
  { lesson_id: "l3", course_id: "c1", module_id: "draft" },
]

describe("hasFinishedChapter", () => {
  it("needs every lesson of one chapter, in any order", () => {
    expect(hasFinishedChapter(chapters, lessons, new Set())).toBe(false)
    expect(hasFinishedChapter(chapters, lessons, new Set(["l1"]))).toBe(false)
    expect(hasFinishedChapter(chapters, lessons, new Set(["l0", "l1"]))).toBe(true)
    expect(hasFinishedChapter(chapters, lessons, new Set(["l2"]))).toBe(true)
  })

  it("ignores draft chapters and chapters without lessons", () => {
    expect(hasFinishedChapter(chapters, lessons, new Set(["l3"]))).toBe(false)
    expect(hasFinishedChapter(chapters, [], new Set(["l1"]))).toBe(false)
  })

  it("treats a course without chapters as one chapter", () => {
    const plain = [
      { lesson_id: "a", course_id: "c2", module_id: null },
      { lesson_id: "b", course_id: "c2", module_id: null },
    ]
    expect(hasFinishedChapter([], plain, new Set(["a"]))).toBe(false)
    expect(hasFinishedChapter([], plain, new Set(["a", "b"]))).toBe(true)
  })
})

function fakeService(tables: Record<string, unknown>) {
  return {
    from: (table: string) => {
      const query: any = { then: (resolve: any) => resolve({ data: tables[table] ?? null, error: null }) }
      for (const method of ["select", "eq", "in", "order", "limit", "maybeSingle"]) query[method] = () => query
      return query
    },
  } as any
}
const student = { id: "u1", email: "student@example.com" } as any

describe("getPlayAccess", () => {
  beforeEach(() => vi.stubEnv("NEXT_PUBLIC_BYPASS_EMAILS", "boss@example.com"))

  it("locks a student without a finished chapter and points to their course", async () => {
    const service = fakeService({
      profiles: { role: "student" },
      lesson_progress: [{ lesson_id: "l1", course_id: "c1", is_completed: true }],
      course_modules: chapters,
      lessons,
      courses: { slug: "d5-masterclass" },
    })
    expect(await getPlayAccess(service, student)).toEqual({
      unlocked: false,
      continueHref: "/courses/d5-masterclass/modules",
    })
  })

  it("locks someone with no course at all", async () => {
    const service = fakeService({ profiles: { role: "student" }, lesson_progress: [] })
    expect(await getPlayAccess(service, student)).toEqual({ unlocked: false, continueHref: "/courses" })
  })

  it("opens after one finished chapter, and for staff and bypass emails", async () => {
    const finished = fakeService({
      profiles: { role: "student" },
      lesson_progress: [{ lesson_id: "l2", course_id: "c1", is_completed: true }],
      course_modules: chapters,
      lessons,
    })
    expect((await getPlayAccess(finished, student)).unlocked).toBe(true)
    expect((await getPlayAccess(fakeService({ profiles: { role: "instructor" } }), student)).unlocked).toBe(true)
    expect((await getPlayAccess(fakeService({}), { ...student, email: "boss@example.com" })).unlocked).toBe(true)
  })
})
