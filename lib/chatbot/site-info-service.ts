import type { SupabaseClient } from "@supabase/supabase-js"
import { createPublicSupabaseClient } from "@/lib/chatbot/course-service"
import { sanitizeLogMessage } from "@/lib/chatbot/errors"
import type {
  ArchTipsBoxSiteProfile,
  CourseSourceReference,
  PublicProjectSummary,
  PublicSubscriptionPlanSummary,
  WebsiteInfoSnapshot,
} from "@/lib/chatbot/types"

export const PUBLIC_PLAN_COLUMNS = "plan_id, plan_code, name, price_usd, billing_interval"
export const PUBLIC_PROJECT_COLUMNS =
  "project_id, slug, title, category, software_used, year, location, is_featured"
export const MAX_WEBSITE_SOURCES = 6
export const MAX_PUBLIC_PLANS = 10
export const MAX_PUBLIC_PROJECTS = 12

/**
 * Verified static ArchTipsBox website facts grounded directly in repository pages:
 * lib/seo.ts, app/about/page.tsx, components/footer.tsx, components/contact-section.tsx,
 * app/checkout/page.tsx, app/terms/page.tsx, and app/privacy/page.tsx.
 * Subscription prices and portfolio projects are fetched live from Supabase instead.
 */
export const ARCHTIPSBOX_SITE_PROFILE: Readonly<ArchTipsBoxSiteProfile> = Object.freeze({
  name: "Archtipsbox",
  legalName: "Archtipsbox Studio & Academy",
  founder: "Bun Sambath (Architect & Educator)",
  established: "2014",
  location: "Phnom Penh, Cambodia",
  summary:
    "Architectural visualization studio and training academy bridging architectural vision and digital reality through 3D CGI visualization and real-time rendering education.",
  services: Object.freeze([
    "D5 Render Training",
    "Software Instruction (Revit, Lumion, Enscape, SketchUp, AutoCAD workflows)",
    "Architectural Design & 3D CGI Visualization",
    "Professional Mentorship",
  ]),
  stats: Object.freeze({
    experience: "10+ years",
    projectsDelivered: "100+",
    studentsTrained: "1500+",
    softwareMastered: "7+",
  }),
  contact: Object.freeze({
    email: "archtipsbox@gmail.com",
    telegram: "@architectstipbox",
    phone: "+855 88 765 1615",
    location: "Phnom Penh, Cambodia",
    businessHours: "Monday-Friday 9:00 AM - 6:00 PM; Saturday 10:00 AM - 4:00 PM; Sunday Closed",
  }),
  socialChannels: Object.freeze([
    "Facebook (Archtipsbox)",
    "YouTube (@ArchTipsbox-x7h)",
    "TikTok (@archtipsbox)",
    "Instagram (@archtipsbox)",
    "Behance (archtipsbox)",
    "Pinterest (archtipsbox)",
    "Telegram (@architectstipbox)",
  ]),
  payments: Object.freeze({
    currency: "USD" as const,
    options: Object.freeze([
      "Individual course one-time purchase",
      "Subscription plans on /pricing",
    ]),
    methods: Object.freeze([
      "Bakong KHQR",
      "International checkout (Gumroad)",
      "Direct Telegram support (@architectstipbox)",
    ]),
  }),
  certificates:
    "Certificates of completion are issued after 100% lesson watch completion and instructor grading of all course lab exercises. They acknowledge personal course completion and are non-accredited.",
  refundPolicy:
    "Refund policies and requests are handled directly by the Archtipsbox team. Please contact archtipsbox@gmail.com or Telegram @architectstipbox and review /terms.",
  privacySummary:
    "Course chat messages are not stored, and personal names, emails, payment details, and enrollment records are never sent to the AI provider. Account and learning data are never sold to third parties.",
  platformFeatures: Object.freeze([
    "Online ArchViz Courses (/courses)",
    "Studio Portfolio Showcase (/projects)",
    "Student Work Gallery (/student-work)",
    "Subscription Pricing (/pricing)",
    "Interactive Play Hub: Hotkey Arcade, Weekly Render Jams, Quests & Skill Tree (/play). Students unlock it after finishing the lessons in one course chapter. Anyone with an account can see the jams and vote; the Skill Tree is open to everyone",
    "Media Library (/media)",
  ]),
})

