import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }))

import { filterAccessibleCourseIds, hasFinishedChapter } from "@/lib/gamification/play-access"
import { getPlayAccess } from "@/lib/gamification/play-server"
import { hasPlanAccessToCourse } from "@/lib/gamification/server-access"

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
const FUTURE = new Date(Date.now() + 86_400_000).toISOString()
const PAST = new Date(Date.now() - 86_400_000).toISOString()

describe("hasPlanAccessToCourse", () => {
  it("checks explicit or fallback required_plan_id against an unexpired active subscription", () => {
    const activeTier2 = { plan_id: 2, current_period_end: FUTURE }
    const expiredTier3 = { plan_id: 3, current_period_end: PAST }
    expect(hasPlanAccessToCourse({ slug: "d5-masterclass", required_plan_id: null }, activeTier2)).toBe(true)
    expect(hasPlanAccessToCourse({ slug: "photoshop-masterclass", required_plan_id: null }, activeTier2)).toBe(false)
    expect(hasPlanAccessToCourse({ slug: "custom-course", required_plan_id: 2 }, activeTier2)).toBe(true)
    expect(hasPlanAccessToCourse({ slug: "custom-course", required_plan_id: 3 }, activeTier2)).toBe(false)
    expect(hasPlanAccessToCourse({ slug: "custom-course", required_plan_id: null }, activeTier2)).toBe(false)
    expect(hasPlanAccessToCourse({ slug: "d5-masterclass", required_plan_id: 2 }, expiredTier3)).toBe(false)
    expect(hasPlanAccessToCourse({ slug: "d5-masterclass", required_plan_id: 2 }, null)).toBe(false)
  })
})

describe("filterAccessibleCourseIds", () => {
  it("returns the union of direct enrollments and plan-accessible courses", () => {
    const courses = [
      { course_id: "c1", slug: "d5-masterclass", required_plan_id: 2 },
      { course_id: "c2", slug: "photoshop-masterclass", required_plan_id: 3 },
      { course_id: "c3", slug: "special-course", required_plan_id: null },
    ]
    const ids = filterAccessibleCourseIds(courses, new Set(["c3"]), { plan_id: 2, current_period_end: FUTURE })
    expect([...ids].sort()).toEqual(["c1", "c3"])
  })
})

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
      let single = false
      const query: any = {
        then: (resolve: any) => {
          const val = tables[table] ?? null
          const data = single && Array.isArray(val) ? (val[0] ?? null) : val
          return resolve({ data, error: null })
        },
      }
      for (const method of ["select", "eq", "in", "order", "limit"]) query[method] = () => query
      query.maybeSingle = () => ((single = true), query)
      return query
    },
  } as any
}
const student = { id: "u1", email: "student@example.com" } as any

