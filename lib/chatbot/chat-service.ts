import { buildTrustedContext, buildTrustedWebsiteContext } from "@/lib/chatbot/context-builder"
import {
  enrichPublishedCourseDetail,
  listPublishedCourses,
  MAX_COMPARE_COURSES,
  resolvePublishedCourse,
  toCourseSourceReference,
} from "@/lib/chatbot/course-service"
import { sanitizeLogMessage, toChatErrorResult } from "@/lib/chatbot/errors"
import { analyzeQuestion } from "@/lib/chatbot/intent-service"
import {
  detectChatLanguage,
  fixedReplies,
  generateGroundedResponse,
  type FactCourseLike,
} from "@/lib/chatbot/response-service"
import { getPublicWebsiteInfo, selectWebsiteSources } from "@/lib/chatbot/site-info-service"
import {
  createUsageAccumulator,
  recordChatMetric,
  type ChatFallbackReason,
  type ChatMetricStage,
} from "@/lib/chatbot/telemetry"
import type {
  ChatAnswer,
  ChatIntent,
  CourseSourceReference,
  PublicCourseDetail,
  PublicCourseSummary,
} from "@/lib/chatbot/types"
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

function toSummarySources(courses: ReadonlyArray<PublicCourseSummary>): CourseSourceReference[] {
  const seen = new Set<string>()
  const sources: CourseSourceReference[] = []
  for (const course of courses) {
    if (!course.course_id || !course.slug || seen.has(course.course_id)) continue
    seen.add(course.course_id)
    sources.push(toCourseSourceReference(course))
    if (sources.length >= MAX_SOURCES) break
  }
  return sources
}

async function enrichCourseSafely(
  course: PublicCourseSummary,
  catalog: PublicCourseSummary[],
  includeModules: boolean
): Promise<PublicCourseDetail> {
  try {
    return await enrichPublishedCourseDetail(course, undefined, {
      includeModules,
      publishedCatalog: catalog,
    })
  } catch (err) {
    if (!includeModules) throw err
    console.warn("[Chat] Modules not loaded:", sanitizeLogMessage(err instanceof Error ? err.message : "unknown error"))
    return enrichPublishedCourseDetail(course, undefined, {
      includeModules: false,
      publishedCatalog: catalog,
    })
  }
}

