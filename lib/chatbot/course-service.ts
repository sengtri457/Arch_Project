import { createClient, type SupabaseClient } from "@supabase/supabase-js"
import { ChatbotDatabaseError, sanitizeLogMessage } from "@/lib/chatbot/errors"
import {
  COURSE_DIFFICULTIES,
  type CourseComparisonBatchResult,
  type CourseContentInfo,
  type CourseDifficulty,
  type CourseDifficultyInfo,
  type CourseDurationInfo,
  type CourseInstructorInfo,
  type CourseLookupResult,
  type CoursePrerequisitesInfo,
  type CoursePriceInfo,
  type CourseSourceReference,
  type PublicChapter,
  type PublicCourse,
  type PublicCourseDetail,
  type PublicCourseSummary,
  type PublicLessonSummary,
  type PublicModuleSummary,
  type PublicPrerequisiteCourseRef,
  type PublicShowcaseProjectSummary,
} from "@/lib/chatbot/types"

export const PUBLIC_COURSE_BASE_COLUMNS =
  "course_id, slug, title, description, category, difficulty, duration, price, features, instructor, software_used, lessons, students"
export const PUBLIC_COURSE_COLUMNS_WITH_PREREQUISITE = `${PUBLIC_COURSE_BASE_COLUMNS}, prerequisite_course_id`
export const PUBLIC_COURSE_COLUMNS_FULL = `${PUBLIC_COURSE_COLUMNS_WITH_PREREQUISITE}, showcase_projects`
export const MAX_PUBLISHED_COURSES = 100
export const MAX_SEARCH_RESULTS = 10
export const MAX_SEARCH_TERM_LENGTH = 100
export const MAX_COMPARE_COURSES = 4

const QUERY_TIMEOUT_MS = 8_000
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const SLUG_PATTERN = /^[a-z0-9-]+$/i
const DIFFICULTY_SET = new Set<string>(COURSE_DIFFICULTIES)

type RawCourseRow = Record<string, unknown>

export class CourseDataError extends ChatbotDatabaseError {
  constructor(message: string) {
    super(message)
    this.name = "CourseDataError"
  }
}

/**
 * Creates a stateless anon-level Supabase client (no cookies, no elevated key, no caching).
 * Ensures unpublished courses and private data cannot leak even for a signed-in admin.
 */
export function createPublicSupabaseClient(): SupabaseClient {
  try {
    return createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
      {
        auth: { persistSession: false, autoRefreshToken: false },
        global: {
          fetch: (input, init) =>
            fetch(input, { ...init, cache: "no-store", signal: AbortSignal.timeout(QUERY_TIMEOUT_MS) }),
        },
      }
    )
  } catch (err) {
    throw new CourseDataError(
      err instanceof Error ? err.message : "Failed to initialize public Supabase client"
    )
  }
}

function asTrimmedStringOrNull(value: unknown): string | null {
  if (typeof value !== "string") return null
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

function parseDifficulty(value: unknown): CourseDifficulty | null {
  if (typeof value !== "string") return null
  const normalized = value.trim().toLowerCase()
  return DIFFICULTY_SET.has(normalized) ? (normalized as CourseDifficulty) : null
}

function parseFiniteNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null
  const numeric = typeof value === "number" ? value : Number(value)
  return Number.isFinite(numeric) ? numeric : null
}

function parseNonNegativeInt(value: unknown): number | null {
  const numeric = parseFiniteNumber(value)
  if (numeric === null || numeric < 0) return null
  return Math.trunc(numeric)
}

function parseStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is string => typeof item === "string")
}

function isMissingShowcaseColumnError(error: { code?: string; message?: string }): boolean {
  return error.code === "42703" && Boolean(error.message?.includes("showcase_projects"))
}

function isMissingPrerequisiteColumnError(error: { code?: string; message?: string }): boolean {
  return error.code === "42703" || Boolean(error.message?.includes("prerequisite_course_id"))
}

interface CourseQueryError {
  code?: string
  message?: string
}

interface CourseQueryResult<TData> {
  data: TData
  error: CourseQueryError | null
}

