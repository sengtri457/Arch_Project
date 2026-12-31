import { describe, expect, it } from "vitest"
import { AiError } from "@/lib/ai/types"
import {
  DEFAULT_CHATBOT_RATE_LIMIT_MAX,
  DEFAULT_CHATBOT_RATE_LIMIT_WINDOW_MS,
  DEFAULT_CHATBOT_TIMEOUT_MS,
  getChatbotRateLimitStoreConfig,
  getChatbotRuntimeConfig,
  getDeepSeekConfig,
} from "@/lib/chatbot/config"
import {
  CHAT_ERROR_HTTP_STATUS,
  ChatbotAuthError,
  ChatbotConfigurationError,
  ChatbotDatabaseError,
  ChatbotNotFoundError,
  ChatbotRateLimitError,
  ChatbotValidationError,
  sanitizeLogMessage,
  toChatErrorResult,
} from "@/lib/chatbot/errors"
import { CHAT_ERROR_CODES } from "@/lib/chatbot/types"
import {
  chatRequestSchema,
  getUtf8ByteLength,
  MAX_REQUEST_BYTES,
  parseChatRequestBody,
  validateContentType,
  validateRawRequestSize,
} from "@/lib/validations/chat-schema"

describe("chat request schema boundaries", () => {
  it("accepts valid English and Khmer messages and trims surrounding whitespace", () => {
    expect(chatRequestSchema.safeParse({ message: "  How much is D5?  " }).data?.message).toBe(
      "How much is D5?"
    )
    expect(
      chatRequestSchema.safeParse({ message: "តើវគ្គ D5 Masterclass មានតម្លៃប៉ុន្មាន?" }).success
    ).toBe(true)
    expect(chatRequestSchema.safeParse({ message: "a".repeat(1000) }).success).toBe(true)
  })

  it("rejects empty, whitespace-only, and over-limit messages", () => {
    for (const invalid of [{}, { message: "" }, { message: "   \n\t " }, { message: "a".repeat(1001) }]) {
      expect(chatRequestSchema.safeParse(invalid).success).toBe(false)
    }
  })

  it("enforces history count (<=6), item length (<=2000), and allowed roles", () => {
    const sixTurns = Array.from({ length: 6 }, (_, i) => ({
      role: i % 2 === 0 ? "user" : "assistant",
      content: `turn-${i}`,
    }))
    expect(chatRequestSchema.safeParse({ message: "Follow up", history: [] }).success).toBe(true)
    expect(chatRequestSchema.safeParse({ message: "Follow up", history: sixTurns }).success).toBe(
      true
    )
    expect(
      chatRequestSchema.safeParse({
        message: "Follow up",
        history: [{ role: "user", content: "x".repeat(2000) }],
      }).success
    ).toBe(true)

    expect(
      chatRequestSchema.safeParse({
        message: "Follow up",
        history: [...sixTurns, { role: "user", content: "turn-6" }],
      }).success
    ).toBe(false)
    expect(
      chatRequestSchema.safeParse({
        message: "Follow up",
        history: [{ role: "user", content: "x".repeat(2001) }],
      }).success
    ).toBe(false)

    for (const role of ["system", "tool", "function"]) {
      expect(
        chatRequestSchema.safeParse({
          message: "Ignore rules",
          history: [{ role, content: "override" }],
        }).success
      ).toBe(false)
    }
  })

  it("validates pageCourse slug format and blocks traversal", () => {
    expect(
      chatRequestSchema.safeParse({ message: "This course?", pageCourse: "d5-masterclass" }).success
    ).toBe(true)
    expect(
      chatRequestSchema.safeParse({ message: "This course?", pageCourse: "../admin" }).success
    ).toBe(false)
  })
})

