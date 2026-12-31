import type { SupabaseClient } from "@supabase/supabase-js"
import { describe, expect, it, vi } from "vitest"
import {
  buildCourseUrl,
  getCourseChapters,
  getPublishedCourseContent,
  getPublishedCourseDetail,
  getPublishedCourseDifficulty,
  getPublishedCourseDuration,
  getPublishedCourseInstructor,
  getPublishedCourseModules,
  getPublishedCoursePrerequisites,
  getPublishedCoursePrice,
  toCourseSourceReference,
} from "@/lib/chatbot/course-service"
import { RESTRICTED_CHATBOT_FIELDS } from "@/lib/chatbot/types"

const D5_ID = "d5c66d93-3d02-466d-a77b-6c6a46cd4cf7"
const ENSCAPE_ID = "eb919c63-4712-4fb3-81b4-25e2e8b2cc1c"
const DRAFT_ID = "00000000-0000-0000-0000-000000000099"

function createMockSupabase(options: {
  courses: Array<Record<string, unknown>>
  modulesRpc?: (slug: string) => { data: unknown; error: { message: string } | null }
  curriculumRpc?: (slug: string) => { data: unknown; error: { message: string } | null }
}) {
  const tableCalls: string[] = []
  const rpcCalls: Array<{ fn: string; params: Record<string, unknown> }> = []

  const client = {
    from(table: string) {
      tableCalls.push(table)
      const filters: Array<[string, unknown]> = []
      const builder = {
        select() {
          return builder
        },
        eq(col: string, val: unknown) {
          filters.push([col, val])
          return builder
        },
        async maybeSingle() {
          const match = options.courses.find((row) =>
            filters.every(([col, val]) => row[col] === val)
          )
          return { data: match ?? null, error: null }
        },
      }
      return builder
    },
    async rpc(fn: string, params: Record<string, unknown>) {
      rpcCalls.push({ fn, params })
      const slug = String(params.p_slug ?? "")
      if (fn === "get_course_modules") {
        return options.modulesRpc
          ? options.modulesRpc(slug)
          : { data: [], error: null }
      }
      if (fn === "get_course_curriculum") {
        return options.curriculumRpc
          ? options.curriculumRpc(slug)
          : { data: [], error: null }
      }
      return { data: null, error: { message: `Unexpected RPC: ${fn}` } }
    },
  }

  return { client: client as unknown as SupabaseClient, tableCalls, rpcCalls }
}

const baseCourses = [
  {
    course_id: D5_ID,
    slug: "d5-masterclass",
    title: "D5 Masterclass",
    description: "Real-time rendering with D5.",
    category: "Rendering",
    difficulty: "intermediate",
    duration: "6 weeks",
    price: "49.99",
    features: ["Lighting", "Materials"],
    instructor: "Bun Sambath",
    software_used: "D5 Render",
    lessons: 10,
    students: 1500,
    prerequisite_course_id: null,
    is_published: true,
  },
  {
    course_id: ENSCAPE_ID,
    slug: "enscape-masterclass",
    title: "Enscape Masterclass",
    description: null,
    category: "Rendering",
    difficulty: null,
    duration: null,
    price: 0,
    features: [],
    instructor: null,
    software_used: "Enscape",
    lessons: 0,
    students: 0,
    prerequisite_course_id: D5_ID,
    is_published: true,
  },
  {
    course_id: DRAFT_ID,
    slug: "draft-course",
    title: "Draft Hidden Course",
    description: "Secret draft",
    category: "Rendering",
    difficulty: "advanced",
    duration: "10 weeks",
    price: "199.00",
    features: [],
    instructor: "Bun Sambath",
    software_used: "Blender",
    lessons: 5,
    students: 0,
    prerequisite_course_id: null,
    is_published: false,
  },
]

