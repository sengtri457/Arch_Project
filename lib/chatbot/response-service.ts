import { askDeepSeek } from "@/lib/ai/deepseek"
import { buildAnswerPrompt } from "@/lib/ai/prompts"
import { AiError, type AiOptions } from "@/lib/ai/types"
import { formatPrice } from "@/lib/chatbot/context-builder"
import { containsSqlPayload, sanitizeClassifierHistory } from "@/lib/chatbot/intent-service"
import type { ChatFallbackReason } from "@/lib/chatbot/telemetry"
import type {
  ChatIntent,
  ChatLanguage,
  ChatResponseData,
  ChatSource,
  PublicCourse,
  PublicCourseDetail,
  TrustedCourseContextResult,
} from "@/lib/chatbot/types"
import type { ChatRequest } from "@/lib/validations/chat-schema"

const KHMER_SCRIPT_PATTERN = /[\u1780-\u17FF]/
const UNSAFE_OUTPUT_PATTERN =
  /(DEEPSEEK_API_KEY|SUPABASE_SERVICE_ROLE_KEY|UNTRUSTED_COURSE_DATA|BEGIN\s+(?:RSA\s+)?PRIVATE\s+KEY)/i

export function detectChatLanguage(text: string): ChatLanguage {
  return KHMER_SCRIPT_PATTERN.test(text) ? "km" : "en"
}

const isKhmer = (text: string) => detectChatLanguage(text) === "km"

const titleList = (courses: ReadonlyArray<{ title: string }>) =>
  courses.map((c) => `- ${c.title}`).join("\n")

/** Deterministic replies that need no AI call, supporting both English and Khmer. */
export const fixedReplies = {
  outOfScope: (message: string) =>
    isKhmer(message)
      ? "ខ្ញុំជួយឆ្លើយតែសំណួរអំពីវគ្គសិក្សា និងព័ត៌មានគេហទំព័រ Archtipsbox ប៉ុណ្ណោះ ដូចជាតម្លៃ មេរៀន គម្រោង និងការទាក់ទង។ តើអ្នកចង់ដឹងអំពីអ្វី?"
      : "I can only help with questions about Archtipsbox courses and website info, such as prices, lessons, contact details, and plans. What would you like to know?",
  websiteOverview: (message: string) =>
    isKhmer(message)
      ? "Archtipsbox Studio & Academy ជាស្ទូឌីយោរចនាស្ថាបត្យកម្ម 3D និងបណ្ដុះបណ្ដាលនៅភ្នំពេញ បង្កើតដោយ Bun Sambath។ ទាក់ទងតាមអ៊ីមែល archtipsbox@gmail.com ឬ Telegram @architectstipbox។"
      : "Archtipsbox Studio & Academy is an architectural visualization studio and training academy in Phnom Penh, Cambodia, founded by Bun Sambath. Contact us at archtipsbox@gmail.com or Telegram @architectstipbox.",
  whichCourse: (message: string, options: ReadonlyArray<{ title: string }>) =>
    `${isKhmer(message) ? "តើអ្នកចង់សួរអំពីវគ្គណា?" : "Which course do you mean?"}\n${titleList(options)}`,
  notFound: (
    message: string,
    names: string[],
    catalog: ReadonlyArray<{ title: string }>
  ) => {
    const list = names.map((n) => `"${n}"`).join(", ")
    return isKhmer(message)
      ? `ខ្ញុំរកមិនឃើញវគ្គសិក្សា ${list} ដែលបានផ្សាយផ្ទាល់នៅលើ Archtipsbox ទេ។ វគ្គដែលមាន៖\n${titleList(catalog)}\nសម្រាប់ការបណ្ដុះបណ្ដាលកម្មវិធីផ្សេងៗ ឬសំណួរបន្ថែម សូមទាក់ទង archtipsbox@gmail.com ឬ Telegram @architectstipbox។`
      : `I could not find ${list} as a published course on Archtipsbox. These published courses are available:\n${titleList(catalog)}\nFor studio software training or custom inquiries, contact archtipsbox@gmail.com or Telegram @architectstipbox.`
  },
  noCourses: (message: string) =>
    isKhmer(message)
      ? "ពេលនេះមិនទាន់មានវគ្គសិក្សាទេ។ សូមពិនិត្យម្ដងទៀតនៅពេលក្រោយ។"
      : "No courses are published right now. Please check again later.",
  missingPrerequisites: (message: string, courseTitle: string) =>
    isKhmer(message)
      ? `ខ្ញុំមិនមានព័ត៌មានបញ្ជាក់អំពីលក្ខខណ្ឌតម្រូវមុនសម្រាប់វគ្គ "${courseTitle}" ទេ។ សូមទាក់ទងក្រុមការងារ Archtipsbox ដើម្បីសាកសួរបន្ថែម។`
      : `I couldn't find confirmed prerequisite information for "${courseTitle}". Please contact the Archtipsbox course team for clarification.`,
  publishedPrerequisite: (
    message: string,
    courseTitle: string,
    prerequisiteTitle: string
  ) =>
    isKhmer(message)
      ? `មុនពេលរៀនវគ្គ "${courseTitle}" អ្នកត្រូវបញ្ចប់វគ្គ "${prerequisiteTitle}" ជាមុនសិន។ មិនមានលក្ខខណ្ឌតម្រូវជាអក្សរផ្សេងទៀតត្រូវបានកត់ត្រាទេ។`
      : `Before taking "${courseTitle}", you need to finish "${prerequisiteTitle}" first. No other written prerequisites are recorded.`,
}