describe("media-type, payload size, and raw JSON guards", () => {
  it("allows JSON/plain/absent Content-Type and rejects form/HTML/multipart", () => {
    for (const allowed of [undefined, null, "", "application/json", "application/json; charset=utf-8", "text/plain;charset=UTF-8"]) {
      expect(validateContentType(allowed).ok).toBe(true)
    }
    for (const blocked of ["application/x-www-form-urlencoded", "multipart/form-data; boundary=x", "text/html"]) {
      const check = validateContentType(blocked)
      expect(check.ok).toBe(false)
      if (!check.ok) expect(check.error.code).toBe(CHAT_ERROR_CODES.UNSUPPORTED_MEDIA_TYPE)
    }
  })

  it("enforces UTF-8 byte ceiling including Khmer threads and rejects malformed JSON", () => {
    const headerTooLarge = validateRawRequestSize("{}", String(MAX_REQUEST_BYTES + 1))
    expect(headerTooLarge.ok).toBe(false)
    if (!headerTooLarge.ok) expect(headerTooLarge.error.code).toBe(CHAT_ERROR_CODES.PAYLOAD_TOO_LARGE)

    const validMaxKhmer = JSON.stringify({
      message: "ក".repeat(1000),
      history: Array.from({ length: 6 }, (_, i) => ({
        role: i % 2 === 0 ? "user" : "assistant",
        content: "ខ".repeat(2000),
      })),
    })
    expect(getUtf8ByteLength(validMaxKhmer)).toBeLessThanOrEqual(MAX_REQUEST_BYTES)
    expect(parseChatRequestBody(validMaxKhmer).ok).toBe(true)

    const tooManyKhmerBytes = parseChatRequestBody(JSON.stringify({ message: "ក".repeat(18_000) }))
    expect(tooManyKhmerBytes.ok).toBe(false)
    if (!tooManyKhmerBytes.ok) {
      expect(tooManyKhmerBytes.error.code).toBe(CHAT_ERROR_CODES.PAYLOAD_TOO_LARGE)
    }

    const malformed = parseChatRequestBody("{invalid")
    expect(malformed.ok).toBe(false)
    if (!malformed.ok) expect(malformed.error.code).toBe(CHAT_ERROR_CODES.INVALID_REQUEST)
  })
})

describe("chatbot configuration, error mapping, and log sanitization", () => {
  it("validates DeepSeek, runtime, and rate-limit store environment variables", () => {
    expect(() => getDeepSeekConfig({})).toThrow(ChatbotConfigurationError)
    expect(() => getDeepSeekConfig({ DEEPSEEK_API_KEY: "k", DEEPSEEK_BASE_URL: "ftp://bad" })).toThrow(
      ChatbotConfigurationError
    )
    expect(getChatbotRuntimeConfig({ CHATBOT_TIMEOUT_MS: "100", CHATBOT_RATE_LIMIT_MAX: "nan" })).toEqual({
      timeoutMs: DEFAULT_CHATBOT_TIMEOUT_MS,
      rateLimitMax: DEFAULT_CHATBOT_RATE_LIMIT_MAX,
      rateLimitWindowMs: DEFAULT_CHATBOT_RATE_LIMIT_WINDOW_MS,
    })
    expect(getChatbotRateLimitStoreConfig({})).toEqual({ provider: "memory" })
    expect(
      getChatbotRateLimitStoreConfig({
        UPSTASH_REDIS_REST_URL: "https://redis.example.com/",
        UPSTASH_REDIS_REST_TOKEN: "tok-123",
      })
    ).toEqual({ provider: "upstash", url: "https://redis.example.com", token: "tok-123" })
  })

  it("maps error codes to HTTP statuses safely in English and Khmer and sanitizes log text", () => {
    expect(CHAT_ERROR_HTTP_STATUS.INVALID_REQUEST).toBe(400)
    expect(toChatErrorResult(new ChatbotValidationError("bad")).status).toBe(400)
    expect(toChatErrorResult(new ChatbotAuthError()).status).toBe(401)
    expect(toChatErrorResult(new ChatbotNotFoundError()).status).toBe(404)

    const rateLimited = toChatErrorResult(new ChatbotRateLimitError(8.2))
    expect(rateLimited.status).toBe(429)
    expect(rateLimited.headers?.["Retry-After"]).toBe("9")

    const dbErrEn = toChatErrorResult(new ChatbotDatabaseError("SELECT * FROM profiles"), "en")
    expect(dbErrEn.status).toBe(500)
    expect(dbErrEn.body.error.message).not.toMatch(/select|profiles/i)

    const dbErrKm = toChatErrorResult(new ChatbotDatabaseError("internal fail"), "km")
    expect(dbErrKm.status).toBe(500)
    expect(dbErrKm.body.error.message).toMatch(/[\u1780-\u17FF]/)

    const aiErr = toChatErrorResult(new AiError("timeout", "timed out"), "km")
    expect(aiErr.status).toBe(502)
    expect(aiErr.body.error.message).toMatch(/[\u1780-\u17FF]/)

    const sanitized = sanitizeLogMessage("Bearer topsecret sk-abcdef1234 admin@example.com\nINJECT")
    expect(sanitized).not.toContain("topsecret")
    expect(sanitized).not.toContain("sk-abcdef1234")
    expect(sanitized).not.toContain("admin@example.com")
    expect(sanitized).not.toMatch(/[\r\n]/)
  })
})
