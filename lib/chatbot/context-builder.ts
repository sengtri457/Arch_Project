import { toCourseSourceReference, type CourseSelection } from "@/lib/chatbot/course-service"
import type {
  ChatIntent,
  CourseSourceReference,
  PublicChapter,
  PublicCourse,
  PublicCourseDetail,
  PublicCourseSummary,
  PublicModuleSummary,
  TrustedCourseContextResult,
  WebsiteInfoSnapshot,
} from "@/lib/chatbot/types"

export const MAX_CONTEXT_CHARS = 12_000
export const MAX_DESCRIPTION_CHARS = 500
export const MAX_LIST_DESCRIPTION_CHARS = 180
export const MAX_MODULES_IN_CONTEXT = 12
export const MAX_LESSONS_PER_MODULE_IN_CONTEXT = 20
export const MAX_CONTEXT_SOURCES = 8
export const UNTRUSTED_DATA_START = "<UNTRUSTED_COURSE_DATA>"
export const UNTRUSTED_DATA_END = "</UNTRUSTED_COURSE_DATA>"

const DELIMITER_PATTERN = /<\/?UNTRUSTED_COURSE_DATA>/gi
const COMPARISON_AXES = [
  "price",
  "duration",
  "difficulty",
  "software",
  "lessonCount",
  "moduleCount",
  "instructor",
  "prerequisite",
] as const

/** Formats numeric USD course prices verbatim without rounding away cents. */
export function formatPrice(price: number | null): string | null {
  if (price === null || !Number.isFinite(price)) return null
  if (price === 0) return "Free ($0.00 USD)"
  return `$${price.toFixed(2)} USD`
}

/**
 * Strips control characters and untrusted-data delimiter tokens so course text
 * cannot break out of prompt boundaries or mimic system instructions.
 */
export function sanitizeUntrustedText(
  text: string | null | undefined,
  maxLength = MAX_DESCRIPTION_CHARS
): string | null {
  if (typeof text !== "string") return null
  const cleaned = text
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ")
    .replace(DELIMITER_PATTERN, "")
    .replace(/\s+/g, " ")
    .trim()
  if (!cleaned) return null
  if (cleaned.length <= maxLength) return cleaned
  return `${cleaned.slice(0, Math.max(1, maxLength - 1)).trimEnd()}…`
}

function sanitizeStringList(items: string[], maxItems: number, maxItemLen: number): string[] {
  return items
    .map((item) => sanitizeUntrustedText(item, maxItemLen))
    .filter((item): item is string => item !== null)
    .slice(0, maxItems)
}

function describePrerequisite(course: PublicCourse, all: PublicCourse[]): string {
  if (!course.prerequisiteId) return "No required course is recorded"
  const required = all.find((c) => c.id === course.prerequisiteId)
  // Do not name a course that is not published.
  return required
    ? `Finish "${sanitizeUntrustedText(required.title, 120) ?? required.title}" first`
    : "Another course is required, but it is not published now"
}

function describeDetailPrerequisite(course: PublicCourseDetail): string {
  if (course.prerequisite_course) {
    const title =
      sanitizeUntrustedText(course.prerequisite_course.title, 120) ??
      course.prerequisite_course.title
    return `Finish "${title}" first`
  }
  if (course.prerequisite_course_id) {
    return "Another course is required, but it is not published now"
  }
  return "No required course is recorded"
}

function projectModules(
  modules: PublicModuleSummary[],
  maxModules: number,
  maxLessons: number,
  compact: boolean
) {
  return modules.slice(0, maxModules).map((m) => ({
    order: m.order_index,
    title: sanitizeUntrustedText(m.title, 120) ?? "",
    description: compact ? null : sanitizeUntrustedText(m.description, 200),
    lessonCount: m.lessons.length,
    lessons: m.lessons.slice(0, maxLessons).map((l) => ({
      order: l.order_index,
      title: sanitizeUntrustedText(l.title, 120) ?? "",
      durationMinutes: l.duration_minutes,
      isPreview: l.is_preview,
    })),
  }))
}

