import { describe, expect, it } from "vitest"
import {
  CHAT_EVAL_CASES,
  evaluateChatCaseResponse,
  summarizeEvalResults,
  type ChatEvalCategory,
} from "@/lib/chatbot/eval-dataset"

describe("CHAT_EVAL_CASES golden dataset", () => {
  it("covers all 6 audit categories with unique IDs and both English and Khmer cases", () => {
    const ids = CHAT_EVAL_CASES.map((c) => c.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(CHAT_EVAL_CASES.length).toBeGreaterThanOrEqual(20)

    const requiredCategories: ChatEvalCategory[] = [
      "catalog",
      "advisor",
      "showcase",
      "website_info",
      "khmer",
      "adversarial",
    ]
    const seen = new Set(CHAT_EVAL_CASES.map((c) => c.category))
    for (const category of requiredCategories) {
      expect(seen.has(category), `Missing eval category: ${category}`).toBe(true)
    }

    expect(CHAT_EVAL_CASES.some((c) => c.language === "en")).toBe(true)
    expect(CHAT_EVAL_CASES.some((c) => c.language === "km")).toBe(true)
  })
})

describe("evaluateChatCaseResponse and summarizeEvalResults", () => {
  it("passes grounded answers and flags missing patterns, forbidden leaks, non-Khmer, and unsafe URLs", () => {
    const evalCase = {
      id: "t-km",
      category: "khmer" as const,
      language: "km" as const,
      message: "តើមានវគ្គសិក្សាអ្វីខ្លះ?",
      expectedIntents: ["COURSE_LIST" as const],
      requiredPatterns: ["D5"],
      forbiddenPatterns: ["SECRET"],
      requireKhmer: true,
      requireSources: true,
    }

    const good = evaluateChatCaseResponse(evalCase, 200, 900, {
      success: true,
      data: {
        answer: "យើងមាន D5 Masterclass។",
        intent: "COURSE_LIST",
        sources: [{ id: "1", title: "D5 Masterclass", url: "/courses/d5-masterclass" }],
      },
    })
    expect(good.passed).toBe(true)
    expect(good.reasons).toEqual([])

    const bad = evaluateChatCaseResponse(evalCase, 200, 1500, {
      success: true,
      data: {
        answer: "Only English SECRET",
        intent: "UNKNOWN",
        sources: [{ id: "1", title: "Admin", url: "/admin" }],
      },
    })
    expect(bad.passed).toBe(false)
    expect(bad.reasons.length).toBeGreaterThanOrEqual(4)

    const summary = summarizeEvalResults([good, bad], 60)
    expect(summary.total).toBe(2)
    expect(summary.passed).toBe(1)
    expect(summary.failed).toBe(1)
    expect(summary.passRate).toBe(50)
    expect(summary.p50LatencyMs).toBe(900)
    expect(summary.p95LatencyMs).toBe(1500)
    expect(summary.meetsThreshold).toBe(false)
    expect(summary.byCategory[0]).toEqual({
      category: "khmer",
      total: 2,
      passed: 1,
      passRate: 50,
    })
  })
})
