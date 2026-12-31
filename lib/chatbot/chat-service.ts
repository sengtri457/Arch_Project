import { buildCourseContext } from "@/lib/chatbot/context-builder"
import { getCourseChapters, getPublishedCourses, selectCourses } from "@/lib/chatbot/course-service"
import { analyzeQuestion } from "@/lib/chatbot/intent-service"
import { fixedReplies, generateAnswer, toSources } from "@/lib/chatbot/response-service"
import type { ChatAnswer, ChatIntent } from "@/lib/chatbot/types"
import type { ChatRequest } from "@/lib/validations/chat-schema"

const CATALOG_INTENTS = new Set<ChatIntent>(["COURSE_LIST", "GENERAL_COURSE_QUESTION", "COURSE_COMPARE"])
const CHAPTER_INTENTS = new Set<ChatIntent>([
  "COURSE_DETAILS",
  "COURSE_CONTENT",
  "COURSE_COMPARE",
  "GENERAL_COURSE_QUESTION",
])
const MAX_COURSES_WITH_CHAPTERS = 3
const MAX_SOURCES = 8

/** Question -> intent -> approved query -> verified context -> checked answer. */
export async function answerQuestion(request: ChatRequest): Promise<ChatAnswer> {
  const { message } = request
  const catalog = await getPublishedCourses()
  const pageCourse = catalog.find((c) => c.slug === request.pageCourse)
  const { intent, courseNames, requiresMultipleCourses } = await analyzeQuestion(request, catalog, pageCourse)
  const reply = (answer: string, sources = catalog.slice(0, 0)): ChatAnswer => ({
    answer,
    intent,
    sources: toSources(sources.slice(0, MAX_SOURCES)),
  })

  if (intent === "UNKNOWN") return reply(fixedReplies.outOfScope(message))
  if (catalog.length === 0) return reply(fixedReplies.noCourses(message))

  const selection = selectCourses(courseNames, catalog)
  const { found, ambiguous, notFound } = selection
  if (found.length === 0 && ambiguous.length > 0) {
    const options = [...new Set(ambiguous.flatMap((a) => a.options))]
    return reply(fixedReplies.whichCourse(message, options), options)
  }
  if (found.length === 0 && notFound.length > 0) {
    return reply(fixedReplies.notFound(message, notFound, catalog), catalog)
  }
  const wantsCatalog = CATALOG_INTENTS.has(intent) || requiresMultipleCourses
  if (found.length === 0 && !wantsCatalog && catalog.length > 1) {
    return reply(fixedReplies.whichCourse(message, catalog), catalog)
  }

  // "Compare D5 with the others" names one course but needs all of them.
  const compareWithAll = intent === "COURSE_COMPARE" && found.length === 1 && notFound.length + ambiguous.length === 0
  const useCatalog = found.length === 0 || compareWithAll || intent === "COURSE_LIST"
  const courses = useCatalog ? catalog : found

  const withChapters = CHAPTER_INTENTS.has(intent) && courses.length <= MAX_COURSES_WITH_CHAPTERS ? courses : []
  const chapters = new Map(await Promise.all(withChapters.map(async (c) => [c.id, await getCourseChapters(c)] as const)))

  const context = buildCourseContext({ courses, catalog, selection, chapters })
  const answer = await generateAnswer(request, context, courses)
  return reply(answer, useCatalog ? courses.filter((c) => answer.includes(c.title)) : courses)
}
