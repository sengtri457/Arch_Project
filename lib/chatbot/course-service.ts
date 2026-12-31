import { createClient } from "@supabase/supabase-js"
import type { PublicChapter, PublicCourse } from "@/lib/chatbot/types"

const BASE_COLUMNS =
  "course_id, title, slug, description, price, difficulty, duration, category, software_used, instructor, lessons, features"
const QUERY_TIMEOUT_MS = 8000

export class CourseDataError extends Error {
  name = "CourseDataError"
}

/**
 * A visitor's access level, even for a signed-in admin, so unpublished courses and
 * private data cannot leak. lib/supabase/db.ts is not used on purpose: it answers with
 * mock courses when the database is down, and the chatbot must never quote those.
 */
function publicClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) =>
        fetch(input, { ...init, cache: "no-store", signal: AbortSignal.timeout(QUERY_TIMEOUT_MS) }),
    },
  })
}

function toCourse(row: any): PublicCourse {
  const price = row.price === null || row.price === undefined ? NaN : Number(row.price)
  return {
    id: row.course_id,
    title: row.title,
    slug: row.slug ?? null,
    description: row.description || null,
    price: Number.isFinite(price) ? price : null,
    level: row.difficulty || null,
    duration: row.duration || null,
    category: row.category || null,
    software: row.software_used || null,
    instructor: row.instructor || null,
    lessonCount: row.lessons || null,
    features: Array.isArray(row.features) ? row.features.filter((f: unknown) => typeof f === "string") : [],
    prerequisiteId: row.prerequisite_course_id ?? null,
  }
}

/** Reads the published courses. Never cached, so an admin edit shows in the next answer. */
export async function getPublishedCourses(): Promise<PublicCourse[]> {
  const read = (columns: string) =>
    publicClient().from("courses").select(columns).eq("is_published", true).order("title").limit(100)

  let { data, error } = await read(`${BASE_COLUMNS}, prerequisite_course_id`)
  // The prerequisite column arrives with the gamification v1 migration.
  if (error?.code === "42703") ({ data, error } = await read(BASE_COLUMNS))
  if (error) throw new CourseDataError(error.message)
  return (data ?? []).map(toCourse)
}

/** Published chapters and lesson titles, or null when they cannot be read. */
export async function getCourseChapters(course: PublicCourse): Promise<PublicChapter[] | null> {
  const { data, error } = await publicClient().rpc("get_course_modules", { p_slug: course.slug ?? course.id })
  if (error) {
    console.warn("[Chat] Chapters not loaded:", error.message)
    return null
  }
  // The function also returns video ids. Only titles and descriptions go further.
  return (data ?? []).map((m: any) => ({
    title: m.module_title,
    description: m.module_description || null,
    lessons: (m.lessons ?? []).map((l: any) => l.title).filter(Boolean),
  }))
}

const GENERIC_WORDS = new Set([
  "a", "an", "the", "course", "courses", "class", "classes", "masterclass", "training",
  "tutorial", "lesson", "lessons", "program", "adobe", "for", "in", "of", "and", "with", "វគ្គ", "វគ្គសិក្សា",
])

function words(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter((w) => w && !GENERIC_WORDS.has(w))
}

const compact = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, "")

/** Finds the courses a name can mean: none, one, or several when the name is not clear. */
export function matchCourses(name: string, courses: PublicCourse[]): PublicCourse[] {
  const exact = courses.filter((c) => compact(c.title) === compact(name) || c.slug === name.toLowerCase())
  if (exact.length > 0) return exact

  const wanted = words(name)
  if (wanted.length === 0) return []

  const byTitle = courses.filter((c) => {
    const title = new Set(words(c.title))
    return wanted.every((w) => title.has(w))
  })
  if (byTitle.length > 0) return byTitle

  const byAny = courses.filter((c) => {
    const all = new Set(words(`${c.title} ${c.software ?? ""}`))
    return wanted.every((w) => all.has(w))
  })
  if (byAny.length > 0) return byAny

  // "Photo shop" and "In Design" are the same words with a space.
  // "in" is a dropped word, so the name is also tried with only the word "course" removed.
  const joined = [wanted.join(""), compact(name.replace(/\b(courses?|masterclass|class)\b/gi, ""))]
  return courses.filter((c) => [c.title, c.software ?? ""].some((text) => joined.includes(words(text).join(""))))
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
