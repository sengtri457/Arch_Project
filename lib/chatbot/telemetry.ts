import type { AiUsageEvent } from "@/lib/ai/types"
import type { ChatIntent, ChatLanguage } from "@/lib/chatbot/types"

export type ChatFallbackReason =
  | "none"
  | "bad_response"
  | "unsafe_output"
  | "unverified_value"
  | "zero_ai"

export const CHAT_METRIC_STAGES = ["data", "classify", "answer", "complete"] as const
export type ChatMetricStage = (typeof CHAT_METRIC_STAGES)[number]

export interface ChatMetricEvent {
  intent: ChatIntent
  language: ChatLanguage
  stage: ChatMetricStage
  latencyMs: number
  status: number
  promptTokens: number
  completionTokens: number
  totalTokens: number
  aiCalls: number
  fallbackReason: ChatFallbackReason
  sourceCount: number
}

export interface UsageSnapshot {
  promptTokens: number
  completionTokens: number
  totalTokens: number
  aiCalls: number
}

export interface UsageAccumulator {
  onAttempt: () => void
  onUsage: (event: AiUsageEvent) => void
  snapshot: () => UsageSnapshot
}

function safeNonNegativeInt(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0
  return Math.round(value)
}

/**
 * Accumulates count-only token metrics across classifier and answer calls.
 * Never captures prompts, student text, emails, or credentials.
 */
export function createUsageAccumulator(): UsageAccumulator {
  let promptTokens = 0
  let completionTokens = 0
  let totalTokens = 0
  let usageCalls = 0
  let attemptedCalls = 0

  return {
    onAttempt() {
      attemptedCalls += 1
    },
    onUsage(event: AiUsageEvent) {
      promptTokens += safeNonNegativeInt(event.promptTokens)
      completionTokens += safeNonNegativeInt(event.completionTokens)
      totalTokens += safeNonNegativeInt(event.totalTokens)
      usageCalls += 1
    },
    snapshot() {
      return {
        promptTokens,
        completionTokens,
        totalTokens,
        aiCalls: Math.max(usageCalls, attemptedCalls),
      }
    },
  }
}

/**
 * Emits a zero-PII structured JSON metric line suitable for Vercel log aggregation.
 * Suppressed by default under Vitest (`NODE_ENV === "test"`) unless a custom logger is passed.
 */
export function recordChatMetric(
  event: ChatMetricEvent,
  logger?: (line: string) => void
): void {
  const payload: ChatMetricEvent = {
    intent: event.intent,
    language: event.language,
    stage: event.stage,
    latencyMs: safeNonNegativeInt(event.latencyMs),
    status: safeNonNegativeInt(event.status),
    promptTokens: safeNonNegativeInt(event.promptTokens),
    completionTokens: safeNonNegativeInt(event.completionTokens),
    totalTokens: safeNonNegativeInt(event.totalTokens),
    aiCalls: safeNonNegativeInt(event.aiCalls),
    fallbackReason: event.fallbackReason,
    sourceCount: safeNonNegativeInt(event.sourceCount),
  }

  const sink =
    logger ?? (process.env.NODE_ENV === "test" ? undefined : (line: string) => console.info(line))
  if (!sink) return
  sink(`[ChatMetrics] ${JSON.stringify(payload)}`)
}
