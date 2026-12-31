import { readFileSync } from "node:fs"
import path from "node:path"
import type { SupabaseClient } from "@supabase/supabase-js"
import { describe, expect, it } from "vitest"
import {
  CourseDataError,
  escapeLikePattern,
  findPublishedCourseByIdOrSlug,
  getPublishedCourseDifficulty,
  getPublishedCourseDuration,
  getPublishedCourseInstructor,
  getPublishedCoursePrice,
  listPublishedCourses,
  lookupPublishedCourse,
  PUBLIC_COURSE_BASE_COLUMNS,
  PUBLIC_COURSE_COLUMNS_FULL,
  PUBLIC_COURSE_COLUMNS_WITH_PREREQUISITE,
  resolvePublishedCourse,
  retrieveCoursesForComparison,
  sanitizeSearchTerm,
  searchPublishedCourses,
} from "@/lib/chatbot/course-service"
import { ChatbotDatabaseError, toChatErrorResult } from "@/lib/chatbot/errors"
import { RESTRICTED_CHATBOT_FIELDS, type PublicCourseSummary } from "@/lib/chatbot/types"

const D5_ID = "d5c66d93-3d02-466d-a77b-6c6a46cd4cf7"
const ENSCAPE_ID = "eb919c63-4712-4fb3-81b4-25e2e8b2cc1c"

interface MockCallRecord {
  table: string
  selectCols: string | null
  eqFilters: Array<[string, unknown]>
  ilikeFilters: Array<[string, string]>
  orderCol: string | null
  limitCount: number | null
  orCalled: boolean
}

function createMockSupabase(options: {
  rows?: Array<Record<string, unknown>>
  error?: { code?: string; message: string } | null
  errorOnceForColumn?: string
}) {
  const calls: MockCallRecord[] = []
  let consumedOnce = false

  const client = {
    from(table: string) {
      const record: MockCallRecord = {
        table,
        selectCols: null,
        eqFilters: [],
        ilikeFilters: [],
        orderCol: null,
        limitCount: null,
        orCalled: false,
      }
      calls.push(record)

      const resolve = async () => {
        if (
          options.errorOnceForColumn &&
          !consumedOnce &&
          record.selectCols?.includes(options.errorOnceForColumn)
        ) {
          consumedOnce = true
          return {
            data: null,
            error: {
              code: "42703",
              message: `column courses.${options.errorOnceForColumn} does not exist`,
            },
          }
        }
        if (options.error) {
          return { data: null, error: options.error }
        }
        const filtered = (options.rows ?? []).filter((row) => {
          for (const [col, val] of record.eqFilters) {
            if (row[col] !== val) return false
          }
          return true
        })
        return { data: filtered, error: null }
      }

      const builder = {
        select(columns: string) {
          record.selectCols = columns
          return builder
        },
        eq(column: string, value: unknown) {
          record.eqFilters.push([column, value])
          return builder
        },
        ilike(column: string, pattern: string) {
          record.ilikeFilters.push([column, pattern])
          return builder
        },
        or() {
          record.orCalled = true
          return builder
        },
        order(column: string) {
          record.orderCol = column
          return builder
        },
        limit(count: number) {
          record.limitCount = count
          return resolve()
        },
        async maybeSingle() {
          const result = await resolve()
          if (result.error) return result
          return { data: result.data?.[0] ?? null, error: null }
        },
      }
      return builder
    },
    rpc: async () => ({ data: [], error: null }),
  }

  return { client: client as unknown as SupabaseClient, calls }
}

