import { askDeepSeekJson } from "@/lib/ai/deepseek"
import { buildClassifierPrompt, type ClassifierCatalogItem } from "@/lib/ai/prompts"
import { AiError, type AiMessage, type AiOptions } from "@/lib/ai/types"
import {
  MAX_HISTORY_LENGTH,
  MAX_HISTORY_MESSAGES,
  type QuestionAnalysis,
} from "@/lib/chatbot/types"
import { parseQuestionAnalysisJson, type ChatRequest } from "@/lib/validations/chat-schema"

export const SAFE_UNKNOWN_ANALYSIS: Readonly<QuestionAnalysis> = Object.freeze({
  intent: "UNKNOWN",
  courseNames: [],
  requiresMultipleCourses: false,
})

const MARKDOWN_FENCE_PATTERN = /^```(?:json)?\s*([\s\S]*?)\s*```$/i
const SQL_PAYLOAD_PATTERN =
  /\b(select\b[\s\S]*\bfrom\b|drop\s+table|delete\s+from|insert\s+into|update\s+\w+\s+set|union\s+(?:all\s+)?select|alter\s+table|truncate\s+table)\b/i

/** Unwraps optional markdown code fences around JSON output emitted by the classifier. */
export function extractJsonCandidate(raw: string): string {
  const trimmed = raw.trim()
  const fenced = MARKDOWN_FENCE_PATTERN.exec(trimmed)
  return fenced ? fenced[1].trim() : trimmed
}

/** Rejects raw SQL query/DDL/DML signatures so model output can never masquerade as a query. */
export function containsSqlPayload(text: string): boolean {
  return SQL_PAYLOAD_PATTERN.test(text)
}

/** Strictly parses and sanitizes classifier output, returning null on invalid or SQL payloads. */
export function parseClassifierOutput(raw: string): QuestionAnalysis | null {
  const candidate = extractJsonCandidate(raw)
  if (!candidate || containsSqlPayload(candidate)) return null

  const parsed = parseQuestionAnalysisJson(candidate)
  if (!parsed) return null

  const courseNames = parsed.courseNames.filter((name) => !containsSqlPayload(name))
  if (parsed.intent === "UNKNOWN") {
    return { ...SAFE_UNKNOWN_ANALYSIS }
  }

  const requiresMultipleCourses =
    parsed.intent === "COURSE_COMPARE" && courseNames.length >= 2
      ? true
      : parsed.requiresMultipleCourses

  return {
    intent: parsed.intent,
    courseNames,
    requiresMultipleCourses,
  }
}

/**
 * Keeps only bounded, non-empty `user`/`assistant` turns for follow-up reference resolution.
 * Strips forged roles defensively and never allows history to inject system instructions.
 */
export function sanitizeClassifierHistory(
  history?: ReadonlyArray<{ role: string; content: string }>
): AiMessage[] {
  if (!Array.isArray(history) || history.length === 0) return []
  return history
    .filter(
      (entry): entry is { role: "user" | "assistant"; content: string } =>
        (entry.role === "user" || entry.role === "assistant") &&
        typeof entry.content === "string" &&
        entry.content.trim().length > 0
    )
    .slice(-MAX_HISTORY_MESSAGES)
    .map((entry) => ({
      role: entry.role,
      content: entry.content.trim().slice(0, MAX_HISTORY_LENGTH),
    }))
}

export interface AnalyzeQuestionOptions {
  maxAttempts?: number
  aiOptions?: Omit<AiOptions, "json">
}

/**
 * Asks DeepSeek Flash what the student wants. The validated JSON selects an approved query;
 * it never holds an answer or SQL. Invalid/truncated classifier outputs fall back safely to UNKNOWN.
 */
export async function analyzeQuestion(
  request: ChatRequest,
  courses: ClassifierCatalogItem[],
  pageCourse?: ClassifierCatalogItem,
  options?: AnalyzeQuestionOptions
): Promise<QuestionAnalysis> {
  const messages: AiMessage[] = [
    { role: "system", content: buildClassifierPrompt(courses, pageCourse) },
    ...sanitizeClassifierHistory(request.history),
    { role: "user", content: request.message.trim() },
  ]

  const attempts = Math.min(3, Math.max(1, Math.trunc(options?.maxAttempts ?? 2)))
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      const raw = await askDeepSeekJson(messages, { maxTokens: 300, ...options?.aiOptions })
      const analysis = parseClassifierOutput(raw)
      if (analysis) return analysis
    } catch (err) {
      if (err instanceof AiError && err.reason === "bad_response") {
        continue
      }
      throw err
    }
  }

  return { ...SAFE_UNKNOWN_ANALYSIS }
}
