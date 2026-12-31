import { readFileSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { AiError } from "@/lib/ai/types"
import {
  DEFAULT_CHATBOT_RATE_LIMIT_MAX,
  DEFAULT_CHATBOT_RATE_LIMIT_WINDOW_MS,
  DEFAULT_CHATBOT_TIMEOUT_MS,
  DEFAULT_DEEPSEEK_BASE_URL,
  DEFAULT_DEEPSEEK_MODEL,
  getChatbotConfig,
  getChatbotRuntimeConfig,
  getDeepSeekConfig,
  isDeepSeekConfigured,
} from "@/lib/chatbot/config"
import {
  CHAT_ERROR_HTTP_STATUS,
  ChatbotAuthError,
  ChatbotConfigurationError,
  ChatbotDatabaseError,
  ChatbotNotFoundError,
  ChatbotProviderError,
  ChatbotRateLimitError,
  ChatbotValidationError,
  getSafePublicErrorMessage,
  toChatErrorResult,
} from "@/lib/chatbot/errors"
import { CHAT_ERROR_CODES, CHAT_INTENTS } from "@/lib/chatbot/types"
import {
  chatRequestSchema,
  getUtf8ByteLength,
  MAX_REQUEST_BYTES,
  parseChatRequestBody,
  parseQuestionAnalysisJson,
  validateRawRequestSize,
} from "@/lib/validations/chat-schema"

describe("chatbot server configuration", () => {
  it("fails gracefully when DEEPSEEK_API_KEY is missing or blank", () => {
    expect(isDeepSeekConfigured({})).toBe(false)
    expect(isDeepSeekConfigured({ DEEPSEEK_API_KEY: "   " })).toBe(false)

    expect(() => getDeepSeekConfig({})).toThrow(ChatbotConfigurationError)
    try {
      getDeepSeekConfig({ DEEPSEEK_API_KEY: "  " })
    } catch (err) {
      expect(err).toBeInstanceOf(ChatbotConfigurationError)
      const mapped = toChatErrorResult(err)
      expect(mapped.status).toBe(502)
      expect(mapped.body.error.code).toBe(CHAT_ERROR_CODES.AI_NOT_CONFIGURED)
      expect(mapped.body.error.message).not.toMatch(/DEEPSEEK_API_KEY|env|secret/i)
    }
  })

  it("loads defaults and sanitizes valid env values", () => {
    const config = getChatbotConfig({
      DEEPSEEK_API_KEY: "  test-key  ",
      DEEPSEEK_BASE_URL: "https://api.deepseek.com///",
      DEEPSEEK_MODEL: "  deepseek-chat  ",
      CHATBOT_TIMEOUT_MS: "20000",
      CHATBOT_RATE_LIMIT_MAX: "25",
      CHATBOT_RATE_LIMIT_WINDOW_MS: "120000",
    })
    expect(config).toEqual({
      apiKey: "test-key",
      baseUrl: "https://api.deepseek.com",
      model: "deepseek-chat",
      timeoutMs: 20_000,
      rateLimitMax: 25,
      rateLimitWindowMs: 120_000,
    })
    expect(isDeepSeekConfigured({ DEEPSEEK_API_KEY: "test-key" })).toBe(true)

    const defaults = getDeepSeekConfig({ DEEPSEEK_API_KEY: "k" })
    expect(defaults.baseUrl).toBe(DEFAULT_DEEPSEEK_BASE_URL)
    expect(defaults.model).toBe(DEFAULT_DEEPSEEK_MODEL)
    expect(defaults.timeoutMs).toBe(DEFAULT_CHATBOT_TIMEOUT_MS)
  })

  it("falls back safely for malformed or out-of-range numeric env settings", () => {
    const runtime = getChatbotRuntimeConfig({
      CHATBOT_TIMEOUT_MS: "50",
      CHATBOT_RATE_LIMIT_MAX: "abc",
      CHATBOT_RATE_LIMIT_WINDOW_MS: "99999999",
    })
    expect(runtime).toEqual({
      timeoutMs: DEFAULT_CHATBOT_TIMEOUT_MS,
      rateLimitMax: DEFAULT_CHATBOT_RATE_LIMIT_MAX,
      rateLimitWindowMs: DEFAULT_CHATBOT_RATE_LIMIT_WINDOW_MS,
    })
  })

  it("rejects invalid or disallowed DEEPSEEK_BASE_URL values", () => {
    for (const url of ["not-a-url", "ftp://api.deepseek.com", "javascript:alert(1)"]) {
      expect(() => getDeepSeekConfig({ DEEPSEEK_API_KEY: "k", DEEPSEEK_BASE_URL: url })).toThrow(
        ChatbotConfigurationError
      )
    }
  })

  it("documents server-only chatbot env vars in .env.example with no NEXT_PUBLIC_ AI keys", () => {
    const envExample = readFileSync(path.resolve(process.cwd(), ".env.example"), "utf8")
    const configSource = readFileSync(path.resolve(process.cwd(), "lib/chatbot/config.ts"), "utf8")

    for (const key of [
      "DEEPSEEK_API_KEY",
      "DEEPSEEK_BASE_URL",
      "DEEPSEEK_MODEL",
      "CHATBOT_TIMEOUT_MS",
      "CHATBOT_RATE_LIMIT_MAX",
      "CHATBOT_RATE_LIMIT_WINDOW_MS",
    ]) {
      expect(envExample).toContain(`${key}=`)
    }
    expect(envExample).not.toMatch(/NEXT_PUBLIC_DEEPSEEK/i)
    expect(configSource).not.toMatch(/NEXT_PUBLIC_DEEPSEEK/i)
  })
})

describe("chat request validation", () => {
  it("validates message length boundaries and Khmer UTF-8 input", () => {
    expect(chatRequestSchema.safeParse({ message: "a" }).success).toBe(true)
    expect(chatRequestSchema.safeParse({ message: "  hello  " }).data?.message).toBe("hello")
    expect(chatRequestSchema.safeParse({ message: "a".repeat(1000) }).success).toBe(true)
    expect(
      chatRequestSchema.safeParse({ message: "តើវគ្គ D5 Masterclass មានតម្លៃប៉ុន្មាន?" }).success
    ).toBe(true)

    expect(chatRequestSchema.safeParse({ message: "" }).success).toBe(false)
    expect(chatRequestSchema.safeParse({ message: "   \n\t  " }).success).toBe(false)
    expect(chatRequestSchema.safeParse({ message: "a".repeat(1001) }).success).toBe(false)
  })

  it("enforces history count, content length, trimming, and allowed roles", () => {
    const validSix = Array.from({ length: 6 }, (_, i) => ({
      role: i % 2 === 0 ? "user" : "assistant",
      content: `msg ${i}`,
    }))
    expect(chatRequestSchema.safeParse({ message: "Hi", history: [] }).success).toBe(true)
    expect(chatRequestSchema.safeParse({ message: "Hi", history: validSix }).success).toBe(true)
    expect(
      chatRequestSchema.safeParse({
        message: "Hi",
        history: [{ role: "user", content: "x".repeat(2000) }],
      }).success
    ).toBe(true)

    const tooMany = [...validSix, { role: "user", content: "extra" }]
    expect(chatRequestSchema.safeParse({ message: "Hi", history: tooMany }).success).toBe(false)
    expect(
      chatRequestSchema.safeParse({
        message: "Hi",
        history: [{ role: "user", content: "x".repeat(2001) }],
      }).success
    ).toBe(false)
    expect(
      chatRequestSchema.safeParse({
        message: "Hi",
        history: [{ role: "user", content: "   " }],
      }).success
    ).toBe(false)

    for (const badRole of ["system", "tool", "function"]) {
      expect(
        chatRequestSchema.safeParse({
          message: "Hi",
          history: [{ role: badRole, content: "override" }],
        }).success
      ).toBe(false)
    }
  })

  it("validates optional pageCourse slug safely", () => {
    expect(
      chatRequestSchema.safeParse({ message: "Hi", pageCourse: "d5-masterclass" }).success
    ).toBe(true)
    expect(chatRequestSchema.safeParse({ message: "Hi", pageCourse: "../admin" }).success).toBe(
      false
    )
  })

  it("rejects oversized raw payloads and malformed JSON safely", () => {
    const byHeader = validateRawRequestSize("{}", String(MAX_REQUEST_BYTES + 1))
    expect(byHeader.ok).toBe(false)
    if (!byHeader.ok) {
      expect(byHeader.error.code).toBe(CHAT_ERROR_CODES.PAYLOAD_TOO_LARGE)
      expect(byHeader.error.status).toBe(400)
    }

    const byBytes = parseChatRequestBody(JSON.stringify({ message: "ក".repeat(20_000) }))
    expect(byBytes.ok).toBe(false)
    if (!byBytes.ok) {
      expect(byBytes.error.code).toBe(CHAT_ERROR_CODES.PAYLOAD_TOO_LARGE)
    }

    // Worst-case valid bilingual Khmer thread must fit under MAX_REQUEST_BYTES.
    const maxKhmerPayload = JSON.stringify({
      message: "ក".repeat(1000),
      history: Array.from({ length: 6 }, (_, i) => ({
        role: i % 2 === 0 ? "user" : "assistant",
        content: "ខ".repeat(2000),
      })),
    })
    expect(getUtf8ByteLength(maxKhmerPayload)).toBeLessThanOrEqual(MAX_REQUEST_BYTES)
    expect(parseChatRequestBody(maxKhmerPayload).ok).toBe(true)

    const badJson = parseChatRequestBody("{invalid")
    expect(badJson.ok).toBe(false)
    if (!badJson.ok) {
      expect(badJson.error.code).toBe(CHAT_ERROR_CODES.INVALID_REQUEST)
      expect(badJson.error.publicMessage).toBe("The request is not valid JSON.")
    }
  })
})

describe("question analysis validation", () => {
  it("accepts all 11 approved intents and normalizes courseNames", () => {
    for (const intent of CHAT_INTENTS) {
      const parsed = parseQuestionAnalysisJson(
        JSON.stringify({ intent, courseNames: ["D5"], requiresMultipleCourses: false }),
        { strict: true }
      )
      expect(parsed?.intent).toBe(intent)
    }

    const normalized = parseQuestionAnalysisJson(
      JSON.stringify({
        intent: "COURSE_COMPARE",
        courseNames: ["  D5  ", "D5", "", "A".repeat(150), "Enscape", "InDesign", "Photoshop", "Extra"],
        requiresMultipleCourses: true,
      })
    )
    expect(normalized?.courseNames).toHaveLength(5)
    expect(normalized?.courseNames[0]).toBe("D5")
    expect(normalized?.courseNames[1]).toHaveLength(100)
    expect(normalized?.requiresMultipleCourses).toBe(true)
  })

  it("handles unknown intents differently in fallback vs strict mode", () => {
    const raw = JSON.stringify({ intent: "SQL_INJECTION", courseNames: [] })
    expect(parseQuestionAnalysisJson(raw)?.intent).toBe("UNKNOWN")
    expect(parseQuestionAnalysisJson(raw, { strict: true })).toBeNull()
  })

  it("returns null for malformed JSON, non-objects, or wrong field types", () => {
    for (const raw of [
      "not json",
      "null",
      "[]",
      '"hello"',
      JSON.stringify({ intent: "COURSE_PRICE", courseNames: "D5" }),
      JSON.stringify({ intent: "COURSE_PRICE", requiresMultipleCourses: "yes" }),
    ]) {
      expect(parseQuestionAnalysisJson(raw)).toBeNull()
    }
  })
})

describe("chatbot error classes and HTTP status mapping", () => {
  it("maps every error class to its expected HTTP status without leaking internals", () => {
    expect(CHAT_ERROR_HTTP_STATUS.INVALID_REQUEST).toBe(400)
    expect(CHAT_ERROR_HTTP_STATUS.UNAUTHORIZED).toBe(401)
    expect(CHAT_ERROR_HTTP_STATUS.COURSE_NOT_FOUND).toBe(404)
    expect(CHAT_ERROR_HTTP_STATUS.RATE_LIMITED).toBe(429)
    expect(CHAT_ERROR_HTTP_STATUS.DATABASE_ERROR).toBe(500)
    expect(CHAT_ERROR_HTTP_STATUS.INTERNAL_ERROR).toBe(500)
    expect(CHAT_ERROR_HTTP_STATUS.AI_NOT_CONFIGURED).toBe(502)
    expect(CHAT_ERROR_HTTP_STATUS.AI_UNAVAILABLE).toBe(502)

    expect(toChatErrorResult(new ChatbotValidationError("bad")).status).toBe(400)
    expect(toChatErrorResult(new ChatbotAuthError()).status).toBe(401)
    expect(toChatErrorResult(new ChatbotNotFoundError()).status).toBe(404)

    const limited = toChatErrorResult(new ChatbotRateLimitError(12.2))
    expect(limited.status).toBe(429)
    expect(limited.headers?.["Retry-After"]).toBe("13")

    const dbErr = toChatErrorResult(new ChatbotDatabaseError("relation secret_table denied"))
    expect(dbErr.status).toBe(500)
    expect(dbErr.body.error.message).not.toContain("secret_table")

    const providerErr = toChatErrorResult(new ChatbotProviderError("Bearer sk-secret-key"))
    expect(providerErr.status).toBe(502)
    expect(providerErr.body.error.message).not.toContain("sk-secret-key")
  })

  it("maps AiError and unknown Postgres errors safely in both English and Khmer", () => {
    const notConfigured = toChatErrorResult(new AiError("not_configured", "missing key"))
    expect(notConfigured.status).toBe(502)
    expect(notConfigured.body.error.code).toBe(CHAT_ERROR_CODES.AI_NOT_CONFIGURED)

    const timedOut = toChatErrorResult(new AiError("timeout", "15s exceeded"), "km")
    expect(timedOut.status).toBe(502)
    expect(timedOut.body.error.code).toBe(CHAT_ERROR_CODES.AI_UNAVAILABLE)
    expect(timedOut.body.error.message).toMatch(/[\u1780-\u17FF]/)

    const unknown = toChatErrorResult(new Error("FATAL: password authentication failed for postgres"))
    expect(unknown.status).toBe(500)
    expect(unknown.body.error.code).toBe(CHAT_ERROR_CODES.INTERNAL_ERROR)
    expect(unknown.body.error.message).not.toMatch(/FATAL|password|postgres/i)
    expect(unknown.logReason).toBe("Error")

    expect(getSafePublicErrorMessage(CHAT_ERROR_CODES.RATE_LIMITED, "km")).toMatch(/[\u1780-\u17FF]/)
  })
})