const sampleRows = [
  {
    course_id: D5_ID,
    slug: "d5-masterclass",
    title: "D5 Masterclass",
    description: "Real-time rendering with D5 Render.",
    category: "Rendering",
    difficulty: "intermediate",
    duration: "6 weeks",
    price: "49.99",
    features: ["Lighting", 123, "Materials"],
    instructor: "Bun Sambath",
    software_used: "D5 Render",
    lessons: 10,
    students: 1500,
    prerequisite_course_id: null,
    is_published: true,
    // Restricted fields that must be stripped even if returned unexpectedly.
    video_external_id: "SECRET-VID",
    video_source_type: "bunny_stream",
    video_url: "https://secret.example/video.m3u8",
    downloadable_asset_url: "https://secret.example/assets.zip",
    gumroad_url: "https://gumroad.example/private",
    required_plan_id: 2,
  },
  {
    course_id: ENSCAPE_ID,
    slug: "enscape-masterclass",
    title: "Enscape Masterclass",
    description: "Fast visualization with Enscape.",
    category: "Rendering",
    difficulty: "beginner",
    duration: "5 weeks",
    price: 0,
    features: ["Daylight"],
    instructor: "Bun Sambath",
    software_used: "Enscape",
    lessons: 0,
    students: 0,
    prerequisite_course_id: D5_ID,
    is_published: true,
  },
  {
    course_id: "00000000-0000-0000-0000-000000000099",
    slug: "draft-course",
    title: "Draft Secret Course",
    description: "Unpublished",
    category: "Rendering",
    difficulty: "advanced",
    duration: "10 weeks",
    price: "99.00",
    features: [],
    instructor: "Bun Sambath",
    software_used: "Blender",
    lessons: 20,
    students: 0,
    prerequisite_course_id: null,
    is_published: false,
  },
]

describe("listPublishedCourses", () => {
  it("queries only published rows with allowlisted columns and strips restricted fields", async () => {
    const { client, calls } = createMockSupabase({ rows: sampleRows })
    const courses = await listPublishedCourses(client)

    expect(calls).toHaveLength(1)
    expect(calls[0].table).toBe("courses")
    expect(calls[0].selectCols).toBe(PUBLIC_COURSE_COLUMNS_FULL)
    expect(calls[0].eqFilters).toEqual([["is_published", true]])
    expect(calls[0].orCalled).toBe(false)

    expect(courses).toHaveLength(2)
    expect(courses.map((c) => c.slug)).toEqual(["d5-masterclass", "enscape-masterclass"])

    // Preserves numeric values including 0 and filters non-string features.
    expect(courses[0].price).toBe(49.99)
    expect(courses[0].features).toEqual(["Lighting", "Materials"])
    expect(courses[1].price).toBe(0)
    expect(courses[1].lessons).toBe(0)
    expect(courses[1].students).toBe(0)

    for (const course of courses) {
      for (const forbidden of RESTRICTED_CHATBOT_FIELDS) {
        expect(course).not.toHaveProperty(forbidden)
      }
    }
  })

  it("falls back cleanly when showcase_projects or prerequisite_course_id columns are missing (42703)", async () => {
    const missingShowcase = createMockSupabase({
      rows: sampleRows,
      errorOnceForColumn: "showcase_projects",
    })
    const showcaseCourses = await listPublishedCourses(missingShowcase.client)
    expect(missingShowcase.calls).toHaveLength(2)
    expect(missingShowcase.calls[0].selectCols).toBe(PUBLIC_COURSE_COLUMNS_FULL)
    expect(missingShowcase.calls[1].selectCols).toBe(PUBLIC_COURSE_COLUMNS_WITH_PREREQUISITE)
    expect(showcaseCourses).toHaveLength(2)

    const { client, calls } = createMockSupabase({
      rows: sampleRows,
      errorOnceForColumn: "prerequisite_course_id",
    })
    const courses = await listPublishedCourses(client)

    expect(calls).toHaveLength(2)
    expect(calls[0].selectCols).toBe(PUBLIC_COURSE_COLUMNS_FULL)
    expect(calls[1].selectCols).toBe(PUBLIC_COURSE_BASE_COLUMNS)
    expect(courses).toHaveLength(2)
  })

  it("strips image URLs from showcase_projects while keeping educational metadata", async () => {
    const rowsWithShowcase = [
      {
        ...sampleRows[0],
        showcase_projects: [
          {
            title: "Modern Tropical Villa",
            category: "Exterior",
            scope: "Residential CGI",
            description: "Full daylight exterior scene rendered in D5 Render.",
            cover_image: "https://cdn.example/secret-cover.jpg",
            gallery_images: ["https://cdn.example/gallery-1.jpg"],
            skills: ["Daylight", "Materials"],
            software: ["D5 Render", "SketchUp"],
          },
        ],
      },
    ]
    const { client } = createMockSupabase({ rows: rowsWithShowcase })
    const [course] = await listPublishedCourses(client)
    expect(course?.showcase_projects).toEqual([
      {
        title: "Modern Tropical Villa",
        category: "Exterior",
        scope: "Residential CGI",
        description: "Full daylight exterior scene rendered in D5 Render.",
        skills: ["Daylight", "Materials"],
        software: ["D5 Render", "SketchUp"],
      },
    ])
    const serialized = JSON.stringify(course?.showcase_projects)
    expect(serialized).not.toContain("cover_image")
    expect(serialized).not.toContain("gallery_images")
    expect(serialized).not.toContain("secret-cover.jpg")
  })

  it("returns empty array when database is empty (no mock fallback) and throws typed error on DB failure", async () => {
    const empty = createMockSupabase({ rows: [] })
    expect(await listPublishedCourses(empty.client)).toEqual([])

    const failed = createMockSupabase({
      error: { code: "42501", message: "permission denied for relation courses" },
    })
    await expect(listPublishedCourses(failed.client)).rejects.toThrow(CourseDataError)
    try {
      await listPublishedCourses(failed.client)
    } catch (err) {
      expect(err).toBeInstanceOf(ChatbotDatabaseError)
      const mapped = toChatErrorResult(err)
      expect(mapped.status).toBe(500)
      expect(mapped.body.error.message).not.toContain("permission denied")
    }
  })
})

