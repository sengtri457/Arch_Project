import type { SupabaseClient } from "@supabase/supabase-js"
import { beforeEach, describe, expect, it, vi } from "vitest"
import {
  ARCHTIPSBOX_SITE_PROFILE,
  getPublicWebsiteInfo,
  listActiveSubscriptionPlans,
  listPublishedProjects,
  PUBLIC_PLAN_COLUMNS,
  PUBLIC_PROJECT_COLUMNS,
  selectWebsiteSources,
} from "@/lib/chatbot/site-info-service"

interface MockCall {
  table: string
  selectCols: string | null
  eqFilters: Array<[string, unknown]>
}

function createMockSupabase(options: {
  plans?: Array<Record<string, unknown>>
  projects?: Array<Record<string, unknown>>
  plansError?: { message: string } | null
  projectsError?: { message: string } | null
}) {
  const calls: MockCall[] = []

  const client = {
    from(table: string) {
      const record: MockCall = { table, selectCols: null, eqFilters: [] }
      calls.push(record)

      const resolve = async () => {
        if (table === "subscription_plans") {
          if (options.plansError) return { data: null, error: options.plansError }
          const rows = (options.plans ?? []).filter((row) =>
            record.eqFilters.every(([col, val]) => row[col] === val)
          )
          return { data: rows, error: null }
        }
        if (table === "projects") {
          if (options.projectsError) return { data: null, error: options.projectsError }
          const rows = (options.projects ?? []).filter((row) =>
            record.eqFilters.every(([col, val]) => row[col] === val)
          )
          return { data: rows, error: null }
        }
        return { data: [], error: null }
      }

      const builder = {
        select(cols: string) {
          record.selectCols = cols
          return builder
        },
        eq(col: string, val: unknown) {
          record.eqFilters.push([col, val])
          return builder
        },
        order() {
          return builder
        },
        limit() {
          return resolve()
        },
      }
      return builder
    },
  }

  return { client: client as unknown as SupabaseClient, calls }
}

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {})
})

