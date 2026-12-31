import { describe, expect, expectTypeOf, it } from "vitest"
import { AiError, type AiErrorReason, type AiMessage, type AiProviderConfig } from "@/lib/ai/types"
import {
  CHAT_ERROR_CODES,
  CHAT_INTENTS,
  CHAT_LANGUAGES,
  ChatIntent,
  COURSE_DIFFICULTIES,
  MAX_HISTORY_LENGTH,
  MAX_HISTORY_MESSAGES,
  MAX_MESSAGE_LENGTH,
  RESTRICTED_CHATBOT_FIELDS,
  type ChatErrorDetail,
  type ChatRequest,
  type ChatResponse,
  type ChatResponseData,
  type ChatRole,
  type ConversationContext,
  type CourseLookupResult,
  type CourseSourceReference,
  type PublicCourseDetail,
  type PublicCourseSummary,
  type PublicLessonSummary,
  type PublicModuleSummary,
  type PublicProjectSummary,
  type PublicSubscriptionPlanSummary,
  type QuestionAnalysis,
  type RestrictedChatbotField,
} from "@/lib/chatbot/types"

describe("chatbot types and API contracts", () => {
  it("defines all 12 approved intents with value/list parity", () => {
    const expected = [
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
    ]
    expect(CHAT_INTENTS).toHaveLength(12)
    expect([...CHAT_INTENTS]).toEqual(expected)
    expect(Object.values(ChatIntent)).toEqual(expected)
  })

  it("exports all required structured error codes", () => {
    expect(Object.values(CHAT_ERROR_CODES)).toEqual([
      "INVALID_REQUEST",
      "PAYLOAD_TOO_LARGE",
      "UNSUPPORTED_MEDIA_TYPE",
      "UNAUTHORIZED",
      "COURSE_NOT_FOUND",
      "RATE_LIMITED",
      "AI_NOT_CONFIGURED",
      "AI_UNAVAILABLE",
      "DATABASE_ERROR",
      "INTERNAL_ERROR",
    ])
  })

  it("supports English and Khmer languages and approved limits", () => {
    expect([...CHAT_LANGUAGES]).toEqual(["en", "km"])
    expect([...COURSE_DIFFICULTIES]).toEqual(["beginner", "intermediate", "advanced"])
    expect(MAX_MESSAGE_LENGTH).toBe(1000)
    expect(MAX_HISTORY_MESSAGES).toBe(6)
    expect(MAX_HISTORY_LENGTH).toBe(2000)
  })

  it("lists restricted video, asset, and private fields", () => {
    expect(RESTRICTED_CHATBOT_FIELDS).toContain("video_external_id")
    expect(RESTRICTED_CHATBOT_FIELDS).toContain("video_source_type")
    expect(RESTRICTED_CHATBOT_FIELDS).toContain("video_url")
    expect(RESTRICTED_CHATBOT_FIELDS).toContain("downloadable_asset_url")
  })

  it("keeps public DTOs strictly free of restricted fields at compile time", () => {
    expectTypeOf<Extract<keyof PublicCourseSummary, RestrictedChatbotField>>().toEqualTypeOf<never>()
    expectTypeOf<Extract<keyof PublicCourseDetail, RestrictedChatbotField>>().toEqualTypeOf<never>()
    expectTypeOf<Extract<keyof PublicModuleSummary, RestrictedChatbotField>>().toEqualTypeOf<never>()
    expectTypeOf<Extract<keyof PublicLessonSummary, RestrictedChatbotField>>().toEqualTypeOf<never>()
    expectTypeOf<Extract<keyof PublicProjectSummary, RestrictedChatbotField>>().toEqualTypeOf<never>()
    expectTypeOf<Extract<keyof PublicSubscriptionPlanSummary, RestrictedChatbotField>>().toEqualTypeOf<never>()
  })

  it("aligns public DTOs with actual Supabase column names and types", () => {
    expectTypeOf<PublicCourseSummary["course_id"]>().toEqualTypeOf<string>()
    expectTypeOf<PublicCourseSummary["slug"]>().toEqualTypeOf<string>()
    expectTypeOf<PublicCourseSummary["difficulty"]>().toEqualTypeOf<
      "beginner" | "intermediate" | "advanced" | null
    >()
    expectTypeOf<PublicCourseSummary["price"]>().toEqualTypeOf<number | null>()
    expectTypeOf<PublicCourseSummary["duration"]>().toEqualTypeOf<string | null>()
    expectTypeOf<PublicCourseSummary["features"]>().toEqualTypeOf<string[]>()
    expectTypeOf<PublicCourseSummary["instructor"]>().toEqualTypeOf<string | null>()
    expectTypeOf<PublicCourseSummary["software_used"]>().toEqualTypeOf<string | null>()
    expectTypeOf<PublicCourseSummary["prerequisite_course_id"]>().toEqualTypeOf<string | null>()
  })

  it("narrows ChatResponse and CourseLookupResult discriminated unions cleanly", () => {
    const ok: ChatResponse = {
      success: true,
      data: {
        answer: "D5 Masterclass costs $49.99.",
        intent: ChatIntent.COURSE_PRICE,
        sources: [{ id: "uuid", title: "D5 Masterclass", url: "/courses/d5-masterclass" }],
      },
    }
    if (ok.success) {
      expectTypeOf(ok.data).toEqualTypeOf<ChatResponseData>()
      expect(ok.data.sources[0].url).toBe("/courses/d5-masterclass")
    }

    const failed: ChatResponse = {
      success: false,
      error: { code: CHAT_ERROR_CODES.RATE_LIMITED, message: "Too many requests" },
    }
    if (!failed.success) {
      expectTypeOf(failed.error).toEqualTypeOf<ChatErrorDetail>()
      expect(failed.error.code).toBe("RATE_LIMITED")
    }

    const lookup: CourseLookupResult = { status: "not_found", query: "React" }
    expect(lookup.status).toBe("not_found")
    const narrowLookup = (result: CourseLookupResult) => {
      if (result.status === "matched") {
        expectTypeOf(result.course).toEqualTypeOf<PublicCourseSummary>()
      } else if (result.status === "ambiguous") {
        expectTypeOf(result.candidates).toEqualTypeOf<PublicCourseSummary[]>()
      } else {
        expectTypeOf(result.status).toEqualTypeOf<"not_found">()
      }
    }
    narrowLookup(lookup)

    expectTypeOf<ChatRole>().toEqualTypeOf<"user" | "assistant">()
    expectTypeOf<ChatRequest["message"]>().toEqualTypeOf<string>()
    expectTypeOf<CourseSourceReference["url"]>().toEqualTypeOf<string>()
    expectTypeOf<QuestionAnalysis["intent"]>().toEqualTypeOf<ChatIntent>()
    expectTypeOf<ConversationContext["language"]>().toEqualTypeOf<"en" | "km" | undefined>()
  })

  it("preserves AiError and AI provider contracts", () => {
    const err = new AiError("http", "Upstream 503", 503)
    expect(err).toBeInstanceOf(Error)
    expect(err.name).toBe("AiError")
    expect(err.reason).toBe("http")
    expect(err.message).toBe("Upstream 503")
    expect(err.status).toBe(503)

    expectTypeOf<AiErrorReason>().toEqualTypeOf<
      "not_configured" | "timeout" | "network" | "http" | "bad_response"
    >()
    expectTypeOf<AiMessage["role"]>().toEqualTypeOf<"system" | "user" | "assistant">()
    expectTypeOf<AiProviderConfig["timeoutMs"]>().toEqualTypeOf<number>()
  })
})