describe("findPublishedCourseByIdOrSlug", () => {
  it("looks up by exact UUID or slug with is_published = true", async () => {
    const byId = createMockSupabase({ rows: sampleRows })
    const foundById = await findPublishedCourseByIdOrSlug(D5_ID, byId.client)
    expect(foundById?.slug).toBe("d5-masterclass")
    expect(byId.calls[0].eqFilters).toEqual([
      ["course_id", D5_ID],
      ["is_published", true],
    ])

    const bySlug = createMockSupabase({ rows: sampleRows })
    const foundBySlug = await findPublishedCourseByIdOrSlug("Enscape-Masterclass", bySlug.client)
    expect(foundBySlug?.course_id).toBe(ENSCAPE_ID)
    expect(bySlug.calls[0].eqFilters).toEqual([
      ["slug", "enscape-masterclass"],
      ["is_published", true],
    ])
  })

  it("blocks injection-style identifiers without issuing a DB query", async () => {
    const spy = createMockSupabase({ rows: sampleRows })
    expect(await findPublishedCourseByIdOrSlug("d5,is_published.eq.false", spy.client)).toBeNull()
    expect(spy.calls).toHaveLength(0)
  })
})

describe("search sanitization and wildcard escaping", () => {
  it("strips PostgREST delimiters and control chars while keeping Khmer text", () => {
    expect(sanitizeSearchTerm("D5,is_published.eq.false); DROP TABLE--")).toBe(
      "D5 is_published.eq.false DROP TABLE--"
    )
    expect(sanitizeSearchTerm("  វគ្គសិក្សា\u0000D5\nRender  ")).toBe("វគ្គសិក្សា D5 Render")
    expect(escapeLikePattern("100%_test\\path")).toBe("100\\%\\_test\\\\path")
  })

  it("escapes LIKE wildcards in searchPublishedCourses and never calls .or()", async () => {
    const { client, calls } = createMockSupabase({ rows: sampleRows })
    await searchPublishedCourses("100%_D5\\master", client)

    expect(calls).toHaveLength(1)
    expect(calls[0].eqFilters).toEqual([["is_published", true]])
    expect(calls[0].ilikeFilters).toEqual([["title", "%100\\%\\_D5\\\\master%"]])
    expect(calls[0].orCalled).toBe(false)
  })
})