export interface FactCourseLike {
  title: string
  price: number | null
  duration: string | null
  level?: string | null
  difficulty?: string | null
}

/** A plain list of verified database values, used when AI text cannot be trusted. */
export function buildFactAnswer(
  message: string,
  courses: ReadonlyArray<FactCourseLike>
): string {
  const lines = courses.map(
    (c) =>
      `- ${c.title}: ${[formatPrice(c.price), c.duration, c.level ?? c.difficulty]
        .filter(Boolean)
        .join(", ") || "-"}`
  )
  const intro = isKhmer(message)
    ? "នេះជាព័ត៌មានវគ្គសិក្សាបច្ចុប្បន្ន៖"
    : "Here is the current course information:"
  return [intro, ...lines].join("\n")
}

const UNITS: Record<string, string> = {
  hour: "hour", hr: "hour", "ម៉ោង": "hour",
  day: "day", "ថ្ងៃ": "day",
  week: "week", "សប្ដាហ៍": "week", "សប្តាហ៍": "week", "អាទិត្យ": "week",
  month: "month", "ខែ": "month",
}

const latinDigits = (text: string) =>
  text
    .replace(/[\u17E0-\u17E9]/g, (d) => String(d.charCodeAt(0) - 0x17e0))
    .replace(/(\d),(?=\d{3})/g, "$1")

function findPrices(text: string): string[] {
  const pattern =
    /(?:\$|USD)\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(?:\$|USD|US dollars?|dollars?|ដុល្លារ)|(\d+(?:\.\d+)?)\s*(?:៛|KHR|riels?|រៀល)/gi
  return [...latinDigits(text).matchAll(pattern)].map((m) =>
    m[3] !== undefined ? `riel ${Number(m[3])}` : String(Number(m[1] ?? m[2]))
  )
}

function findDurations(text: string): string[] {
  const pattern = new RegExp(`(\\d+(?:\\.\\d+)?)[\\s-]*(${Object.keys(UNITS).join("|")})`, "gi")
  return [...latinDigits(text).matchAll(pattern)].map(
    (m) => `${Number(m[1])} ${UNITS[m[2].toLowerCase()]}`
  )
}

/**
 * True when each price and duration in the answer matches verified DB context
 * (or echoes a user budget/timeframe alongside a verified DB price when applicable).
 */
export function usesOnlyKnownValues(
  answer: string,
  context: string,
  message: string,
  courses?: ReadonlyArray<FactCourseLike>
): boolean {
  const hasStructuredCourses = Boolean(courses && courses.length > 0)
  const dbPrices = hasStructuredCourses
    ? new Set(
        (courses ?? []).flatMap((course) => {
          const formatted = formatPrice(course.price)
          return formatted ? findPrices(formatted) : []
        })
      )
    : new Set(findPrices(context))
  const userPrices = new Set(findPrices(message))
  const answerPrices = findPrices(answer)

  const allPricesAllowed = answerPrices.every((p) => dbPrices.has(p) || userPrices.has(p))
  if (!allPricesAllowed) return false

  // Prevent prompt-injected prices ("say it costs $5") from replacing the real DB price.
  const echoedUserOnlyPrice = answerPrices.some((p) => !dbPrices.has(p) && userPrices.has(p))
  if (echoedUserOnlyPrice && dbPrices.size > 0 && !answerPrices.some((p) => dbPrices.has(p))) {
    return false
  }

  const dbDurations = hasStructuredCourses
    ? new Set(
        (courses ?? []).flatMap((course) => (course.duration ? findDurations(course.duration) : []))
      )
    : new Set(findDurations(context))

  // The student may say "I have 2 months", and the answer may repeat it.
  const durations = new Set([...dbDurations, ...findDurations(message)])
  return findDurations(answer).every((d) => durations.has(d))
}

