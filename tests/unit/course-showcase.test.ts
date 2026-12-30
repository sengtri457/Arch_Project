import { beforeEach, describe, expect, it, vi } from "vitest"
import {
  getShowcaseAllImages,
  isSafeImageUrl,
  MAX_SHOWCASE_GALLERY_IMAGES,
  MAX_SHOWCASE_PROJECTS,
  parseShowcaseProjects,
  validateAdminShowcasePayload,
} from "@/lib/courses/showcase"

const mockRequireAdminUser = vi.fn()
const mockGetServiceClient = vi.fn()

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({})),
}))

vi.mock("@/lib/gamification/server-access", async () => {
  const actual = await vi.importActual<typeof import("@/lib/gamification/server-access")>(
    "@/lib/gamification/server-access"
  )
  return {
    ...actual,
    requireAdminUser: (...args: unknown[]) => mockRequireAdminUser(...args),
    getServiceClient: () => mockGetServiceClient(),
  }
})

describe("Course showcase domain helpers", () => {
  it("validates safe image URLs and rejects script/data protocols", () => {
    expect(isSafeImageUrl("https://cdn.example.com/render.jpg")).toBe(true)
    expect(isSafeImageUrl("http://localhost:3000/render.png")).toBe(true)
    expect(isSafeImageUrl("/assets/images/M1.jpg")).toBe(true)
    expect(isSafeImageUrl("//evil.com/x.jpg")).toBe(false)
    expect(isSafeImageUrl("javascript:alert(1)")).toBe(false)
    expect(isSafeImageUrl("data:image/svg+xml,<svg/>")).toBe(false)
    expect(isSafeImageUrl("")).toBe(false)
  })

  it("parses valid showcase items, dedupes gallery against cover, and drops unsafe rows", () => {
    const parsed = parseShowcaseProjects([
      {
        id: "villa-day",
        title: "  Modern Tropical Villa  ",
        category: "Exterior",
        scope: "5 Final 4K Renders",
        description: "Build a photorealistic daytime villa exterior with natural foliage.",
        cover_image: "https://cdn.example.com/cover.jpg",
        gallery_images: [
          "https://cdn.example.com/cover.jpg",
          "https://cdn.example.com/angle-2.jpg",
          "javascript:alert(1)",
          "https://cdn.example.com/angle-2.jpg",
        ],
        skills: ["HDRI Lighting", "hdrI lighting", "Vegetation Scatter"],
        software: ["D5 Render", "SketchUp"],
      },
      {
        title: "Unsafe Project",
        description: "This item has an unsafe image url and must be dropped.",
        cover_image: "data:text/html,<script>alert(1)</script>",
      },
      null,
      "invalid",
    ])

    expect(parsed).toHaveLength(1)
    expect(parsed[0]).toEqual({
      id: "villa-day",
      title: "Modern Tropical Villa",
      category: "Exterior",
      scope: "5 Final 4K Renders",
      description: "Build a photorealistic daytime villa exterior with natural foliage.",
      cover_image: "https://cdn.example.com/cover.jpg",
      gallery_images: ["https://cdn.example.com/angle-2.jpg"],
      skills: ["HDRI Lighting", "Vegetation Scatter"],
      software: ["D5 Render", "SketchUp"],
    })

    expect(getShowcaseAllImages(parsed[0])).toEqual([
      "https://cdn.example.com/cover.jpg",
      "https://cdn.example.com/angle-2.jpg",
    ])
  })

  it("handles null and non-array inputs safely", () => {
    expect(parseShowcaseProjects(null)).toEqual([])
    expect(parseShowcaseProjects(undefined)).toEqual([])
    expect(parseShowcaseProjects({})).toEqual([])
  })

  it("validates admin payloads and enforces item/gallery limits", () => {
    const valid = validateAdminShowcasePayload({
      courseId: "d5-masterclass",
      showcase_projects: [
        {
          title: "Boutique Cafe Interior",
          category: "Interior",
          description: "Warm evening lighting study using emissives and glass reflections.",
          cover_image: "/assets/images/D5_class_img/M1.jpg",
          gallery_images: ["/assets/images/D5_class_img/M2.jpg"],
          skills: ["Artificial Lighting"],
          software: ["D5 Render"],
        },
      ],
    })
    expect(valid.ok).toBe(true)

    const tooManyProjects = validateAdminShowcasePayload({
      courseId: "d5-masterclass",
      showcase_projects: Array.from({ length: MAX_SHOWCASE_PROJECTS + 1 }, (_, i) => ({
        title: `Project ${i + 1}`,
        description: "Complete architectural visualization study with daylight.",
        cover_image: "/assets/images/M1.jpg",
      })),
    })
    expect(tooManyProjects.ok).toBe(false)

    const tooManyGallery = validateAdminShowcasePayload({
      courseId: "d5-masterclass",
      showcase_projects: [
        {
          title: "Villa",
          description: "Complete architectural visualization study with daylight.",
          cover_image: "/assets/images/M1.jpg",
          gallery_images: Array.from(
            { length: MAX_SHOWCASE_GALLERY_IMAGES + 1 },
            (_, i) => `/img-${i}.jpg`
          ),
        },
      ],
    })
    expect(tooManyGallery.ok).toBe(false)

    const unsafeCover = validateAdminShowcasePayload({
      courseId: "d5-masterclass",
      showcase_projects: [
        {
          title: "Villa",
          description: "Complete architectural visualization study with daylight.",
          cover_image: "javascript:evil()",
        },
      ],
    })
    expect(unsafeCover.ok).toBe(false)
  })
})