type RawDbRow = Record<string, unknown>

function asTrimmedStringOrNull(value: unknown): string | null {
  if (typeof value !== "string") return null
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

function asFiniteNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null
  const num = typeof value === "number" ? value : Number(value)
  return Number.isFinite(num) ? num : null
}

function toPublicPlanSummary(row: RawDbRow): PublicSubscriptionPlanSummary | null {
  if (row.is_active === false) return null
  const planId = asFiniteNumber(row.plan_id)
  const name = asTrimmedStringOrNull(row.name)
  const planCode = asTrimmedStringOrNull(row.plan_code)
  const priceUsd = asFiniteNumber(row.price_usd)
  if (planId === null || !name || !planCode || priceUsd === null) return null

  return {
    plan_id: Math.trunc(planId),
    plan_code: planCode,
    name,
    price_usd: priceUsd,
    billing_interval: asTrimmedStringOrNull(row.billing_interval) ?? "monthly",
  }
}

function toPublicProjectSummary(row: RawDbRow): PublicProjectSummary | null {
  if (row.is_published === false) return null
  const projectId = asTrimmedStringOrNull(row.project_id)
  const slug = asTrimmedStringOrNull(row.slug)
  const title = asTrimmedStringOrNull(row.title)
  if (!projectId || !slug || !title) return null

  return {
    project_id: projectId,
    slug,
    title,
    category: asTrimmedStringOrNull(row.category),
    software_used: asTrimmedStringOrNull(row.software_used),
    year: row.year === null || row.year === undefined ? null : String(row.year).trim() || null,
    location: asTrimmedStringOrNull(row.location),
    is_featured: Boolean(row.is_featured),
    url: `/projects/${slug}`,
  }
}

/** Reads active subscription plans live from Supabase (stateless anon client, no cache). */
export async function listActiveSubscriptionPlans(
  client: SupabaseClient = createPublicSupabaseClient()
): Promise<PublicSubscriptionPlanSummary[]> {
  const { data, error } = await client
    .from("subscription_plans")
    .select(PUBLIC_PLAN_COLUMNS)
    .eq("is_active", true)
    .order("plan_id")
    .limit(MAX_PUBLIC_PLANS)

  if (error) {
    throw new Error(error.message || "Failed to list active subscription plans")
  }
  if (!Array.isArray(data)) return []

  return (data as unknown as RawDbRow[])
    .map(toPublicPlanSummary)
    .filter((plan): plan is PublicSubscriptionPlanSummary => plan !== null)
}

/** Reads published portfolio projects with strict allowlisting (strips assets/plan gates/client/creator). */
export async function listPublishedProjects(
  client: SupabaseClient = createPublicSupabaseClient()
): Promise<PublicProjectSummary[]> {
  const { data, error } = await client
    .from("projects")
    .select(PUBLIC_PROJECT_COLUMNS)
    .eq("is_published", true)
    .order("is_featured", { ascending: false })
    .limit(MAX_PUBLIC_PROJECTS)

  if (error) {
    throw new Error(error.message || "Failed to list published projects")
  }
  if (!Array.isArray(data)) return []

  return (data as unknown as RawDbRow[])
    .map(toPublicProjectSummary)
    .filter((project): project is PublicProjectSummary => project !== null)
}

/** Combines verified static site facts with live public plans and portfolio projects. */
export async function getPublicWebsiteInfo(
  client: SupabaseClient = createPublicSupabaseClient()
): Promise<WebsiteInfoSnapshot> {
  const [plans, projects] = await Promise.all([
    listActiveSubscriptionPlans(client).catch((err: unknown) => {
      console.warn(
        "[Chat] Website plans not loaded:",
        sanitizeLogMessage(err instanceof Error ? err.message : "unknown error")
      )
      return [] as PublicSubscriptionPlanSummary[]
    }),
    listPublishedProjects(client).catch((err: unknown) => {
      console.warn(
        "[Chat] Website projects not loaded:",
        sanitizeLogMessage(err instanceof Error ? err.message : "unknown error")
      )
      return [] as PublicProjectSummary[]
    }),
  ])

  return {
    site: ARCHTIPSBOX_SITE_PROFILE,
    plans,
    projects,
  }
}