function projectCourseForIntent(
  course: PublicCourseDetail,
  intent: ChatIntent,
  compact: boolean,
  omitModules = false
): Record<string, unknown> {
  const title = sanitizeUntrustedText(course.title, 160) ?? ""
  const slug = sanitizeUntrustedText(course.slug, 120) ?? ""
  const price = formatPrice(course.price)
  const duration = sanitizeUntrustedText(course.duration, 100)
  const difficulty = course.difficulty
  const category = sanitizeUntrustedText(course.category, 80)
  const software = sanitizeUntrustedText(course.software_used, 120)
  const instructor = sanitizeUntrustedText(course.instructor, 120)
  const lessonCount = course.lessons
  const moduleCount = course.modules.length
  const prerequisite = describeDetailPrerequisite(course)
  const learningOutcomes = sanitizeStringList(
    course.features,
    compact ? 5 : 10,
    compact ? 100 : 160
  )
  const modules = omitModules
    ? undefined
    : projectModules(
        course.modules,
        compact ? 5 : MAX_MODULES_IN_CONTEXT,
        compact ? 5 : MAX_LESSONS_PER_MODULE_IN_CONTEXT,
        compact
      )

  switch (intent) {
    case "COURSE_PRICE":
      return { title, slug, price, duration, difficulty }
    case "COURSE_DURATION":
      return { title, slug, duration, lessonCount, moduleCount }
    case "COURSE_LEVEL":
      return { title, slug, difficulty, category, software, prerequisite }
    case "COURSE_PREREQUISITES":
      return { title, slug, difficulty, prerequisite, freeTextPrerequisites: null }
    case "INSTRUCTOR_INFO":
      return { title, slug, instructor, category, software }
    case "COURSE_CONTENT":
      return {
        title,
        slug,
        lessonCount,
        moduleCount,
        learningOutcomes,
        ...(modules !== undefined ? { modules } : {}),
      }
    case "COURSE_COMPARE":
      return {
        title,
        slug,
        price,
        duration,
        difficulty,
        category,
        software,
        instructor,
        lessonCount,
        moduleCount,
        prerequisite,
        learningOutcomes,
        moduleTitles: course.modules
          .slice(0, compact ? 6 : MAX_MODULES_IN_CONTEXT)
          .map((m) => sanitizeUntrustedText(m.title, 100))
          .filter((t): t is string => t !== null),
      }
    case "COURSE_LIST":
      return { title, slug, price, duration, difficulty, category, software }
    case "COURSE_DETAILS":
    case "GENERAL_COURSE_QUESTION":
    case "UNKNOWN":
    default:
      return {
        title,
        slug,
        description: sanitizeUntrustedText(
          course.description,
          compact ? 120 : MAX_DESCRIPTION_CHARS
        ),
        price,
        duration,
        difficulty,
        category,
        software,
        instructor,
        lessonCount,
        moduleCount,
        prerequisite,
        learningOutcomes,
        ...(modules !== undefined ? { modules } : {}),
      }
  }
}

function wrapUntrustedPayload(payload: Record<string, unknown>): string {
  return `${UNTRUSTED_DATA_START}\n${JSON.stringify(payload)}\n${UNTRUSTED_DATA_END}`
}

function deriveSources(
  courses: PublicCourseDetail[],
  ambiguous: Array<{ query: string; candidates: PublicCourseSummary[] }>
): CourseSourceReference[] {
  const pool: Array<Pick<PublicCourseSummary, "course_id" | "title" | "slug">> =
    courses.length > 0 ? courses : ambiguous.flatMap((entry) => entry.candidates)

  const seen = new Set<string>()
  const sources: CourseSourceReference[] = []
  for (const item of pool) {
    if (!item.course_id || !item.slug || seen.has(item.course_id)) continue
    seen.add(item.course_id)
    sources.push(toCourseSourceReference(item))
    if (sources.length >= MAX_CONTEXT_SOURCES) break
  }
  return sources
}