describe("PUT /api/admin/courses/showcase", () => {
  beforeEach(() => {
    mockRequireAdminUser.mockReset()
    mockGetServiceClient.mockReset()
  })

  it("rejects unauthenticated or non-admin requests with 403", async () => {
    mockRequireAdminUser.mockResolvedValue(null)
    const { PUT } = await import("@/app/api/admin/courses/showcase/route")
    const res = await PUT(
      new Request("http://localhost/api/admin/courses/showcase", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ courseId: "d5-masterclass", showcase_projects: [] }),
      })
    )
    expect(res.status).toBe(403)
  })

  it("rejects invalid payloads with 400", async () => {
    mockRequireAdminUser.mockResolvedValue({ id: "admin-1" })
    const { PUT } = await import("@/app/api/admin/courses/showcase/route")
    const res = await PUT(
      new Request("http://localhost/api/admin/courses/showcase", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          courseId: "d5-masterclass",
          showcase_projects: [
            {
              title: "X",
              description: "short",
              cover_image: "javascript:bad",
            },
          ],
        }),
      })
    )
    expect(res.status).toBe(400)
  })

  it("persists normalized showcase projects for admin users", async () => {
    mockRequireAdminUser.mockResolvedValue({ id: "admin-1" })
    const mockUpdate = vi.fn(() => ({
      eq: vi.fn(() => ({
        select: vi.fn(() => ({
          maybeSingle: vi.fn(async () => ({
            data: {
              course_id: "d5c66d93-3d02-466d-a77b-6c6a46cd4cf7",
              slug: "d5-masterclass",
              showcase_projects: [
                {
                  id: "modern-villa",
                  title: "Modern Villa",
                  category: "Exterior",
                  description: "Full exterior visualization render and landscape workflow.",
                  cover_image: "https://cdn.example.com/villa.jpg",
                  gallery_images: [],
                  skills: ["HDRI Lighting"],
                  software: ["D5 Render"],
                },
              ],
            },
            error: null,
          })),
        })),
      })),
    }))

    mockGetServiceClient.mockReturnValue({
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            maybeSingle: vi.fn(async () => ({
              data: {
                course_id: "d5c66d93-3d02-466d-a77b-6c6a46cd4cf7",
                slug: "d5-masterclass",
              },
              error: null,
            })),
          })),
        })),
        update: mockUpdate,
      })),
    })

    const { PUT } = await import("@/app/api/admin/courses/showcase/route")
    const res = await PUT(
      new Request("http://localhost/api/admin/courses/showcase", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          courseId: "d5-masterclass",
          showcase_projects: [
            {
              title: "Modern Villa",
              category: "Exterior",
              description: "Full exterior visualization render and landscape workflow.",
              cover_image: "https://cdn.example.com/villa.jpg",
              gallery_images: ["https://cdn.example.com/villa.jpg"],
              skills: ["HDRI Lighting"],
              software: ["D5 Render"],
            },
          ],
        }),
      })
    )

    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.success).toBe(true)
    expect(json.showcase_projects).toHaveLength(1)
    expect(mockUpdate).toHaveBeenCalledTimes(1)
  })
})