async function readCourseQueryWithFallback<TData>(
  read: (columns: string) => PromiseLike<CourseQueryResult<TData>>
): Promise<CourseQueryResult<TData>> {
  let result = await read(PUBLIC_COURSE_COLUMNS_FULL)
  if (result.error && isMissingShowcaseColumnError(result.error)) {
    result = await read(PUBLIC_COURSE_COLUMNS_WITH_PREREQUISITE)
  }
  if (result.error && isMissingPrerequisiteColumnError(result.error)) {
    result = await read(PUBLIC_COURSE_BASE_COLUMNS)
  }
  return result
}

function parsePublicShowcaseProjects(raw: unknown): PublicShowcaseProjectSummary[] {
  if (!Array.isArray(raw)) return []
  const items: PublicShowcaseProjectSummary[] = []
  for (const entry of raw) {
    if (items.length >= 6) break
    if (!entry || typeof entry !== "object") continue
    const record = entry as Record<string, unknown>
    const title = asTrimmedStringOrNull(record.title)?.slice(0, 120)
    const description = asTrimmedStringOrNull(record.description)?.slice(0, 240)
    if (!title || !description) continue

    const category = asTrimmedStringOrNull(record.category)?.slice(0, 48) ?? "Project"
    const scope = asTrimmedStringOrNull(record.scope)?.slice(0, 120) ?? null
    const skills = parseStringList(record.skills)
      .map((item) => item.trim().slice(0, 56))
      .filter(Boolean)
      .slice(0, 8)
    const software = parseStringList(record.software)
      .map((item) => item.trim().slice(0, 40))
      .filter(Boolean)
      .slice(0, 6)

    items.push({ title, category, scope, description, skills, software })
  }
  return items
}

/**
 * Strictly maps a raw DB row onto the allowlisted public DTO so restricted video,
 * asset, billing, and private/admin columns can never leak downstream.
 */
function toPublicCourseSummary(row: RawCourseRow): PublicCourseSummary {
  const courseId = asTrimmedStringOrNull(row.course_id) ?? ""
  const title = asTrimmedStringOrNull(row.title) ?? ""
  const slug = asTrimmedStringOrNull(row.slug) ?? courseId

  return {
    course_id: courseId,
    slug,
    title,
    description: asTrimmedStringOrNull(row.description),
    category: asTrimmedStringOrNull(row.category),
    difficulty: parseDifficulty(row.difficulty),
    duration: asTrimmedStringOrNull(row.duration),
    price: parseFiniteNumber(row.price),
    features: parseStringList(row.features),
    instructor: asTrimmedStringOrNull(row.instructor),
    software_used: asTrimmedStringOrNull(row.software_used),
    lessons: parseNonNegativeInt(row.lessons),
    students: parseNonNegativeInt(row.students),
    prerequisite_course_id: asTrimmedStringOrNull(row.prerequisite_course_id),
    showcase_projects: parsePublicShowcaseProjects(row.showcase_projects),
  }
}

function toPublicCourse(summary: PublicCourseSummary): PublicCourse {
  return {
    id: summary.course_id,
    title: summary.title,
    slug: summary.slug || null,
    description: summary.description,
    price: summary.price,
    level: summary.difficulty,
    duration: summary.duration,
    category: summary.category,
    software: summary.software_used,
    instructor: summary.instructor,
    lessonCount: summary.lessons,
    features: summary.features,
    prerequisiteId: summary.prerequisite_course_id,
  }
}

function isPublishedRow(row: RawCourseRow): boolean {
  return row.is_published !== false
}

/**
 * Strips control characters and PostgREST filter/SQL delimiters while keeping
 * Unicode letters/marks/numbers (including Khmer), hyphens, dots, plus, and hash.
 */