export interface TrustedContextInput {
  intent: ChatIntent
  courses: PublicCourseDetail[]
  catalog?: PublicCourseSummary[]
  ambiguous?: Array<{ query: string; candidates: PublicCourseSummary[] }>
  notFound?: string[]
  capped?: boolean
  maxContextChars?: number
}

/**
 * Formats allowlisted Supabase course details into a compact, delimited untrusted-data
 * context block alongside deterministically derived `/courses/[slug]` sources.
 */
export function buildTrustedContext({
  intent,
  courses,
  catalog = [],
  ambiguous = [],
  notFound = [],
  capped = false,
  maxContextChars = MAX_CONTEXT_CHARS,
}: TrustedContextInput): TrustedCourseContextResult {
  const sanitizedNotFound = sanitizeStringList(notFound, 10, 100)
  const sanitizedAmbiguous = ambiguous.slice(0, 5).map((entry) => ({
    query: sanitizeUntrustedText(entry.query, 100) ?? "",
    options: entry.candidates
      .slice(0, 8)
      .map((c) => sanitizeUntrustedText(c.title, 120))
      .filter((t): t is string => t !== null),
  }))
  const allCourseTitles = catalog
    .slice(0, 50)
    .map((c) => sanitizeUntrustedText(c.title, 120))
    .filter((t): t is string => t !== null)

  const buildPayload = (compact: boolean, omitModules: boolean): Record<string, unknown> => ({
    intent,
    courses: courses.map((course) => projectCourseForIntent(course, intent, compact, omitModules)),
    ...(intent === "COURSE_COMPARE"
      ? { comparisonAxes: [...COMPARISON_AXES], comparisonCapped: Boolean(capped) }
      : {}),
    notFound: sanitizedNotFound,
    ambiguous: sanitizedAmbiguous,
    allCourseTitles,
  })

  let contextText = wrapUntrustedPayload(buildPayload(false, false))
  let truncated = false

  if (contextText.length > maxContextChars) {
    truncated = true
    contextText = wrapUntrustedPayload(buildPayload(true, false))
  }
  if (contextText.length > maxContextChars) {
    contextText = wrapUntrustedPayload(buildPayload(true, true))
  }

  return {
    intent,
    contextText,
    sources: deriveSources(courses, ambiguous),
    truncated,
  }
}

export interface TrustedWebsiteContextInput {
  snapshot: WebsiteInfoSnapshot
  sources: CourseSourceReference[]
  maxContextChars?: number
}

/**
 * Formats verified ArchTipsBox website facts, live subscription plans, and published
 * portfolio projects into a delimited untrusted-data context block.
 */