describe("ARCHTIPSBOX_SITE_PROFILE", () => {
  it("contains verified ArchTipsBox facts with no template placeholders", () => {
    const serialized = JSON.stringify(ARCHTIPSBOX_SITE_PROFILE)
    expect(ARCHTIPSBOX_SITE_PROFILE.contact.email).toBe("archtipsbox@gmail.com")
    expect(ARCHTIPSBOX_SITE_PROFILE.contact.telegram).toBe("@architectstipbox")
    expect(ARCHTIPSBOX_SITE_PROFILE.founder).toContain("Bun Sambath")
    expect(ARCHTIPSBOX_SITE_PROFILE.payments.methods).toContain("Bakong KHQR")
    expect(ARCHTIPSBOX_SITE_PROFILE.refundPolicy).toContain("/terms")
    expect(serialized).not.toMatch(/\[DESCRIBE|\[COMPANY LEGAL NAME|\[CONTACT EMAIL|\[MINIMUM AGE/i)
  })
})

describe("live public website queries", () => {
  it("lists only active subscription plans with exact numeric prices", async () => {
    const { client, calls } = createMockSupabase({
      plans: [
        {
          plan_id: 1,
          plan_code: "FREE",
          name: "Free tier access",
          price_usd: "0.00",
          billing_interval: "monthly",
          is_active: true,
        },
        {
          plan_id: 2,
          plan_code: "STUDENT_PRO",
          name: "Student Pro Plan",
          price_usd: "15.00",
          billing_interval: "monthly",
          is_active: true,
        },
        {
          plan_id: 3,
          plan_code: "HIDDEN",
          name: "Legacy Plan",
          price_usd: "5.00",
          billing_interval: "monthly",
          is_active: false,
        },
      ],
    })

    const plans = await listActiveSubscriptionPlans(client)
    expect(calls[0]).toEqual({
      table: "subscription_plans",
      selectCols: PUBLIC_PLAN_COLUMNS,
      eqFilters: [["is_active", true]],
    })
    expect(plans.map((p) => p.plan_code)).toEqual(["FREE", "STUDENT_PRO"])
    expect(plans[0]?.price_usd).toBe(0)
    expect(plans[1]?.price_usd).toBe(15)
  })

  it("lists only published projects and strips restricted media/client/creator columns", async () => {
    const { client, calls } = createMockSupabase({
      projects: [
        {
          project_id: "proj-1",
          slug: "modern-villa",
          title: "Modern Villa",
          category: "Exterior",
          software_used: "D5 Render",
          year: "2026",
          location: "Phnom Penh",
          is_featured: true,
          is_published: true,
          downloadable_asset_url: "SECRET_ASSET",
          required_plan_id: 2,
          created_by: "admin-uuid",
          client: "Private Client",
          price: "$5,000",
        },
        {
          project_id: "proj-2",
          slug: "draft-tower",
          title: "Secret Draft Tower",
          is_published: false,
        },
      ],
    })

    const projects = await listPublishedProjects(client)
    expect(calls[0]).toEqual({
      table: "projects",
      selectCols: PUBLIC_PROJECT_COLUMNS,
      eqFilters: [["is_published", true]],
    })
    expect(projects).toHaveLength(1)
    expect(projects[0]).toEqual({
      project_id: "proj-1",
      slug: "modern-villa",
      title: "Modern Villa",
      category: "Exterior",
      software_used: "D5 Render",
      year: "2026",
      location: "Phnom Penh",
      is_featured: true,
      url: "/projects/modern-villa",
    })
    const serialized = JSON.stringify(projects)
    expect(serialized).not.toContain("SECRET_ASSET")
    expect(serialized).not.toContain("Private Client")
    expect(serialized).not.toContain("admin-uuid")
    expect(serialized).not.toContain("$5,000")
  })

  it("degrades gracefully with sanitized warnings when DB reads fail", async () => {
    const { client } = createMockSupabase({
      plansError: { message: "Bearer secret-jwt timeout" },
      projectsError: { message: "admin@archtipsbox.com\nBAD LOG" },
    })

    const info = await getPublicWebsiteInfo(client)
    expect(info.site).toBe(ARCHTIPSBOX_SITE_PROFILE)
    expect(info.plans).toEqual([])
    expect(info.projects).toEqual([])

    const warnings = JSON.stringify(vi.mocked(console.warn).mock.calls)
    expect(warnings).not.toContain("secret-jwt")
    expect(warnings).not.toContain("admin@archtipsbox.com")
    expect(warnings).not.toContain("BAD LOG\n")
  })
})

describe("selectWebsiteSources", () => {
  const projects = [
    {
      project_id: "proj-1",
      slug: "modern-villa",
      title: "Modern Villa",
      category: "Exterior",
      software_used: "D5 Render",
      year: "2026",
      location: "Phnom Penh",
      is_featured: true,
      url: "/projects/modern-villa",
    },
  ]

  it("returns relevant internal site links for English and Khmer topics", () => {
    expect(selectWebsiteSources("Who founded ArchTipsBox?").map((s) => s.url)).toContain("/about")
    expect(selectWebsiteSources("Do you accept Bakong KHQR?").map((s) => s.url)).toContain("/pricing")
    expect(selectWebsiteSources("តើ Archtipsbox ជាអ្វី? ទាក់ទងតាមណា?").map((s) => s.url)).toEqual(
      expect.arrayContaining(["/about", "/#contact"])
    )
    expect(selectWebsiteSources("Tell me about Modern Villa", projects).map((s) => s.url)).toContain(
      "/projects/modern-villa"
    )
    expect(selectWebsiteSources("General site question").map((s) => s.url)).toEqual([
      "/about",
      "/courses",
      "/#contact",
    ])
  })
})