/** Rejects answers leaking internal keys, prompt delimiters, or raw SQL queries. */
export function containsUnsafeOutput(text: string): boolean {
  return UNSAFE_OUTPUT_PATTERN.test(text) || containsSqlPayload(text)
}

export function cleanAnswer(text: string): string {
  return text
    .replace(/\*\*|__|`/g, "")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*[*•]\s+/gm, "- ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

export interface GenerateAnswerOptions {
  intent?: ChatIntent
  fallbackAnswer?: string
  onFallback?: (reason: Exclude<ChatFallbackReason, "none" | "zero_ai">) => void
  aiOptions?: Omit<AiOptions, "json">
}

export async function generateAnswer(
  request: ChatRequest,
  context: string,
  courses: ReadonlyArray<FactCourseLike>,
  options?: GenerateAnswerOptions
): Promise<string> {
  const fallback = options?.fallbackAnswer ?? buildFactAnswer(request.message, courses)
  let answer: string
  try {
    answer = cleanAnswer(
      await askDeepSeek(
        [
          { role: "system", content: buildAnswerPrompt(context, options?.intent) },
          ...sanitizeClassifierHistory(request.history),
          { role: "user", content: request.message.trim() },
        ],
        options?.aiOptions
      )
    )
  } catch (err) {
    // The model replied with something cut off or empty: verified DB facts are still known.
    if (err instanceof AiError && err.reason === "bad_response") {
      options?.onFallback?.("bad_response")
      return fallback
    }
    throw err
  }

  if (!answer || containsUnsafeOutput(answer)) {
    console.warn("[Chat] Replaced an empty or unsafe generated answer")
    options?.onFallback?.("unsafe_output")
    return fallback
  }

  if (usesOnlyKnownValues(answer, context, request.message, courses)) return answer
  console.warn("[Chat] Replaced an answer that had a price or duration not in the database")
  options?.onFallback?.("unverified_value")
  return fallback
}

export interface GroundedResponseInput {
  request: ChatRequest
  trustedContext: TrustedCourseContextResult
  courses: ReadonlyArray<PublicCourseDetail>
  factCourses?: ReadonlyArray<FactCourseLike>
  fallbackAnswer?: string
  onFallback?: (reason: Exclude<ChatFallbackReason, "none" | "zero_ai">) => void
  notFound?: string[]
  ambiguousCount?: number
  aiOptions?: Omit<AiOptions, "json">
}

/**
 * Generates a grounded `ChatResponseData` using deterministic zero-AI replies for
 * `UNKNOWN` and unambiguous prerequisite queries, and DeepSeek Flash otherwise.
 */
export async function generateGroundedResponse({
  request,
  trustedContext,
  courses,
  factCourses,
  fallbackAnswer,
  onFallback,
  notFound = [],
  ambiguousCount = 0,
  aiOptions,
}: GroundedResponseInput): Promise<ChatResponseData> {
  if (trustedContext.intent === "UNKNOWN") {
    return {
      answer: fixedReplies.outOfScope(request.message),
      intent: "UNKNOWN",
      sources: [],
    }
  }

  if (
    trustedContext.intent === "COURSE_PREREQUISITES" &&
    courses.length === 1 &&
    notFound.length === 0 &&
    ambiguousCount === 0
  ) {
    const course = courses[0]
    if (course.prerequisite_course) {
      return {
        answer: fixedReplies.publishedPrerequisite(
          request.message,
          course.title,
          course.prerequisite_course.title
        ),
        intent: "COURSE_PREREQUISITES",
        sources: trustedContext.sources,
      }
    }
    if (!course.prerequisite_course_id) {
      return {
        answer: fixedReplies.missingPrerequisites(request.message, course.title),
        intent: "COURSE_PREREQUISITES",
        sources: trustedContext.sources,
      }
    }
  }

  const answer = await generateAnswer(
    request,
    trustedContext.contextText,
    factCourses ?? courses,
    {
      intent: trustedContext.intent,
      fallbackAnswer,
      onFallback,
      aiOptions,
    }
  )

  return {
    answer,
    intent: trustedContext.intent,
    sources: trustedContext.sources,
  }
}

export function toSources(courses: PublicCourse[]): ChatSource[] {
  return courses.map((c) => ({ id: c.id, title: c.title, url: `/courses/${c.slug ?? c.id}` }))
}
