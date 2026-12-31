// Limits shared by the browser and the API check.
export const MAX_MESSAGE_LENGTH = 1000
export const MAX_HISTORY_MESSAGES = 6
export const MAX_HISTORY_LENGTH = 2000

export const CHAT_INTENTS = [
  "COURSE_LIST",
  "COURSE_DETAILS",
  "COURSE_PRICE",
  "COURSE_DURATION",
  "COURSE_LEVEL",
  "COURSE_CONTENT",
  "COURSE_PREREQUISITES",
  "COURSE_COMPARE",
  "INSTRUCTOR_INFO",
  "GENERAL_COURSE_QUESTION",
  "UNKNOWN",
] as const

export type ChatIntent = (typeof CHAT_INTENTS)[number]

export interface QuestionAnalysis {
  intent: ChatIntent
  courseNames: string[]
  requiresMultipleCourses: boolean
}

export interface ChatSource {
  id: string
  title: string
  url: string
}

export interface ChatAnswer {
  answer: string
  intent: ChatIntent
  sources: ChatSource[]
}

export interface ChatResponse {
  success: boolean
  data?: ChatAnswer
  error?: { code: string; message: string }
}

/** The public columns of a published course. Nothing else is read. */
export interface PublicCourse {
  id: string
  title: string
  slug: string | null
  description: string | null
  price: number | null
  level: string | null
  duration: string | null
  category: string | null
  software: string | null
  instructor: string | null
  lessonCount: number | null
  features: string[]
  prerequisiteId: string | null
}

export interface PublicChapter {
  title: string
  description: string | null
  lessons: string[]
}
