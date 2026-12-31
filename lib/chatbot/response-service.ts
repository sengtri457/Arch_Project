import { askDeepSeek } from "@/lib/ai/deepseek"
import { buildAnswerPrompt } from "@/lib/ai/prompts"
import { AiError } from "@/lib/ai/types"
import { formatPrice } from "@/lib/chatbot/context-builder"
import type { ChatSource, PublicCourse } from "@/lib/chatbot/types"
import type { ChatRequest } from "@/lib/validations/chat-schema"

const isKhmer = (text: string) => /[\u1780-\u17FF]/.test(text)

const titleList = (courses: PublicCourse[]) => courses.map((c) => `- ${c.title}`).join("\n")

/** Replies that need no AI, in the student's language. */
export const fixedReplies = {
  outOfScope: (message: string) =>
    isKhmer(message)
      ? "ខ្ញុំជួយឆ្លើយតែសំណួរអំពីវគ្គសិក្សារបស់ Archtipsbox ប៉ុណ្ណោះ ដូចជាតម្លៃ រយៈពេល និងមេរៀន។ តើអ្នកចង់ដឹងអំពីវគ្គណា?"
      : "I can only help with questions about Archtipsbox courses, such as prices, duration and lessons. Which course would you like to know about?",
  whichCourse: (message: string, options: PublicCourse[]) =>
    `${isKhmer(message) ? "តើអ្នកចង់សួរអំពីវគ្គណា?" : "Which course do you mean?"}\n${titleList(options)}`,
  notFound: (message: string, names: string[], catalog: PublicCourse[]) => {
    const list = names.map((n) => `"${n}"`).join(", ")
    return isKhmer(message)
      ? `ខ្ញុំរកមិនឃើញវគ្គ ${list} នៅលើ Archtipsbox ទេ។ វគ្គដែលមាន៖\n${titleList(catalog)}`
      : `I could not find ${list} on Archtipsbox. These courses are available:\n${titleList(catalog)}`
  },
  noCourses: (message: string) =>
    isKhmer(message)
      ? "ពេលនេះមិនទាន់មានវគ្គសិក្សាទេ។ សូមពិនិត្យម្ដងទៀតនៅពេលក្រោយ។"
      : "No courses are published right now. Please check again later.",
}

/** A plain list of database values, used when the AI text cannot be trusted. */
export function buildFactAnswer(message: string, courses: PublicCourse[]): string {
  const lines = courses.map(
    (c) => `- ${c.title}: ${[formatPrice(c.price), c.duration, c.level].filter(Boolean).join(", ") || "-"}`
  )
  const intro = isKhmer(message) ? "នេះជាព័ត៌មានវគ្គសិក្សាបច្ចុប្បន្ន៖" : "Here is the current course information:"
  return [intro, ...lines].join("\n")
}

const UNITS: Record<string, string> = {
  hour: "hour", hr: "hour", "ម៉ោង": "hour",
  day: "day", "ថ្ងៃ": "day",
  week: "week", "សប្ដាហ៍": "week", "សប្តាហ៍": "week", "អាទិត្យ": "week",
  month: "month", "ខែ": "month",
}

const latinDigits = (text: string) =>
  text.replace(/[\u17E0-\u17E9]/g, (d) => String(d.charCodeAt(0) - 0x17e0)).replace(/(\d),(?=\d{3})/g, "$1")

function findPrices(text: string): string[] {
  const pattern =
    /(?:\$|USD)\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(?:\$|USD|US dollars?|dollars?|ដុល្លារ)|(\d+(?:\.\d+)?)\s*(?:៛|KHR|riels?|រៀល)/gi
  return [...latinDigits(text).matchAll(pattern)].map((m) =>
    m[3] !== undefined ? `riel ${Number(m[3])}` : String(Number(m[1] ?? m[2]))
  )
}

function findDurations(text: string): string[] {
  const pattern = new RegExp(`(\\d+(?:\\.\\d+)?)[\\s-]*(${Object.keys(UNITS).join("|")})`, "gi")
  return [...latinDigits(text).matchAll(pattern)].map((m) => `${Number(m[1])} ${UNITS[m[2].toLowerCase()]}`)
}

/** True when each price and duration in the answer is in the database context. */
export function usesOnlyKnownValues(answer: string, context: string, message: string): boolean {
  const prices = new Set(findPrices(context))
  // The student may say "I have 2 months", and the answer may repeat it.
  const durations = new Set([...findDurations(context), ...findDurations(message)])
  return findPrices(answer).every((p) => prices.has(p)) && findDurations(answer).every((d) => durations.has(d))
}

export function cleanAnswer(text: string): string {
  return text
    .replace(/\*\*|__|`/g, "")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*[*•]\s+/gm, "- ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

export async function generateAnswer(
  request: ChatRequest,
  context: string,
  courses: PublicCourse[]
): Promise<string> {
  let answer: string
  try {
    answer = cleanAnswer(
      await askDeepSeek([
        { role: "system", content: buildAnswerPrompt(context) },
        ...(request.history ?? []),
        { role: "user", content: request.message },
      ])
    )
  } catch (err) {
    // The model replied with something cut off or empty: the facts are still known.
    if (err instanceof AiError && err.reason === "bad_response") return buildFactAnswer(request.message, courses)
    throw err
  }
  if (usesOnlyKnownValues(answer, context, request.message)) return answer
  console.warn("[Chat] Replaced an answer that had a price or duration not in the database")
  return buildFactAnswer(request.message, courses)
}

export function toSources(courses: PublicCourse[]): ChatSource[] {
  return courses.map((c) => ({ id: c.id, title: c.title, url: `/courses/${c.slug ?? c.id}` }))
}