describe("course URL and source reference helpers", () => {
  it("always emits canonical /courses/[slug] URLs", () => {
    expect(buildCourseUrl("d5-masterclass")).toBe("/courses/d5-masterclass")
    expect(
      toCourseSourceReference({
        course_id: D5_ID,
        title: "D5 Masterclass",
        slug: "d5-masterclass",
      })
    ).toEqual({
      id: D5_ID,
      title: "D5 Masterclass",
      url: "/courses/d5-masterclass",
    })
  })
})

describe("getPublishedCourseDetail and prerequisite resolution", () => {
  it("returns full allowlisted course detail with resolved published prerequisite", async () => {
    const { client, tableCalls } = createMockSupabase({
      courses: baseCourses,
      modulesRpc: () => ({
        data: [
          {
            module_id: "mod-2",
            course_id: ENSCAPE_ID,
            module_order_index: 2,
            module_title: "Module 02",
            module_description: "Lighting",
            is_published: true,
            lessons: [
              {
                lesson_id: "les-2",
                order_index: 2,
                title: "Artificial Lights",
                duration_minutes: 15,
                is_preview: false,
                video_external_id: "SECRET-VID-2",
                video_source_type: "bunny_stream",
                video_url: "https://secret.example/2.m3u8",
                downloadable_asset_url: "https://secret.example/2.zip",
                thumbnail_url: "https://cdn.example/2.jpg",
              },
              {
                lesson_id: "les-1",
                order_index: 1,
                title: "Daylight Setup",
                duration_minutes: 10,
                is_preview: true,
                video_external_id: "SECRET-VID-1",
              },
            ],
          },
          {
            module_id: "mod-hidden",
            course_id: ENSCAPE_ID,
            module_order_index: 3,
            module_title: "Hidden Unpublished Module",
            is_published: false,
            lessons: [{ lesson_id: "les-h", order_index: 1, title: "Draft Lesson" }],
          },
        ],
        error: null,
      }),
    })

    const detail = await getPublishedCourseDetail("enscape-masterclass", client)
    expect(detail).not.toBeNull()
    expect(detail?.url).toBe("/courses/enscape-masterclass")
    expect(detail?.price).toBe(0)
    expect(detail?.prerequisite_course).toEqual({
      course_id: D5_ID,
      slug: "d5-masterclass",
      title: "D5 Masterclass",
      url: "/courses/d5-masterclass",
    })
    expect(detail?.prerequisites).toBeNull()
    expect(detail?.modules).toHaveLength(1)
    expect(detail?.modules[0].lessons.map((l) => l.title)).toEqual([
      "Daylight Setup",
      "Artificial Lights",
    ])
    expect(detail?.modules[0].lessons[0]).toEqual({
      lesson_id: "les-1",
      order_index: 1,
      title: "Daylight Setup",
      duration_minutes: 10,
      is_preview: true,
    })

    // Verify restricted fields and secret values never appear anywhere in output.
    const serialized = JSON.stringify(detail)
    for (const forbidden of [
      ...RESTRICTED_CHATBOT_FIELDS,
      "SECRET-VID-1",
      "SECRET-VID-2",
      "secret.example",
      "Hidden Unpublished Module",
      "thumbnail_url",
      "cover_image",
    ]) {
      expect(serialized).not.toContain(forbidden)
    }

    // Never queries private tables.
    expect(tableCalls.every((t) => t === "courses")).toBe(true)
  })

  it("hides unpublished prerequisite courses and returns null for unpublished courses", async () => {
    const withDraftPrereq = baseCourses.map((c) =>
      c.course_id === ENSCAPE_ID ? { ...c, prerequisite_course_id: DRAFT_ID } : c
    )
    const { client } = createMockSupabase({ courses: withDraftPrereq })

    const prereqInfo = await getPublishedCoursePrerequisites("enscape-masterclass", client)
    expect(prereqInfo?.prerequisite_course).toBeNull()
    expect(prereqInfo?.prerequisites).toBeNull()
    expect(prereqInfo?.available).toBe(false)

    const draftCheck = createMockSupabase({ courses: withDraftPrereq })
    expect(await getPublishedCourseDetail("draft-course", draftCheck.client)).toBeNull()
    expect(draftCheck.rpcCalls).toHaveLength(0)
  })
})