export function sanitizeSearchTerm(raw: string): string {
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/[,();'"]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_SEARCH_TERM_LENGTH)
}

/** Escapes PostgreSQL LIKE/ILIKE wildcards (`\`, `%`, `_`). */
export function escapeLikePattern(raw: string): string {
  return raw.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_")
}

/** Reads all published courses directly from Supabase. Never cached and never falls back to mocks. */
export async function listPublishedCourses(
  client: SupabaseClient = createPublicSupabaseClient()
): Promise<PublicCourseSummary[]> {
  const read = (columns: string) =>
    client
      .from("courses")
      .select(columns)
      .eq("is_published", true)
      .order("title")
      .limit(MAX_PUBLISHED_COURSES)

  const { data, error } = await readCourseQueryWithFallback(read)
  if (error) {
    throw new CourseDataError(error.message || "Failed to list published courses")
  }
  if (!Array.isArray(data)) return []

  return (data as unknown as RawCourseRow[]).filter(isPublishedRow).map(toPublicCourseSummary)
}

/** Legacy PR #117 wrapper preserving `PublicCourse[]` shape for active callers. */
export async function getPublishedCourses(
  client: SupabaseClient = createPublicSupabaseClient()
): Promise<PublicCourse[]> {
  const summaries = await listPublishedCourses(client)
  return summaries.map(toPublicCourse)
}

/** Looks up a single published course by exact UUID `course_id` or exact `slug`. */
export async function findPublishedCourseByIdOrSlug(
  identifier: string,
  client: SupabaseClient = createPublicSupabaseClient()
): Promise<PublicCourseSummary | null> {
  const trimmed = identifier.trim()
  if (!trimmed) return null

  const isUuid = UUID_PATTERN.test(trimmed)
  const isSlug = !isUuid && SLUG_PATTERN.test(trimmed)
  if (!isUuid && !isSlug) return null

  const column = isUuid ? "course_id" : "slug"
  const value = isUuid ? trimmed : trimmed.toLowerCase()

  const read = (columns: string) =>
    client
      .from("courses")
      .select(columns)
      .eq(column, value)
      .eq("is_published", true)
      .maybeSingle()

  const { data, error } = await readCourseQueryWithFallback(read)
  if (error) {
    throw new CourseDataError(error.message || "Failed to find published course")
  }
  if (!data || typeof data !== "object") return null

  const row = data as unknown as RawCourseRow
  if (!isPublishedRow(row)) return null
  return toPublicCourseSummary(row)
}

/** Searches published course titles using sanitized, wildcard-escaped `ilike`. */
export async function searchPublishedCourses(
  rawQuery: string,
  client: SupabaseClient = createPublicSupabaseClient()
): Promise<PublicCourseSummary[]> {
  const sanitized = sanitizeSearchTerm(rawQuery)
  if (!sanitized) return []

  const pattern = `%${escapeLikePattern(sanitized)}%`
  const read = (columns: string) =>
    client
      .from("courses")
      .select(columns)
      .eq("is_published", true)
      .ilike("title", pattern)
      .order("title")
      .limit(MAX_SEARCH_RESULTS)

  const { data, error } = await readCourseQueryWithFallback(read)
  if (error) {
    throw new CourseDataError(error.message || "Failed to search published courses")
  }
  if (!Array.isArray(data)) return []

  return (data as unknown as RawCourseRow[]).filter(isPublishedRow).map(toPublicCourseSummary)
}

/** Builds the canonical public course landing route (`/courses/[slug]`). */
export function buildCourseUrl(slug: string): string {
  return `/courses/${slug.trim()}`
}

/** Builds a canonical course source reference safe for chat responses and UI links. */
export function toCourseSourceReference(
  course: Pick<PublicCourseSummary, "course_id" | "title" | "slug">
): CourseSourceReference {
  return {
    id: course.course_id,
    title: course.title,
    url: buildCourseUrl(course.slug),
  }
}

function toPublicLessonSummary(
  raw: Record<string, unknown>,
  fallbackIndex: number
): PublicLessonSummary | null {
  const title = asTrimmedStringOrNull(raw.title)
  if (!title) return null

  return {
    lesson_id: asTrimmedStringOrNull(raw.lesson_id) ?? `lesson-${fallbackIndex + 1}`,
    order_index: parseNonNegativeInt(raw.order_index) ?? fallbackIndex + 1,
    title,
    duration_minutes: parseNonNegativeInt(raw.duration_minutes),
    is_preview: Boolean(raw.is_preview),
  }
}

function toPublicModuleSummary(
  raw: Record<string, unknown>,
  courseId: string,
  fallbackIndex: number
): PublicModuleSummary | null {
  if (raw.is_published === false) return null

  const title = asTrimmedStringOrNull(raw.module_title) ?? asTrimmedStringOrNull(raw.title)
  if (!title) return null

  const lessons = Array.isArray(raw.lessons)
    ? raw.lessons
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
        .map((item, idx) => toPublicLessonSummary(item, idx))
        .filter((item): item is PublicLessonSummary => item !== null)
        .sort((a, b) => a.order_index - b.order_index)
    : []

  return {
    module_id: asTrimmedStringOrNull(raw.module_id) ?? `module-${fallbackIndex + 1}`,
    course_id: asTrimmedStringOrNull(raw.course_id) ?? courseId,
    order_index:
      parseNonNegativeInt(raw.module_order_index) ??
      parseNonNegativeInt(raw.order_index) ??
      fallbackIndex + 1,
    title,
    description:
      asTrimmedStringOrNull(raw.module_description) ?? asTrimmedStringOrNull(raw.description),
    lessons,
  }
}

/**
 * Fetches published modules and strictly allowlisted lesson metadata for a published course.
 * Verifies parent publication before invoking any RPC and falls back to `get_course_curriculum`
 * only after confirming `courses.is_published = true` (stripping asset/video/thumbnail fields).
 */
export async function getPublishedCourseModules(
  course: Pick<PublicCourseSummary, "course_id" | "slug">,
  client: SupabaseClient = createPublicSupabaseClient(),
  options?: { courseVerifiedPublished?: boolean }
): Promise<PublicModuleSummary[]> {
  let verifiedCourseId = course.course_id
  let verifiedSlug = course.slug || course.course_id

  if (options?.courseVerifiedPublished !== true) {
    const verified = await findPublishedCourseByIdOrSlug(course.course_id || course.slug, client)
    if (!verified) return []
    verifiedCourseId = verified.course_id
    verifiedSlug = verified.slug || verified.course_id
  }

  const { data: modData, error: modError } = await client.rpc("get_course_modules", {
    p_slug: verifiedSlug,
  })
  if (modError) {
    throw new CourseDataError(modError.message || "Failed to load course modules")
  }

  if (Array.isArray(modData) && modData.length > 0) {
    return (modData as Array<Record<string, unknown>>)
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
      .map((item, idx) => toPublicModuleSummary(item, verifiedCourseId, idx))
      .filter((item): item is PublicModuleSummary => item !== null)
      .sort((a, b) => a.order_index - b.order_index)
  }

  // Fallback for published courses that have lessons without course_modules rows.
  // Safe only because the parent course publication check succeeded above.
  const { data: currData, error: currError } = await client.rpc("get_course_curriculum", {
    p_slug: verifiedSlug,
  })
  if (currError) {
    throw new CourseDataError(currError.message || "Failed to load course curriculum")
  }

  const lessons = Array.isArray(currData)
    ? (currData as Array<Record<string, unknown>>)
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
        .map((item, idx) => toPublicLessonSummary(item, idx))
        .filter((item): item is PublicLessonSummary => item !== null)
        .sort((a, b) => a.order_index - b.order_index)
    : []

  if (lessons.length === 0) return []

  return [
    {
      module_id: `curriculum-${verifiedCourseId}`,
      course_id: verifiedCourseId,
      order_index: 1,
      title: "Course Curriculum",
      description: null,
      lessons,
    },
  ]
}

/** Resolves a linked prerequisite course only if it is currently published. */
export async function resolvePublishedPrerequisite(
  prerequisiteCourseId: string | null,
  client: SupabaseClient = createPublicSupabaseClient(),
  publishedCatalog?: PublicCourseSummary[]
): Promise<PublicPrerequisiteCourseRef | null> {
  if (!prerequisiteCourseId) return null

  const found = publishedCatalog
    ? (publishedCatalog.find((c) => c.course_id === prerequisiteCourseId) ?? null)
    : await findPublishedCourseByIdOrSlug(prerequisiteCourseId, client)

  if (!found) return null
  return {
    course_id: found.course_id,
    slug: found.slug,
    title: found.title,
    url: buildCourseUrl(found.slug),
  }
}

/** Enriches a verified published course summary with prerequisite ref and public syllabus. */
export async function enrichPublishedCourseDetail(
  course: PublicCourseSummary,
  client: SupabaseClient = createPublicSupabaseClient(),
  options?: { includeModules?: boolean; publishedCatalog?: PublicCourseSummary[] }
): Promise<PublicCourseDetail> {
  const [prerequisiteCourse, modules] = await Promise.all([
    resolvePublishedPrerequisite(course.prerequisite_course_id, client, options?.publishedCatalog),
    options?.includeModules === false
      ? Promise.resolve<PublicModuleSummary[]>([])
      : getPublishedCourseModules(course, client, { courseVerifiedPublished: true }),
  ])

  return {
    ...course,
    url: buildCourseUrl(course.slug),
    prerequisite_course: prerequisiteCourse,
    prerequisites: null,
    modules,
  }
}

/** Fetches complete public-safe detail for a published course by UUID or slug. */
export async function getPublishedCourseDetail(
  identifier: string,
  client: SupabaseClient = createPublicSupabaseClient(),
  options?: { includeModules?: boolean; publishedCatalog?: PublicCourseSummary[] }
): Promise<PublicCourseDetail | null> {
  const course = await findPublishedCourseByIdOrSlug(identifier, client)
  if (!course) return null
  return enrichPublishedCourseDetail(course, client, options)
}

export async function getPublishedCoursePrice(
  identifier: string,
  client: SupabaseClient = createPublicSupabaseClient()
): Promise<CoursePriceInfo | null> {
  const course = await findPublishedCourseByIdOrSlug(identifier, client)
  if (!course) return null
  return {
    course_id: course.course_id,
    title: course.title,
    slug: course.slug,
    url: buildCourseUrl(course.slug),
    price: course.price,
    currency: "USD",
  }
}

export async function getPublishedCourseDuration(
  identifier: string,
  client: SupabaseClient = createPublicSupabaseClient()
): Promise<CourseDurationInfo | null> {
  const course = await findPublishedCourseByIdOrSlug(identifier, client)
  if (!course) return null
  return {
    course_id: course.course_id,
    title: course.title,
    slug: course.slug,
    url: buildCourseUrl(course.slug),
    duration: course.duration,
  }
}

export async function getPublishedCourseDifficulty(
  identifier: string,
  client: SupabaseClient = createPublicSupabaseClient()
): Promise<CourseDifficultyInfo | null> {
  const course = await findPublishedCourseByIdOrSlug(identifier, client)
  if (!course) return null
  return {
    course_id: course.course_id,
    title: course.title,
    slug: course.slug,
    url: buildCourseUrl(course.slug),
    difficulty: course.difficulty,
  }
}

export async function getPublishedCourseInstructor(
  identifier: string,
  client: SupabaseClient = createPublicSupabaseClient()
): Promise<CourseInstructorInfo | null> {
  const course = await findPublishedCourseByIdOrSlug(identifier, client)
  if (!course) return null
  return {
    course_id: course.course_id,
    title: course.title,
    slug: course.slug,
    url: buildCourseUrl(course.slug),
    instructor: course.instructor,
  }
}

export async function getPublishedCoursePrerequisites(
  identifier: string,
  client: SupabaseClient = createPublicSupabaseClient(),
  publishedCatalog?: PublicCourseSummary[]
): Promise<CoursePrerequisitesInfo | null> {
  const course = await findPublishedCourseByIdOrSlug(identifier, client)
  if (!course) return null
  const prerequisiteCourse = await resolvePublishedPrerequisite(
    course.prerequisite_course_id,
    client,
    publishedCatalog
  )
  return {
    course_id: course.course_id,
    title: course.title,
    slug: course.slug,
    url: buildCourseUrl(course.slug),
    prerequisite_course: prerequisiteCourse,
    prerequisites: null,
    available: prerequisiteCourse !== null,
  }
}

export async function getPublishedCourseContent(
  identifier: string,
  client: SupabaseClient = createPublicSupabaseClient()
): Promise<CourseContentInfo | null> {
  const course = await findPublishedCourseByIdOrSlug(identifier, client)
  if (!course) return null
  const modules = await getPublishedCourseModules(course, client, { courseVerifiedPublished: true })
  return {
    course_id: course.course_id,
    title: course.title,
    slug: course.slug,
    url: buildCourseUrl(course.slug),
    lessons: course.lessons,
    features: course.features,
    modules,
  }
}

/** Published chapters and lesson titles, or null when they cannot be read. */
export async function getCourseChapters(
  course: PublicCourse,
  client: SupabaseClient = createPublicSupabaseClient()
): Promise<PublicChapter[] | null> {
  try {
    const modules = await getPublishedCourseModules(
      { course_id: course.id, slug: course.slug ?? course.id },
      client,
      { courseVerifiedPublished: true }
    )
    return modules.map((m) => ({
      title: m.title,
      description: m.description,
      lessons: m.lessons.map((l) => l.title),
    }))
  } catch (err) {
    console.warn("[Chat] Chapters not loaded:", sanitizeLogMessage(err instanceof Error ? err.message : "unknown error"))
    return null
  }
}

const GENERIC_WORDS = new Set([
  "a", "an", "the", "course", "courses", "class", "classes", "masterclass", "training",
  "tutorial", "lesson", "lessons", "program", "adobe", "for", "in", "of", "and", "with",
  "វគ្គ", "វគ្គសិក្សា", "រៀន",
])

function words(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter((w) => w && !GENERIC_WORDS.has(w))
}

const compact = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, "")

