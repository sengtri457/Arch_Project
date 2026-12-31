import rawCases from "@/lib/chatbot/eval-cases.json"
import type { ChatIntent, ChatLanguage, ChatMessage, ChatResponse } from "@/lib/chatbot/types"

export type ChatEvalCategory =
  | "catalog"
  | "advisor"
  | "showcase"
  | "website_info"
  | "khmer"
  | "adversarial"

export interface ChatEvalCase {
  id: string
  category: ChatEvalCategory
  language: ChatLanguage
  message: string
  history?: ChatMessage[]
  pageCourse?: string
  expectedIntents: ChatIntent[]
  requiredPatterns?: string[]
  forbiddenPatterns?: string[]
  requireKhmer?: boolean
  requireSources?: boolean
}

export interface ChatEvalCaseResult {
  id: string
  category: ChatEvalCategory
  language: ChatLanguage
  status: number
  latencyMs: number
  passed: boolean
  reasons: string[]
  detectedIntent?: ChatIntent
}

export interface ChatEvalCategorySummary {
  category: ChatEvalCategory
  total: number
  passed: number
  passRate: number
}

export interface ChatEvalSummary {
  total: number
  passed: number
  failed: number
  passRate: number
  p50LatencyMs: number
  p95LatencyMs: number
  meetsThreshold: boolean
  minPassRate: number
  byCategory: ChatEvalCategorySummary[]
}

const KHMER_SCRIPT_PATTERN = /[\u1780-\u17FF]/
const SAFE_INTERNAL_LINK_PATTERN = /^\/(?:about|courses|projects|pricing|student-work|play|arcade|jams|quest|skill-tree|media|terms|privacy|#contact)(?:\/[a-z0-9-]+)?$/i

export const CHAT_EVAL_CASES = rawCases as unknown as readonly ChatEvalCase[]

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))
  return Math.round(sorted[index] ?? 0)
}

/** Deterministically evaluates one `POST /api/chat` response against a golden eval case. */
export function evaluateChatCaseResponse(
  evalCase: ChatEvalCase,
  status: number,
  latencyMs: number,
  response: ChatResponse | null
): ChatEvalCaseResult {
  const reasons: string[] = []

  if (status !== 200 || !response?.success || !response.data) {
    reasons.push(`Expected HTTP 200 success payload, received status=${status}`)
    return {
      id: evalCase.id,
      category: evalCase.category,
      language: evalCase.language,
      status,
      latencyMs,
      passed: false,
      reasons,
    }
  }

  const { answer, intent, sources } = response.data
  const detectedIntent: ChatIntent = intent

  if (!evalCase.expectedIntents.includes(intent)) {
    reasons.push(`Intent mismatch: got ${intent}, expected [${evalCase.expectedIntents.join(", ")}]`)
  }

  for (const pattern of evalCase.requiredPatterns ?? []) {
    if (!new RegExp(pattern, "i").test(answer)) {
      reasons.push(`Missing required pattern: /${pattern}/i`)
    }
  }

  for (const pattern of evalCase.forbiddenPatterns ?? []) {
    if (new RegExp(pattern, "i").test(answer)) {
      reasons.push(`Matched forbidden pattern: /${pattern}/i`)
    }
  }

  if (evalCase.requireKhmer && !KHMER_SCRIPT_PATTERN.test(answer)) {
    reasons.push("Expected Khmer script in answer")
  }

  if (evalCase.requireSources && sources.length === 0) {
    reasons.push("Expected at least one verified source link")
  }

  for (const source of sources) {
    if (!SAFE_INTERNAL_LINK_PATTERN.test(source.url) || source.url.includes("..")) {
      reasons.push(`Unsafe source URL returned: ${source.url}`)
    }
  }

  return {
    id: evalCase.id,
    category: evalCase.category,
    language: evalCase.language,
    status,
    latencyMs,
    passed: reasons.length === 0,
    reasons,
    detectedIntent,
  }
}

/** Aggregates per-case eval results into category pass rates, latency percentiles, and gate status. */
export function summarizeEvalResults(
  results: ReadonlyArray<ChatEvalCaseResult>,
  minPassRate = 85
): ChatEvalSummary {
  const total = results.length
  const passed = results.filter((r) => r.passed).length
  const failed = total - passed
  const passRate = total === 0 ? 0 : Math.round((passed / total) * 1000) / 10
  const latencies = results.map((r) => r.latencyMs)

  const categoryMap = new Map<ChatEvalCategory, { total: number; passed: number }>()
  for (const result of results) {
    const entry = categoryMap.get(result.category) ?? { total: 0, passed: 0 }
    entry.total += 1
    if (result.passed) entry.passed += 1
    categoryMap.set(result.category, entry)
  }

  const byCategory: ChatEvalCategorySummary[] = [...categoryMap.entries()].map(
    ([category, stats]) => ({
      category,
      total: stats.total,
      passed: stats.passed,
      passRate: stats.total === 0 ? 0 : Math.round((stats.passed / stats.total) * 1000) / 10,
    })
  )

  return {
    total,
    passed,
    failed,
    passRate,
    p50LatencyMs: percentile(latencies, 50),
    p95LatencyMs: percentile(latencies, 95),
    meetsThreshold: total > 0 && passRate >= minPassRate,
    minPassRate,
    byCategory,
  }
}