interface SiteSourceRule {
  pattern: RegExp
  source: CourseSourceReference
}

const SITE_SOURCE_RULES: readonly SiteSourceRule[] = [
  {
    pattern: /\b(about|founder|who\s+is|bun\s*sambath|studio|archtipsbox|history|service)s?\b|អំពី|ជាអ្វី|ស្ថាបនិក|សេវាកម្ម/i,
    source: { id: "site-about", title: "About ArchTipsBox", url: "/about" },
  },
  {
    pattern: /\b(pric(?:e|ing|es)|plans?|subscriptions?|tiers?|mentorship|pro|pay|payments?|bakong|khqr|gumroad|checkout|buy)\b|តម្លៃ|គម្រោង|បង់ប្រាក់|ទិញ/i,
    source: { id: "site-pricing", title: "Pricing Plans", url: "/pricing" },
  },
  {
    pattern: /\b(projects?|portfolio|showcase|work|gallery|renders?)\b|គម្រោង|ស្នាដៃ/i,
    source: { id: "site-projects", title: "Portfolio Projects", url: "/projects" },
  },
  {
    pattern: /\bstudent[\s-]*work\b|ស្នាដៃសិស្ស/i,
    source: { id: "site-student-work", title: "Student Work", url: "/student-work" },
  },
  {
    pattern: /\b(contact|email|phone|telegram|hours|location|address|support|reach|socials?|facebook|youtube|tiktok)\b|ទាក់ទង|អ៊ីមែល|លេខទូរស័ព្ទ|ទីតាំង|ម៉ោង/i,
    source: { id: "site-contact", title: "Contact ArchTipsBox", url: "/#contact" },
  },
  {
    pattern: /\b(play|arcade|jams?|quests?|skill[\s-]*tree|badges?|xp)\b|ហ្គេម|ប្រកួត/i,
    source: { id: "site-play", title: "Play Hub", url: "/play" },
  },
  {
    pattern: /\b(media|videos?|youtube|tutorials?)\b|វីដេអូ/i,
    source: { id: "site-media", title: "Media Library", url: "/media" },
  },
  {
    pattern: /\b(terms?|refunds?|certificates?|licenses?)\b|វិញ្ញាបនបត្រ|លក្ខខណ្ឌ|សងប្រាក់/i,
    source: { id: "site-terms", title: "Terms & Certificates", url: "/terms" },
  },
  {
    pattern: /\b(privacy|data|cookies?)\b|ឯកជនភាព|ទិន្នន័យ/i,
    source: { id: "site-privacy", title: "Privacy Policy", url: "/privacy" },
  },
]

const DEFAULT_WEBSITE_SOURCES: readonly CourseSourceReference[] = [
  { id: "site-about", title: "About ArchTipsBox", url: "/about" },
  { id: "site-courses", title: "Courses", url: "/courses" },
  { id: "site-contact", title: "Contact ArchTipsBox", url: "/#contact" },
]

/** Selects relevant verified internal site links based on English and Khmer topic cues. */
export function selectWebsiteSources(
  message: string,
  projects: ReadonlyArray<PublicProjectSummary> = []
): CourseSourceReference[] {
  const seenUrls = new Set<string>()
  const sources: CourseSourceReference[] = []
  const add = (source: CourseSourceReference) => {
    if (seenUrls.has(source.url) || sources.length >= MAX_WEBSITE_SOURCES) return
    seenUrls.add(source.url)
    sources.push(source)
  }

  for (const rule of SITE_SOURCE_RULES) {
    if (rule.pattern.test(message)) add(rule.source)
  }

  const lower = message.toLowerCase()
  for (const project of projects) {
    if (
      lower.includes(project.title.toLowerCase()) ||
      lower.includes(project.slug.toLowerCase())
    ) {
      add({ id: project.project_id, title: project.title, url: project.url })
    }
  }

  if (sources.length === 0) {
    for (const fallback of DEFAULT_WEBSITE_SOURCES) add(fallback)
  }

  return sources.slice(0, MAX_WEBSITE_SOURCES)
}