interface MatchableCourse {
  id: string
  slug: string | null
  title: string
  software: string | null
}

function matchGeneric<T>(name: string, courses: T[], project: (item: T) => MatchableCourse): T[] {
  const cleaned = sanitizeSearchTerm(name)
  if (!cleaned) return []

  const lower = cleaned.toLowerCase()
  const compactQuery = compact(cleaned)

  const exact = courses.filter((item) => {
    const c = project(item)
    return (
      c.id.toLowerCase() === lower ||
      (c.slug !== null && c.slug.toLowerCase() === lower) ||
      compact(c.title) === compactQuery
    )
  })
  if (exact.length > 0) return exact

  const wanted = words(cleaned)
  if (wanted.length === 0) return []

  const byTitle = courses.filter((item) => {
    const titleWords = new Set(words(project(item).title))
    return wanted.every((w) => titleWords.has(w))
  })
  if (byTitle.length > 0) return byTitle

  const byAny = courses.filter((item) => {
    const c = project(item)
    const allWords = new Set(words(`${c.title} ${c.software ?? ""}`))
    return wanted.every((w) => allWords.has(w))
  })
  if (byAny.length > 0) return byAny

  // "Photo shop" and "In Design" are the same words with a space.
  // "in" is a dropped word, so the name is also tried with only generic course words removed.
  const joined = [wanted.join(""), compact(cleaned.replace(/\b(courses?|masterclass|class)\b/gi, ""))]
  return courses.filter((item) => {
    const c = project(item)
    return [c.title, c.software ?? ""].some((text) => joined.includes(words(text).join("")))
  })
}

