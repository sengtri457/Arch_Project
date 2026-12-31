// Limits shared by the browser and the API check.
export const MAX_MESSAGE_LENGTH = 1000
export const MAX_HISTORY_MESSAGES = 6
export const MAX_HISTORY_LENGTH = 2000

/** Supported MVP chatbot languages (English and Khmer). */
export const CHAT_LANGUAGES = ["en", "km"] as const
export type ChatLanguage = (typeof CHAT_LANGUAGES)[number]

/** Allowed conversation roles. System, tool, and function roles are never accepted from clients. */
export type ChatRole = "user" | "assistant"

export interface ChatMessage {
  role: ChatRole
  content: string
}

/** Ephemeral conversation context passed per request; no database session ID is required for MVP. */
export interface ConversationContext {
  history: ChatMessage[]
  pageCourse?: string
  language?: ChatLanguage
}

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
  "WEBSITE_INFO",
  "UNKNOWN",
] as const

export const ChatIntent = {
  COURSE_LIST: "COURSE_LIST",
  COURSE_DETAILS: "COURSE_DETAILS",
  COURSE_PRICE: "COURSE_PRICE",
  COURSE_DURATION: "COURSE_DURATION",
  COURSE_LEVEL: "COURSE_LEVEL",
  COURSE_CONTENT: "COURSE_CONTENT",
  COURSE_PREREQUISITES: "COURSE_PREREQUISITES",
  COURSE_COMPARE: "COURSE_COMPARE",
  INSTRUCTOR_INFO: "INSTRUCTOR_INFO",
  GENERAL_COURSE_QUESTION: "GENERAL_COURSE_QUESTION",
  WEBSITE_INFO: "WEBSITE_INFO",
  UNKNOWN: "UNKNOWN",
} as const

export type ChatIntent = (typeof CHAT_INTENTS)[number]

export interface QuestionAnalysis {
  intent: ChatIntent
  courseNames: string[]
  requiresMultipleCourses: boolean
}

export interface ChatRequest {
  message: string
  history?: ChatMessage[]
  /** Optional slug of the course page the student is viewing so "this course" can be resolved. */
  pageCourse?: string
}

/** Canonical public link to a course page (`/courses/[slug]`). */
export interface CourseSourceReference {
  id: string
  title: string
  url: string
}

/** Alias preserved for existing PR #117 callers. */
export type ChatSource = CourseSourceReference

export interface ChatResponseData {
  answer: string
  intent: ChatIntent
  sources: CourseSourceReference[]
}

/** Alias preserved for existing PR #117 callers. */
export type ChatAnswer = ChatResponseData

export const CHAT_ERROR_CODES = {
  INVALID_REQUEST: "INVALID_REQUEST",
  PAYLOAD_TOO_LARGE: "PAYLOAD_TOO_LARGE",
  UNSUPPORTED_MEDIA_TYPE: "UNSUPPORTED_MEDIA_TYPE",
  UNAUTHORIZED: "UNAUTHORIZED",
  COURSE_NOT_FOUND: "COURSE_NOT_FOUND",
  RATE_LIMITED: "RATE_LIMITED",
  AI_NOT_CONFIGURED: "AI_NOT_CONFIGURED",
  AI_UNAVAILABLE: "AI_UNAVAILABLE",
  DATABASE_ERROR: "DATABASE_ERROR",
  INTERNAL_ERROR: "INTERNAL_ERROR",
} as const

export type ChatErrorCode = (typeof CHAT_ERROR_CODES)[keyof typeof CHAT_ERROR_CODES]

export interface ChatErrorDetail {
  code: ChatErrorCode
  message: string
}

export interface ChatSuccessResponse {
  success: true
  data: ChatResponseData
  error?: never
}

export interface ChatErrorResponse {
  success: false
  data?: never
  error: ChatErrorDetail
}

export type ChatResponse = ChatSuccessResponse | ChatErrorResponse

export const COURSE_DIFFICULTIES = ["beginner", "intermediate", "advanced"] as const
export type CourseDifficulty = (typeof COURSE_DIFFICULTIES)[number]

/**
 * Restricted media, billing, and private/admin fields that must never appear in
 * public chatbot DTOs, API responses, or prompts sent to DeepSeek.
 */
export const RESTRICTED_CHATBOT_FIELDS = [
  "video_external_id",
  "video_source_type",
  "video_url",
  "downloadable_asset_url",
  "required_plan_id",
  "gumroad_url",
  "introduction_url",
  "email",
  "password",
  "questions_json",
] as const

export type RestrictedChatbotField = (typeof RESTRICTED_CHATBOT_FIELDS)[number]

export interface PublicPrerequisiteCourseRef {
  course_id: string
  slug: string
  title: string
  url: string
}