describe("getPlayAccess", () => {
  beforeEach(() => vi.stubEnv("NEXT_PUBLIC_BYPASS_EMAILS", "boss@example.com"))

  it("ignores completed free preview lessons when the student has no course access", async () => {
    const service = fakeService({
      profiles: { role: "student" },
      course_enrollments: [],
      user_subscriptions: null,
      lesson_progress: [{ lesson_id: "l2", course_id: "c1", is_completed: true }],
      course_modules: chapters,
      lessons,
      courses: [{ course_id: "c1", slug: "d5-masterclass", required_plan_id: 2 }],
    })
    expect(await getPlayAccess(service, student)).toEqual({
      unlocked: false,
      hasCourseAccess: false,
      continueHref: "/courses",
    })
  })

  it("locks a student with an expired subscription even if a chapter is finished", async () => {
    const service = fakeService({
      profiles: { role: "student" },
      course_enrollments: [],
      user_subscriptions: { plan_id: 3, current_period_end: PAST },
      lesson_progress: [{ lesson_id: "l2", course_id: "c1", is_completed: true }],
      course_modules: chapters,
      lessons,
      courses: [{ course_id: "c1", slug: "d5-masterclass", required_plan_id: 2 }],
    })
    expect(await getPlayAccess(service, student)).toEqual({
      unlocked: false,
      hasCourseAccess: false,
      continueHref: "/courses",
    })
  })

  it("locks a student with an insufficient subscription tier", async () => {
    const service = fakeService({
      profiles: { role: "student" },
      course_enrollments: [],
      user_subscriptions: { plan_id: 1, current_period_end: FUTURE },
      lesson_progress: [{ lesson_id: "l2", course_id: "c1", is_completed: true }],
      course_modules: chapters,
      lessons,
      courses: [{ course_id: "c1", slug: "d5-masterclass", required_plan_id: 2 }],
    })
    expect(await getPlayAccess(service, student)).toEqual({
      unlocked: false,
      hasCourseAccess: false,
      continueHref: "/courses",
    })
  })

  it("locks an enrolled student without a finished chapter and points to their accessible course", async () => {
    const service = fakeService({
      profiles: { role: "student" },
      course_enrollments: [{ course_id: "c1" }],
      user_subscriptions: null,
      lesson_progress: [
        { lesson_id: "preview-1", course_id: "unowned", is_completed: true },
        { lesson_id: "l1", course_id: "c1", is_completed: true },
      ],
      course_modules: chapters,
      lessons,
      courses: [{ course_id: "c1", slug: "d5-masterclass", required_plan_id: 2 }],
    })
    expect(await getPlayAccess(service, student)).toEqual({
      unlocked: false,
      hasCourseAccess: true,
      continueHref: "/courses/d5-masterclass/modules",
    })
  })

  it("locks an active unexpired subscriber with no progress yet and points to an accessible course", async () => {
    const service = fakeService({
      profiles: { role: "student" },
      course_enrollments: [],
      user_subscriptions: { plan_id: 2, current_period_end: FUTURE },
      lesson_progress: [],
      courses: [
        { course_id: "c2", slug: "photoshop-masterclass", required_plan_id: 3 },
        { course_id: "c1", slug: "d5-masterclass", required_plan_id: 2 },
      ],
    })
    expect(await getPlayAccess(service, student)).toEqual({
      unlocked: false,
      hasCourseAccess: true,
      continueHref: "/courses/d5-masterclass/modules",
    })
  })

  it("locks someone with no course at all", async () => {
    const service = fakeService({
      profiles: { role: "student" },
      course_enrollments: [],
      user_subscriptions: null,
      lesson_progress: [],
    })
    expect(await getPlayAccess(service, student)).toEqual({
      unlocked: false,
      hasCourseAccess: false,
      continueHref: "/courses",
    })
  })

  it("opens after one finished chapter in an enrolled or subscribed course, and for staff/bypass", async () => {
    const enrolled = fakeService({
      profiles: { role: "student" },
      course_enrollments: [{ course_id: "c1" }],
      user_subscriptions: null,
      lesson_progress: [{ lesson_id: "l2", course_id: "c1", is_completed: true }],
      course_modules: chapters,
      lessons,
    })
    const subscribed = fakeService({
      profiles: { role: "student" },
      course_enrollments: [],
      user_subscriptions: { plan_id: 2, current_period_end: FUTURE },
      courses: [{ course_id: "c1", slug: "d5-masterclass", required_plan_id: 2 }],
      lesson_progress: [{ lesson_id: "l2", course_id: "c1", is_completed: true }],
      course_modules: chapters,
      lessons,
    })
    expect(await getPlayAccess(enrolled, student)).toEqual({ unlocked: true, hasCourseAccess: true, continueHref: "/courses" })
    expect(await getPlayAccess(subscribed, student)).toEqual({ unlocked: true, hasCourseAccess: true, continueHref: "/courses" })
    expect(await getPlayAccess(fakeService({ profiles: { role: "instructor" } }), student)).toEqual({
      unlocked: true,
      hasCourseAccess: true,
      continueHref: "/courses",
    })
    expect(await getPlayAccess(fakeService({}), { ...student, email: "boss@example.com" })).toEqual({
      unlocked: true,
      hasCourseAccess: true,
      continueHref: "/courses",
    })
  })
})