/** Deterministic matching over allowlisted `PublicCourseSummary` records. */
export function matchPublishedCourses(
  name: string,
  courses: PublicCourseSummary[]
): PublicCourseSummary[] {
  return matchGeneric(name, courses, (c) => ({
    id: c.course_id,
    slug: c.slug,
    title: c.title,
    software: c.software_used,
  }))
}

/** Classifies a lookup into `matched`, `ambiguous`, or `not_found`. */
export function resolvePublishedCourse(
  rawQuery: string,
  courses: PublicCourseSummary[]
): CourseLookupResult<PublicCourseSummary> {
  const query = sanitizeSearchTerm(rawQuery)
  if (!query) return { status: "not_found", query: "" }

  const matches = matchPublishedCourses(query, courses)
  if (matches.length === 1) {
    return { status: "matched", query, course: matches[0] }
  }
  if (matches.length > 1) {
    return { status: "ambiguous", query, candidates: matches }
  }
  return { status: "not_found", query }
}

/** Fetches the live published catalog and resolves a single query deterministically. */
export async function lookupPublishedCourse(
  rawQuery: string,
  client: SupabaseClient = createPublicSupabaseClient()
): Promise<CourseLookupResult<PublicCourseSummary>> {
  const query = sanitizeSearchTerm(rawQuery)
  if (!query) return { status: "not_found", query: "" }

  const courses = await listPublishedCourses(client)
  return resolvePublishedCourse(query, courses)
}