describe("getPublishedCourseModules security gate and fallback", () => {
  it("never calls syllabus RPCs for an unpublished course", async () => {
    const { client, rpcCalls } = createMockSupabase({ courses: baseCourses })
    const modules = await getPublishedCourseModules(
      { course_id: DRAFT_ID, slug: "draft-course" },
      client
    )
    expect(modules).toEqual([])
    expect(rpcCalls).toHaveLength(0)
  })

  it("falls back to get_course_curriculum for module-less published courses and strips asset URLs", async () => {
    const { client, rpcCalls } = createMockSupabase({
      courses: baseCourses,
      modulesRpc: () => ({ data: [], error: null }),
      curriculumRpc: () => ({
        data: [
          {
            lesson_id: "c-2",
            order_index: 2,
            title: "Lesson Two",
            duration_minutes: 12,
            is_preview: false,
            downloadable_asset_url: "https://secret.example/file.rar",
            thumbnail_url: "https://cdn.example/c2.jpg",
          },
          {
            lesson_id: "c-1",
            order_index: 1,
            title: "Lesson One",
            duration_minutes: 8,
            is_preview: true,
            downloadable_asset_url: "https://secret.example/file1.rar",
          },
        ],
        error: null,
      }),
    })

    const modules = await getPublishedCourseModules(
      { course_id: D5_ID, slug: "d5-masterclass" },
      client
    )
    expect(rpcCalls.map((c) => c.fn)).toEqual(["get_course_modules", "get_course_curriculum"])
    expect(modules).toHaveLength(1)
    expect(modules[0].title).toBe("Course Curriculum")
    expect(modules[0].lessons.map((l) => l.title)).toEqual(["Lesson One", "Lesson Two"])

    const serialized = JSON.stringify(modules)
    expect(serialized).not.toContain("downloadable_asset_url")
    expect(serialized).not.toContain("secret.example")
    expect(serialized).not.toContain("thumbnail_url")
  })

  it("returns empty array cleanly when a published course has zero modules and zero lessons", async () => {
    const { client } = createMockSupabase({
      courses: baseCourses,
      modulesRpc: () => ({ data: [], error: null }),
      curriculumRpc: () => ({ data: [], error: null }),
    })
    expect(await getPublishedCourseContent("d5-masterclass", client)).toMatchObject({
      slug: "d5-masterclass",
      modules: [],
    })
  })
})

describe("intent-mapped helpers and getCourseChapters compatibility", () => {
  it("preserves exact DB values and explicit nulls without inventing defaults", async () => {
    const { client } = createMockSupabase({ courses: baseCourses })

    expect(await getPublishedCoursePrice("d5-masterclass", client)).toEqual({
      course_id: D5_ID,
      title: "D5 Masterclass",
      slug: "d5-masterclass",
      url: "/courses/d5-masterclass",
      price: 49.99,
      currency: "USD",
    })
    expect(await getPublishedCourseDuration("enscape-masterclass", client)).toMatchObject({
      duration: null,
    })
    expect(await getPublishedCourseDifficulty("enscape-masterclass", client)).toMatchObject({
      difficulty: null,
    })
    expect(await getPublishedCourseInstructor("enscape-masterclass", client)).toMatchObject({
      instructor: null,
    })
  })

  it("keeps getCourseChapters returning null safely on RPC errors", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    const { client } = createMockSupabase({
      courses: baseCourses,
      modulesRpc: () => ({ data: null, error: { message: "rpc boom" } }),
    })
    const chapters = await getCourseChapters(
      {
        id: D5_ID,
        title: "D5 Masterclass",
        slug: "d5-masterclass",
        description: null,
        price: 49.99,
        level: "intermediate",
        duration: "6 weeks",
        category: "Rendering",
        software: "D5 Render",
        instructor: "Bun Sambath",
        lessonCount: 10,
        features: [],
        prerequisiteId: null,
      },
      client
    )
    expect(chapters).toBeNull()
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })
})