export interface PublicLessonSummary {
  lesson_id: string
  order_index: number
  title: string
  duration_minutes: number | null
  is_preview: boolean
}

export interface PublicModuleSummary {
  module_id: string
  course_id: string
  order_index: number
  title: string
  description: string | null
  lessons: PublicLessonSummary[]
}

export interface PublicShowcaseProjectSummary {
  title: string
  category: string
  scope: string | null
  description: string
  skills: string[]
  software: string[]
}

/** Allowlisted public course summary aligned with `public.courses` columns. */
export interface PublicCourseSummary {
  course_id: string
  slug: string
  title: string
  description: string | null
  category: string | null
  difficulty: CourseDifficulty | null
  duration: string | null
  price: number | null
  features: string[]
  instructor: string | null
  software_used: string | null
  lessons: number | null
  students: number | null
  prerequisite_course_id: string | null
  showcase_projects?: PublicShowcaseProjectSummary[]
}

/** Allowlisted public course detail DTO including published syllabus and prerequisite ref. */
export interface PublicCourseDetail extends PublicCourseSummary {
  url: string
  prerequisite_course: PublicPrerequisiteCourseRef | null
  /** Free-text prerequisites field; currently null because no DB column exists yet. */
  prerequisites: string | null
  modules: PublicModuleSummary[]
}

export type CourseLookupResult<TCourse = PublicCourseSummary> =
  | {
      status: "matched"
      query: string
      course: TCourse
    }
  | {
      status: "ambiguous"
      query: string
      candidates: TCourse[]
    }
  | {
      status: "not_found"
      query: string
    }

/**
 * Legacy PR #117 runtime DTOs preserved for active callers pending Phase 3
 * retrieval alignment (Issues #67–#68).
 */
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

/** Legacy PR #117 chapter summary preserved for active callers pending Phase 3 alignment. */
export interface PublicChapter {
  title: string
  description: string | null
  lessons: string[]
}

export interface CoursePriceInfo {
  course_id: string
  title: string
  slug: string
  url: string
  price: number | null
  currency: "USD"
}

export interface CourseDurationInfo {
  course_id: string
  title: string
  slug: string
  url: string
  duration: string | null
}

export interface CourseDifficultyInfo {
  course_id: string
  title: string
  slug: string
  url: string
  difficulty: CourseDifficulty | null
}

export interface CourseInstructorInfo {
  course_id: string
  title: string
  slug: string
  url: string
  instructor: string | null
}

export interface CoursePrerequisitesInfo {
  course_id: string
  title: string
  slug: string
  url: string
  prerequisite_course: PublicPrerequisiteCourseRef | null
  /** Free-text prerequisites column does not exist on public.courses; always null. */
  prerequisites: string | null
  available: boolean
}

export interface CourseContentInfo {
  course_id: string
  title: string
  slug: string
  url: string
  lessons: number | null
  features: string[]
  modules: PublicModuleSummary[]
}

export interface CourseComparisonBatchResult<TCourse = PublicCourseDetail> {
  matched: TCourse[]
  ambiguous: Array<{ query: string; candidates: PublicCourseSummary[] }>
  notFound: string[]
  capped: boolean
  maxCourses: number
}

export interface TrustedCourseContextResult {
  intent: ChatIntent
  /** Delimited untrusted-data JSON block safe to embed into answer prompts. */
  contextText: string
  /** Verified course references derived deterministically from DB slugs. */
  sources: CourseSourceReference[]
  truncated: boolean
}

export interface PublicSubscriptionPlanSummary {
  plan_id: number
  plan_code: string
  name: string
  price_usd: number
  billing_interval: string
}

/** Allowlisted public portfolio project metadata (no assets, plan gates, client, or creator IDs). */
export interface PublicProjectSummary {
  project_id: string
  slug: string
  title: string
  category: string | null
  software_used: string | null
  year: string | null
  location: string | null
  is_featured: boolean
  url: string
}

export interface ArchTipsBoxSiteProfile {
  name: string
  legalName: string
  founder: string
  established: string
  location: string
  summary: string
  services: readonly string[]
  stats: {
    experience: string
    projectsDelivered: string
    studentsTrained: string
    softwareMastered: string
  }
  contact: {
    email: string
    telegram: string
    phone: string
    location: string
    businessHours: string
  }
  socialChannels: readonly string[]
  payments: {
    currency: "USD"
    options: readonly string[]
    methods: readonly string[]
  }
  certificates: string
  refundPolicy: string
  privacySummary: string
  platformFeatures: readonly string[]
}

export interface WebsiteInfoSnapshot {
  site: ArchTipsBoxSiteProfile
  plans: PublicSubscriptionPlanSummary[]
  projects: PublicProjectSummary[]
}