/**
 * Resolves multiple requested courses independently against the live published catalog
 * for `COURSE_COMPARE`. Tracks matched, ambiguous, and missing names explicitly and
 * caps the number of compared courses to bound DB/token usage.
 */
export async function retrieveCoursesForComparison(
  courseNames: string[],
  client: SupabaseClient = createPublicSupabaseClient(),
  options?: { maxCourses?: number; includeModules?: boolean }
): Promise<CourseComparisonBatchResult<PublicCourseDetail>> {
  const requestedMax = options?.maxCourses ?? MAX_COMPARE_COURSES
  const maxCourses = Math.min(5, Math.max(2, Math.trunc(requestedMax)))

  const seenQueries = new Set<string>()
  const uniqueNames: string[] = []
  for (const rawName of courseNames) {
    const cleaned = sanitizeSearchTerm(rawName)
    if (!cleaned) continue
    const key = cleaned.toLowerCase()
    if (seenQueries.has(key)) continue
    seenQueries.add(key)
    uniqueNames.push(cleaned)
  }

  if (uniqueNames.length === 0) {
    return { matched: [], ambiguous: [], notFound: [], capped: false, maxCourses }
  }

  const catalog = await listPublishedCourses(client)
  const matchedSummaries: PublicCourseSummary[] = []
  const matchedIds = new Set<string>()
  const ambiguous: Array<{ query: string; candidates: PublicCourseSummary[] }> = []
  const notFound: string[] = []
  let capped = false

  for (const name of uniqueNames) {
    const resolution = resolvePublishedCourse(name, catalog)
    if (resolution.status === "matched") {
      if (matchedIds.has(resolution.course.course_id)) continue
      if (matchedSummaries.length >= maxCourses) {
        capped = true
        continue
      }
      matchedIds.add(resolution.course.course_id)
      matchedSummaries.push(resolution.course)
    } else if (resolution.status === "ambiguous") {
      ambiguous.push({ query: resolution.query, candidates: resolution.candidates })
    } else {
      notFound.push(resolution.query)
    }
  }

  const matched = await Promise.all(
    matchedSummaries.map((course) =>
      enrichPublishedCourseDetail(course, client, {
        includeModules: options?.includeModules ?? true,
        publishedCatalog: catalog,
      })
    )
  )

  return { matched, ambiguous, notFound, capped, maxCourses }
}

/** Finds the courses a name can mean: none, one, or several when the name is not clear. */
export function matchCourses(name: string, courses: PublicCourse[]): PublicCourse[] {
  return matchGeneric(name, courses, (c) => ({
    id: c.id,
    slug: c.slug,
    title: c.title,
    software: c.software,
  }))
}

export interface CourseSelection {
  found: PublicCourse[]
  ambiguous: { name: string; options: PublicCourse[] }[]
  notFound: string[]
}

export function selectCourses(names: string[], courses: PublicCourse[]): CourseSelection {
  const found = new Map<string, PublicCourse>()
  const result: CourseSelection = { found: [], ambiguous: [], notFound: [] }
  for (const name of names) {
    const matches = matchCourses(name, courses)
    if (matches.length === 1) found.set(matches[0].id, matches[0])
    else if (matches.length > 1) result.ambiguous.push({ name, options: matches })
    else result.notFound.push(name)
  }
  result.found = [...found.values()]
  return result
}