describe("lookupPublishedCourse and resolvePublishedCourse", () => {
  const catalog: PublicCourseSummary[] = [
    {
      course_id: D5_ID,
      slug: "d5-masterclass",
      title: "D5 Masterclass",
      description: null,
      category: "Rendering",
      difficulty: "intermediate",
      duration: "6 weeks",
      price: 49.99,
      features: [],
      instructor: "Bun Sambath",
      software_used: "D5 Render",
      lessons: 10,
      students: 1500,
      prerequisite_course_id: null,
    },
    {
      course_id: "d5aa0000-0000-0000-0000-000000000002",
      slug: "d5-animation",
      title: "D5 Animation",
      description: null,
      category: "Rendering",
      difficulty: "advanced",
      duration: "4 weeks",
      price: 39.99,
      features: [],
      instructor: "Bun Sambath",
      software_used: "D5 Render",
      lessons: 8,
      students: 400,
      prerequisite_course_id: D5_ID,
    },
    {
      course_id: ENSCAPE_ID,
      slug: "enscape-masterclass",
      title: "Enscape Masterclass",
      description: null,
      category: "Rendering",
      difficulty: "beginner",
      duration: "5 weeks",
      price: 49.99,
      features: [],
      instructor: "Bun Sambath",
      software_used: "Enscape",
      lessons: 35,
      students: 1200,
      prerequisite_course_id: null,
    },
  ]

  it("returns matched for exact UUID, slug, title, software keyword, and Khmer wrapper", () => {
    for (const q of [
      D5_ID,
      "enscape-masterclass",
      "Enscape Masterclass",
      "Enscape",
      "វគ្គសិក្សា Enscape",
    ]) {
      const result = resolvePublishedCourse(q, catalog)
      expect(result.status, q).toBe("matched")
    }
  })

  it("returns ambiguous when multiple courses share a keyword and not_found when absent", async () => {
    const ambiguous = resolvePublishedCourse("D5", catalog)
    expect(ambiguous.status).toBe("ambiguous")
    if (ambiguous.status === "ambiguous") {
      expect(ambiguous.candidates).toHaveLength(2)
    }

    const notFound = resolvePublishedCourse("React", catalog)
    expect(notFound).toEqual({ status: "not_found", query: "React" })

    const { client } = createMockSupabase({ rows: sampleRows })
    expect((await lookupPublishedCourse("Draft Secret Course", client)).status).toBe("not_found")
    expect((await lookupPublishedCourse("   ", client)).status).toBe("not_found")
  })

  it("enforces architectural guardrails against service role, mocks, caching, and raw .or()", () => {
    const src = readFileSync(path.resolve(process.cwd(), "lib/chatbot/course-service.ts"), "utf8")
    for (const forbidden of [
      "SUPABASE_SERVICE_ROLE_KEY",
      "lib/courses-data",
      "lib/supabase/db",
      "lib/supabase/server",
      "unstable_cache",
      ".or(",
    ]) {
      expect(src).not.toContain(forbidden)
    }
  })
})

describe("course-specific helpers and comparison batching", () => {
  it("retrieves exact price, duration, difficulty, and instructor for published courses only", async () => {
    const { client } = createMockSupabase({ rows: sampleRows })

    const price = await getPublishedCoursePrice("d5-masterclass", client)
    expect(price?.price).toBe(49.99)
    expect(price?.currency).toBe("USD")
    expect(price?.url).toBe("/courses/d5-masterclass")

    const freePrice = await getPublishedCoursePrice("enscape-masterclass", client)
    expect(freePrice?.price).toBe(0)

    const duration = await getPublishedCourseDuration("d5-masterclass", client)
    expect(duration?.duration).toBe("6 weeks")

    const difficulty = await getPublishedCourseDifficulty("enscape-masterclass", client)
    expect(difficulty?.difficulty).toBe("beginner")

    const instructor = await getPublishedCourseInstructor("d5-masterclass", client)
    expect(instructor?.instructor).toBe("Bun Sambath")

    expect(await getPublishedCoursePrice("draft-course", client)).toBeNull()
  })

  it("batches comparisons preserving exact prices, separating ambiguous/notFound, and enforcing maxCourses cap", async () => {
    const extraRows = [
      ...sampleRows,
      {
        ...sampleRows[0],
        course_id: "d5aa0000-0000-0000-0000-000000000002",
        slug: "d5-animation",
        title: "D5 Animation",
        price: "39.50",
      },
      {
        ...sampleRows[0],
        course_id: "00000000-0000-0000-0000-000000000003",
        slug: "photoshop-masterclass",
        title: "Photoshop Masterclass",
        software_used: "Adobe Photoshop",
        price: "29.00",
      },
    ]
    const { client } = createMockSupabase({ rows: extraRows })
    const batch = await retrieveCoursesForComparison(
      ["D5", "D5 Masterclass", "Enscape Masterclass", "Photoshop Masterclass", "React"],
      client,
      { maxCourses: 2, includeModules: false }
    )

    expect(batch.matched.map((c) => c.slug)).toEqual(["d5-masterclass", "enscape-masterclass"])
    expect(batch.matched[0]?.price).toBe(49.99)
    expect(batch.matched[1]?.price).toBe(0)
    expect(batch.ambiguous.map((a) => a.query)).toEqual(["D5"])
    expect(batch.notFound).toEqual(["React"])
    expect(batch.capped).toBe(true)
    expect(batch.maxCourses).toBe(2)
  })
})