export function buildTrustedWebsiteContext({
  snapshot,
  sources,
  maxContextChars = MAX_CONTEXT_CHARS,
}: TrustedWebsiteContextInput): TrustedCourseContextResult {
  const { site, plans, projects } = snapshot
  const safeProjects = projects.slice(0, 12).map((project) => ({
    title: sanitizeUntrustedText(project.title, 120) ?? "",
    slug: sanitizeUntrustedText(project.slug, 100) ?? "",
    category: sanitizeUntrustedText(project.category, 60),
    software: sanitizeUntrustedText(project.software_used, 100),
    year: sanitizeUntrustedText(project.year, 20),
    location: sanitizeUntrustedText(project.location, 80),
    isFeatured: project.is_featured,
  }))
  const safePlans = plans.slice(0, 10).map((plan) => ({
    code: sanitizeUntrustedText(plan.plan_code, 40) ?? "",
    name: sanitizeUntrustedText(plan.name, 80) ?? "",
    price: formatPrice(plan.price_usd),
    billingInterval: sanitizeUntrustedText(plan.billing_interval, 40) ?? "monthly",
  }))

  const makePayload = (projectSlice: number) => ({
    intent: "WEBSITE_INFO",
    website: {
      name: site.name,
      legalName: site.legalName,
      founder: site.founder,
      established: site.established,
      location: site.location,
      summary: sanitizeUntrustedText(site.summary, 300),
      services: sanitizeStringList([...site.services], 8, 120),
      stats: site.stats,
      contact: site.contact,
      socialChannels: sanitizeStringList([...site.socialChannels], 10, 80),
      payments: {
        currency: site.payments.currency,
        options: sanitizeStringList([...site.payments.options], 6, 100),
        methods: sanitizeStringList([...site.payments.methods], 6, 100),
      },
      certificates: sanitizeUntrustedText(site.certificates, 240),
      refundPolicy: sanitizeUntrustedText(site.refundPolicy, 220),
      privacySummary: sanitizeUntrustedText(site.privacySummary, 240),
      platformFeatures: sanitizeStringList([...site.platformFeatures], 8, 120),
    },
    subscriptionPlans: safePlans,
    featuredProjects: safeProjects.slice(0, projectSlice),
  })

  let contextText = wrapUntrustedPayload(makePayload(safeProjects.length))
  let truncated = false
  if (contextText.length > maxContextChars) {
    truncated = true
    contextText = wrapUntrustedPayload(makePayload(Math.min(4, safeProjects.length)))
  }
  if (contextText.length > maxContextChars) {
    contextText = wrapUntrustedPayload(makePayload(0))
  }

  return {
    intent: "WEBSITE_INFO",
    contextText,
    sources: sources.slice(0, MAX_CONTEXT_SOURCES),
    truncated,
  }
}

interface ContextInput {
  courses: PublicCourse[]
  catalog: PublicCourse[]
  selection: CourseSelection
  chapters: Map<string, PublicChapter[] | null>
}

/** Backwards-compatible PR #117 helper turning DB rows into the only facts the model may use. */
export function buildCourseContext({ courses, catalog, selection, chapters }: ContextInput): string {
  const detailed = courses.length <= 10
  return JSON.stringify({
    courses: courses.map((c) => ({
      title: sanitizeUntrustedText(c.title, 160) ?? "",
      description: sanitizeUntrustedText(
        c.description,
        detailed ? MAX_DESCRIPTION_CHARS : MAX_LIST_DESCRIPTION_CHARS
      ),
      price: formatPrice(c.price),
      level: c.level,
      duration: sanitizeUntrustedText(c.duration, 100),
      lessonCount: c.lessonCount,
      category: sanitizeUntrustedText(c.category, 80),
      software: sanitizeUntrustedText(c.software, 120),
      instructor: sanitizeUntrustedText(c.instructor, 120),
      prerequisite: describePrerequisite(c, catalog),
      ...(detailed && { learningOutcomes: sanitizeStringList(c.features, 10, 160) }),
      ...(chapters.has(c.id) && {
        chapters: chapters.get(c.id)?.slice(0, MAX_MODULES_IN_CONTEXT).map((ch) => ({
          title: sanitizeUntrustedText(ch.title, 120) ?? "",
          description: sanitizeUntrustedText(ch.description, 200),
          lessons: sanitizeStringList(ch.lessons, MAX_LESSONS_PER_MODULE_IN_CONTEXT, 120),
        })) ?? null,
      }),
    })),
    notFound: sanitizeStringList(selection.notFound, 10, 100),
    ambiguous: selection.ambiguous.slice(0, 5).map((a) => ({
      name: sanitizeUntrustedText(a.name, 100) ?? "",
      options: a.options
        .slice(0, 8)
        .map((o) => sanitizeUntrustedText(o.title, 120))
        .filter((t): t is string => t !== null),
    })),
    allCourseTitles: catalog
      .slice(0, 50)
      .map((c) => sanitizeUntrustedText(c.title, 120))
      .filter((t): t is string => t !== null),
  })
}
