import { describe, expect, it, vi } from "vitest"
import { createUsageAccumulator, recordChatMetric } from "@/lib/chatbot/telemetry"

describe("chatbot zero-PII telemetry", () => {
  it("accumulates count-only token metrics across calls and clamps invalid numbers", () => {
    const acc = createUsageAccumulator()
    acc.onUsage({ model: "deepseek-flash", promptTokens: 120, completionTokens: 45, totalTokens: 165 })
    acc.onUsage({ model: "deepseek-flash", promptTokens: -5, completionTokens: Number.NaN, totalTokens: 80 })

    expect(acc.snapshot()).toEqual({
      promptTokens: 120,
      completionTokens: 45,
      totalTokens: 245,
      aiCalls: 2,
    })
  })

  it("emits strictly structured numeric/enum JSON with zero PII keys", () => {
    const logger = vi.fn<(line: string) => void>()
    recordChatMetric(
      {
        intent: "COURSE_PRICE",
        language: "km",
        latencyMs: 1420.6,
        status: 200,
        promptTokens: 300,
        completionTokens: 60,
        totalTokens: 360,
        aiCalls: 2,
        fallbackReason: "unverified_value",
        sourceCount: 1,
      },
      logger
    )

    expect(logger).toHaveBeenCalledTimes(1)
    const line = logger.mock.calls[0]?.[0] ?? ""
    expect(line.startsWith("[ChatMetrics] ")).toBe(true)
    const parsed = JSON.parse(line.replace("[ChatMetrics] ", "")) as Record<string, unknown>
    expect(parsed).toEqual({
      intent: "COURSE_PRICE",
      language: "km",
      latencyMs: 1421,
      status: 200,
      promptTokens: 300,
      completionTokens: 60,
      totalTokens: 360,
      aiCalls: 2,
      fallbackReason: "unverified_value",
      sourceCount: 1,
    })
    for (const piiKey of ["message", "answer", "email", "cookie", "token", "apiKey"]) {
      expect(parsed).not.toHaveProperty(piiKey)
    }
  })

  it("records error statuses with zero PII keys", () => {
    const logger = vi.fn<(line: string) => void>()
    recordChatMetric(
      {
        intent: "COURSE_PRICE",
        language: "en",
        latencyMs: 850,
        status: 502,
        promptTokens: 210,
        completionTokens: 0,
        totalTokens: 210,
        aiCalls: 1,
        fallbackReason: "none",
        sourceCount: 0,
      },
      logger
    )

    expect(logger).toHaveBeenCalledTimes(1)
    const line = logger.mock.calls[0]?.[0] ?? ""
    const parsed = JSON.parse(line.replace("[ChatMetrics] ", "")) as Record<string, unknown>
    expect(parsed).toEqual({
      intent: "COURSE_PRICE",
      language: "en",
      latencyMs: 850,
      status: 502,
      promptTokens: 210,
      completionTokens: 0,
      totalTokens: 210,
      aiCalls: 1,
      fallbackReason: "none",
      sourceCount: 0,
    })
    for (const piiKey of ["message", "answer", "email", "cookie", "token", "apiKey"]) {
      expect(parsed).not.toHaveProperty(piiKey)
    }
  })
})
