import { z } from "zod"
import { ChatbotValidationError } from "@/lib/chatbot/errors"
import {
  CHAT_ERROR_CODES,
  CHAT_INTENTS,
  MAX_HISTORY_LENGTH,
  MAX_HISTORY_MESSAGES,
  MAX_MESSAGE_LENGTH,
  type QuestionAnalysis,
} from "@/lib/chatbot/types"

export const MAX_REQUEST_LENGTH = 40_000
/**
 * UTF-8 byte ceiling for raw chat requests. Sized to fit a maximum bilingual
 * Khmer + English thread (1,000 + 6 * 2,000 3-byte chars + JSON overhead).
 */
export const MAX_REQUEST_BYTES = 48_000
export const MAX_COURSE_NAMES = 5
export const MAX_COURSE_NAME_LENGTH = 100

const textEncoder = new TextEncoder()

export function getUtf8ByteLength(text: string): number {
  return textEncoder.encode(text).byteLength
}

export const chatMessageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().trim().min(1).max(MAX_HISTORY_LENGTH),
})

export const chatRequestSchema = z
  .object({
    message: z.string().trim().min(1).max(MAX_MESSAGE_LENGTH),
    history: z.array(chatMessageSchema).max(MAX_HISTORY_MESSAGES).optional(),
    /** Slug of the course page the student is on, so "this course" can be understood. */
    pageCourse: z
      .string()
      .trim()
      .regex(/^[a-z0-9-]{1,120}$/i)
      .optional(),
  })
  .refine((data) => getUtf8ByteLength(JSON.stringify(data)) <= MAX_REQUEST_BYTES, {
    message: "Request payload exceeds the maximum allowed size.",
  })

export type ChatRequest = z.infer<typeof chatRequestSchema>
export type ChatHistoryMessage = z.infer<typeof chatMessageSchema>

const courseNamesSchema = z
  .array(z.string())
  .default([])
  .transform((names) =>
    [...new Set(names.map((n) => n.trim().slice(0, MAX_COURSE_NAME_LENGTH)).filter(Boolean))].slice(
      0,
      MAX_COURSE_NAMES
    )
  )

/** Strict classifier schema that rejects unknown intents instead of coercing them. */
export const strictQuestionAnalysisSchema = z.object({
  intent: z.enum(CHAT_INTENTS),
  courseNames: courseNamesSchema,
  requiresMultipleCourses: z.boolean().default(false),
})

/** The classifier's JSON. An intent we do not know becomes UNKNOWN, which gets the safe reply. */
export const questionAnalysisSchema = z.object({
  intent: z.enum(CHAT_INTENTS).catch("UNKNOWN"),
  courseNames: courseNamesSchema,
  requiresMultipleCourses: z.boolean().default(false),
})

const ALLOWED_MEDIA_TYPES = new Set(["application/json", "text/plain"])

/**
 * Accepts `application/json` (and Fetch's default `text/plain` when callers omit a header)
 * while rejecting HTML, form-encoded, multipart, and other unsupported content types.
 */
export function validateContentType(
  contentTypeHeader?: string | null
): { ok: true } | { ok: false; error: ChatbotValidationError } {
  if (!contentTypeHeader?.trim()) return { ok: true }
  const mediaType = contentTypeHeader.split(";")[0]?.trim().toLowerCase() ?? ""
  if (ALLOWED_MEDIA_TYPES.has(mediaType)) return { ok: true }

  return {
    ok: false,
    error: new ChatbotValidationError(
      "Unsupported Content-Type header",
      CHAT_ERROR_CODES.UNSUPPORTED_MEDIA_TYPE
    ),
  }
}

export function validateRawRequestSize(
  rawText: string,
  contentLengthHeader?: string | null
): { ok: true; byteLength: number } | { ok: false; error: ChatbotValidationError } {
  if (contentLengthHeader) {
    const declared = Number(contentLengthHeader)
    if (Number.isFinite(declared) && declared > MAX_REQUEST_BYTES) {
      return {
        ok: false,
        error: new ChatbotValidationError(
          "Declared Content-Length exceeds maximum allowed byte size",
          CHAT_ERROR_CODES.PAYLOAD_TOO_LARGE
        ),
      }
    }
  }

  const byteLength = getUtf8ByteLength(rawText)
  if (byteLength > MAX_REQUEST_BYTES) {
    return {
      ok: false,
      error: new ChatbotValidationError(
        "Request payload exceeds maximum allowed byte size",
        CHAT_ERROR_CODES.PAYLOAD_TOO_LARGE
      ),
    }
  }

  return { ok: true, byteLength }
}

export function parseChatRequestBody(
  rawText: string,
  contentLengthHeader?: string | null
): { ok: true; data: ChatRequest } | { ok: false; error: ChatbotValidationError } {
  const sizeCheck = validateRawRequestSize(rawText, contentLengthHeader)
  if (!sizeCheck.ok) return sizeCheck

  let body: unknown
  try {
    body = JSON.parse(rawText)
  } catch {
    return {
      ok: false,
      error: new ChatbotValidationError(
        "Malformed JSON request body",
        CHAT_ERROR_CODES.INVALID_REQUEST,
        "The request is not valid JSON."
      ),
    }
  }

  const parsed = chatRequestSchema.safeParse(body)
  if (!parsed.success) {
    return {
      ok: false,
      error: new ChatbotValidationError(
        "Chat request failed schema validation",
        CHAT_ERROR_CODES.INVALID_REQUEST
      ),
    }
  }

  return { ok: true, data: parsed.data }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

export function parseQuestionAnalysisJson(
  rawJson: string,
  options?: { strict?: boolean }
): QuestionAnalysis | null {
  let decoded: unknown
  try {
    decoded = JSON.parse(rawJson)
  } catch {
    return null
  }
  if (!isPlainObject(decoded)) return null

  const schema = options?.strict ? strictQuestionAnalysisSchema : questionAnalysisSchema
  const parsed = schema.safeParse(decoded)
  return parsed.success ? parsed.data : null
}