/** Question -> intent -> approved query -> verified context -> checked answer. */
export async function answerQuestion(request: ChatRequest): Promise<ChatAnswer> {
  const startedAt = Date.now()
  const usage = createUsageAccumulator()
  const language = detectChatLanguage(request.message)
  const { message } = request
  let fallbackReason: ChatFallbackReason = "none"
  let detectedIntent: ChatIntent = "UNKNOWN"
  let stage: ChatMetricStage = "data"

  try {
    const catalog = await listPublishedCourses()
    const requestedSlug = request.pageCourse?.toLowerCase()
    const pageCourse = requestedSlug ? catalog.find((c) => c.slug.toLowerCase() === requestedSlug) : undefined
    stage = "classify"
    const analysis = await analyzeQuestion(
      request,
      catalog,
      pageCourse,
      { aiOptions: { onAttempt: usage.onAttempt, onUsage: usage.onUsage } }
    )
    detectedIntent = analysis.intent
    const { intent, courseNames, requiresMultipleCourses } = analysis

    const reply = (
      answer: string,
      sources: CourseSourceReference[] = [],
      reason: ChatFallbackReason = fallbackReason
    ): ChatAnswer => {
      const trimmedSources = sources.slice(0, MAX_SOURCES)
      recordChatMetric({
        intent,
        language,
        stage: "complete",
        latencyMs: Date.now() - startedAt,
        status: 200,
        ...usage.snapshot(),
        fallbackReason: reason,
        sourceCount: trimmedSources.length,
      })
      return {
        answer,
        intent,
        sources: trimmedSources,
      }
    }

    if (intent === "UNKNOWN") return reply(fixedReplies.outOfScope(message), [], "zero_ai")

    if (intent === "WEBSITE_INFO") {
      stage = "data"
      const snapshot = await getPublicWebsiteInfo()
      const sources = selectWebsiteSources(message, snapshot.projects)
      const trustedContext = buildTrustedWebsiteContext({ snapshot, sources })
      const planFacts: FactCourseLike[] = snapshot.plans.map((plan) => ({
        title: plan.name,
        price: plan.price_usd,
        duration: plan.billing_interval === "monthly" ? "1 month" : plan.billing_interval,
      }))
      stage = "answer"
      const response = await generateGroundedResponse({
        request,
        trustedContext,
        courses: [],
        factCourses: planFacts,
        fallbackAnswer: fixedReplies.websiteOverview(message),
        onFallback: (reason) => {
          fallbackReason = reason
        },
        aiOptions: { onAttempt: usage.onAttempt, onUsage: usage.onUsage },
      })
      return reply(response.answer, trustedContext.sources)
    }

    if (catalog.length === 0) return reply(fixedReplies.noCourses(message), [], "zero_ai")

    const matched: PublicCourseSummary[] = []
    const matchedIds = new Set<string>()
    const ambiguous: Array<{ query: string; candidates: PublicCourseSummary[] }> = []
    const notFound: string[] = []
    let capped = false

    for (const name of courseNames) {
      const resolution = resolvePublishedCourse(name, catalog)
      if (resolution.status === "matched") {
        if (matchedIds.has(resolution.course.course_id)) continue
        if (intent === "COURSE_COMPARE" && matched.length >= MAX_COMPARE_COURSES) {
          capped = true
          continue
        }
        matchedIds.add(resolution.course.course_id)
        matched.push(resolution.course)
      } else if (resolution.status === "ambiguous") {
        ambiguous.push({ query: resolution.query, candidates: resolution.candidates })
      } else {
        notFound.push(resolution.query)
      }
    }

    if (matched.length === 0 && ambiguous.length > 0) {
      const candidates = ambiguous.flatMap((entry) => entry.candidates)
      const uniqueCandidates = [...new Map(candidates.map((c) => [c.course_id, c])).values()]
      return reply(
        fixedReplies.whichCourse(message, uniqueCandidates),
        toSummarySources(uniqueCandidates),
        "zero_ai"
      )
    }
    if (matched.length === 0 && notFound.length > 0) {
      return reply(fixedReplies.notFound(message, notFound, catalog), toSummarySources(catalog), "zero_ai")
    }

    const wantsCatalog = CATALOG_INTENTS.has(intent) || requiresMultipleCourses
    if (matched.length === 0 && !wantsCatalog && catalog.length > 1) {
      return reply(fixedReplies.whichCourse(message, catalog), toSummarySources(catalog), "zero_ai")
    }

    // "Compare D5 with the others" names one course but needs all of them.
    const compareWithAll =
      intent === "COURSE_COMPARE" && matched.length === 1 && notFound.length + ambiguous.length === 0
    const useCatalog = matched.length === 0 || compareWithAll || intent === "COURSE_LIST"
    const targetSummaries = useCatalog ? catalog : matched
    const shouldLoadModules = CHAPTER_INTENTS.has(intent) && targetSummaries.length <= MAX_COURSES_WITH_CHAPTERS

    stage = "data"
    const enrichedCourses = await Promise.all(
      targetSummaries.map((course) => enrichCourseSafely(course, catalog, shouldLoadModules))
    )

    const trustedContext = buildTrustedContext({
      intent,
      courses: enrichedCourses,
      catalog,
      ambiguous,
      notFound,
      capped,
    })
    stage = "answer"
    const response = await generateGroundedResponse({
      request,
      trustedContext,
      courses: enrichedCourses,
      notFound,
      ambiguousCount: ambiguous.length,
      onFallback: (reason) => {
        fallbackReason = reason
      },
      aiOptions: { onAttempt: usage.onAttempt, onUsage: usage.onUsage },
    })

    if (!useCatalog) {
      return reply(response.answer, response.sources)
    }

    const answerLower = response.answer.toLowerCase()
    const mentionedSources = response.sources.filter((source) =>
      answerLower.includes(source.title.toLowerCase())
    )
    const sources =
      mentionedSources.length === 0 && intent === "COURSE_LIST"
        ? response.sources
        : mentionedSources

    return reply(response.answer, sources)
  } catch (err) {
    const mapped = toChatErrorResult(err, language)
    recordChatMetric({
      intent: detectedIntent,
      language,
      stage,
      latencyMs: Date.now() - startedAt,
      status: mapped.status,
      ...usage.snapshot(),
      fallbackReason,
      sourceCount: 0,
    })
    throw err
  }
}
