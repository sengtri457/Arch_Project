import type { ChatIntent, ChatSource } from "@/lib/chatbot/types"

export const MAX_FOLLOW_UPS = 3

const KHMER_SCRIPT_PATTERN = /[\u1780-\u17FF]/

export function detectFollowUpLanguage(text: string): "en" | "km" {
  return KHMER_SCRIPT_PATTERN.test(text) ? "km" : "en"
}

export interface ContextualFollowUpsInput {
  intent: ChatIntent
  answer: string
  sources: ReadonlyArray<ChatSource>
  lastUserMessage?: string
  pageCourse?: string
}

/**
 * Generates up to 3 deterministic, bilingual follow-up prompt chips under the latest
 * assistant reply. Zero extra API calls, zero latency, and never duplicates the last turn.
 */
export function getContextualFollowUps({
  intent,
  answer,
  sources,
  lastUserMessage,
  pageCourse,
}: ContextualFollowUpsInput): string[] {
  const isKm = detectFollowUpLanguage(lastUserMessage?.trim() || answer) === "km"
  const courseSources = sources.filter((s) => s.url.startsWith("/courses/"))
  const courseName =
    courseSources.length === 1
      ? courseSources[0]?.title
      : courseSources.length === 0 && pageCourse
        ? isKm
          ? "វគ្គនេះ"
          : "this course"
        : undefined

  const candidates: string[] = isKm
    ? buildKhmerCandidates(intent, courseName)
    : buildEnglishCandidates(intent, courseName)

  const normalizedLast = lastUserMessage?.trim().toLowerCase() ?? ""
  const seen = new Set<string>()
  const result: string[] = []
  for (const raw of candidates) {
    const label = raw.trim()
    const key = label.toLowerCase()
    if (!label || key === normalizedLast || seen.has(key)) continue
    seen.add(key)
    result.push(label)
    if (result.length >= MAX_FOLLOW_UPS) break
  }
  return result
}

const ENGLISH_CATALOG_DISCOVERY_CHIPS = [
  "Which course is best for beginners?",
  "What learning path order should I follow?",
  "What subscription plans do you offer?",
]

const KHMER_CATALOG_DISCOVERY_CHIPS = [
  "តើគួររៀនវគ្គណាមុនសម្រាប់អ្នកថ្មី?",
  "តើគម្រោងតម្លៃប្រចាំខែមានអ្វីខ្លះ?",
  "តើអាចបង់ប្រាក់តាមវិធីណាខ្លះ?",
]

function buildEnglishCandidates(intent: ChatIntent, courseName?: string): string[] {
  switch (intent) {
    case "COURSE_PRICE":
      if (!courseName) return ENGLISH_CATALOG_DISCOVERY_CHIPS
      return [
        `What will I build in ${courseName}?`,
        `How long is ${courseName}?`,
        "What payment methods do you accept?",
      ]
    case "COURSE_CONTENT":
      if (!courseName) return ENGLISH_CATALOG_DISCOVERY_CHIPS
      return [
        `How much is ${courseName}?`,
        `What are the prerequisites for ${courseName}?`,
        "Compare the available courses",
      ]
    case "COURSE_DETAILS":
      if (!courseName) return ENGLISH_CATALOG_DISCOVERY_CHIPS
      return [
        `What lessons and projects are in ${courseName}?`,
        `How much is ${courseName}?`,
        `What are the prerequisites for ${courseName}?`,
      ]
    case "COURSE_DURATION":
    case "COURSE_LEVEL":
    case "INSTRUCTOR_INFO":
      if (!courseName) return ENGLISH_CATALOG_DISCOVERY_CHIPS
      return [
        `How much is ${courseName}?`,
        `What will I learn in ${courseName}?`,
        `What are the prerequisites for ${courseName}?`,
      ]
    case "COURSE_PREREQUISITES":
      if (!courseName) return ENGLISH_CATALOG_DISCOVERY_CHIPS
      return [
        "What learning path order should I follow?",
        `How much is ${courseName}?`,
        `What lessons are in ${courseName}?`,
      ]
    case "COURSE_COMPARE":
      return [
        "Which course is best for beginners?",
        "What subscription plans do you offer?",
        "What payment methods do you accept?",
      ]
    case "COURSE_LIST":
    case "GENERAL_COURSE_QUESTION":
      return ENGLISH_CATALOG_DISCOVERY_CHIPS
    case "WEBSITE_INFO":
      return [
        "What courses are available?",
        "Which course is best for beginners?",
        "What subscription plans do you offer?",
      ]
    case "UNKNOWN":
    default:
      return [
        "What courses are available?",
        "About ArchTipsBox & how to contact?",
      ]
  }
}

function buildKhmerCandidates(intent: ChatIntent, courseName?: string): string[] {
  switch (intent) {
    case "COURSE_PRICE":
      if (!courseName) return KHMER_CATALOG_DISCOVERY_CHIPS
      return [
        `តើវគ្គ ${courseName} រៀនអ្វីខ្លះ?`,
        `តើវគ្គ ${courseName} រៀនប៉ុន្មានសប្តាហ៍?`,
        "តើអាចបង់ប្រាក់តាមវិធីណាខ្លះ?",
      ]
    case "COURSE_CONTENT":
    case "COURSE_DETAILS":
      if (!courseName) return KHMER_CATALOG_DISCOVERY_CHIPS
      return [
        `តើវគ្គ ${courseName} មានតម្លៃប៉ុន្មាន?`,
        `តើវគ្គ ${courseName} ត្រូវការលក្ខខណ្ឌអ្វីមុន?`,
        "តើគម្រោងតម្លៃប្រចាំខែមានអ្វីខ្លះ?",
      ]
    case "COURSE_DURATION":
    case "COURSE_LEVEL":
    case "INSTRUCTOR_INFO":
      if (!courseName) return KHMER_CATALOG_DISCOVERY_CHIPS
      return [
        `តើវគ្គ ${courseName} មានតម្លៃប៉ុន្មាន?`,
        `តើវគ្គ ${courseName} រៀនអ្វីខ្លះ?`,
        "តើគួររៀនវគ្គណាមុនសម្រាប់អ្នកថ្មី?",
      ]
    case "COURSE_PREREQUISITES":
    case "COURSE_COMPARE":
    case "COURSE_LIST":
    case "GENERAL_COURSE_QUESTION":
      return KHMER_CATALOG_DISCOVERY_CHIPS
    case "WEBSITE_INFO":
      return [
        "តើមានវគ្គសិក្សាអ្វីខ្លះ?",
        "តើគួររៀនវគ្គណាមុនសម្រាប់អ្នកថ្មី?",
        "តើគម្រោងតម្លៃប្រចាំខែមានអ្វីខ្លះ?",
      ]
    case "UNKNOWN":
    default:
      return [
        "តើមានវគ្គសិក្សាអ្វីខ្លះ?",
        "តើ Archtipsbox ជាអ្វី? ទាក់ទងតាមណា?",
      ]
  }
}
