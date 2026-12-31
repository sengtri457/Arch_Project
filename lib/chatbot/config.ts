import type { AiProviderConfig } from "@/lib/ai/types"
import { ChatbotConfigurationError } from "@/lib/chatbot/errors"

// Server-only configuration loader. Never reads NEXT_PUBLIC_ AI variables and
// validates lazily at request time so builds succeed even when keys are unset.
export const DEFAULT_DEEPSEEK_BASE_URL = "https://api.deepseek.com"
export const DEFAULT_DEEPSEEK_MODEL = "deepseek-flash"

export const DEFAULT_CHATBOT_TIMEOUT_MS = 15_000
export const MIN_CHATBOT_TIMEOUT_MS = 1_000
export const MAX_CHATBOT_TIMEOUT_MS = 60_000

export const DEFAULT_CHATBOT_RATE_LIMIT_MAX = 10
export const MIN_CHATBOT_RATE_LIMIT_MAX = 1
export const MAX_CHATBOT_RATE_LIMIT_MAX = 1_000

export const DEFAULT_CHATBOT_RATE_LIMIT_WINDOW_MS = 60_000
export const MIN_CHATBOT_RATE_LIMIT_WINDOW_MS = 1_000
export const MAX_CHATBOT_RATE_LIMIT_WINDOW_MS = 3_600_000

export interface ChatbotRuntimeConfig {
  timeoutMs: number
  rateLimitMax: number
  rateLimitWindowMs: number
}

export interface ChatbotConfig extends AiProviderConfig, ChatbotRuntimeConfig {}

export type ChatRateLimitStoreConfig =
  | { provider: "upstash"; url: string; token: string }
  | { provider: "memory" }

type EnvMap = Record<string, string | undefined>

function parsePositiveIntEnv(
  raw: string | undefined,
  fallback: number,
  min: number,
  max: number
): number {
  const trimmed = raw?.trim()
  if (!trimmed || !/^\d+$/.test(trimmed)) return fallback
  const value = Number.parseInt(trimmed, 10)
  if (!Number.isFinite(value) || value < min || value > max) return fallback
  return value
}

function parseDeepSeekBaseUrl(raw: string | undefined): string {
  const candidate = raw?.trim() || DEFAULT_DEEPSEEK_BASE_URL
  let parsed: URL
  try {
    parsed = new URL(candidate)
  } catch {
    throw new ChatbotConfigurationError("Invalid DEEPSEEK_BASE_URL")
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new ChatbotConfigurationError("Invalid DEEPSEEK_BASE_URL protocol")
  }
  return candidate.replace(/\/+$/, "")
}

export function getChatbotRuntimeConfig(env: EnvMap = process.env): ChatbotRuntimeConfig {
  return {
    timeoutMs: parsePositiveIntEnv(
      env.CHATBOT_TIMEOUT_MS,
      DEFAULT_CHATBOT_TIMEOUT_MS,
      MIN_CHATBOT_TIMEOUT_MS,
      MAX_CHATBOT_TIMEOUT_MS
    ),
    rateLimitMax: parsePositiveIntEnv(
      env.CHATBOT_RATE_LIMIT_MAX,
      DEFAULT_CHATBOT_RATE_LIMIT_MAX,
      MIN_CHATBOT_RATE_LIMIT_MAX,
      MAX_CHATBOT_RATE_LIMIT_MAX
    ),
    rateLimitWindowMs: parsePositiveIntEnv(
      env.CHATBOT_RATE_LIMIT_WINDOW_MS,
      DEFAULT_CHATBOT_RATE_LIMIT_WINDOW_MS,
      MIN_CHATBOT_RATE_LIMIT_WINDOW_MS,
      MAX_CHATBOT_RATE_LIMIT_WINDOW_MS
    ),
  }
}

export function getChatbotRateLimitStoreConfig(env: EnvMap = process.env): ChatRateLimitStoreConfig {
  const rawUrl = env.UPSTASH_REDIS_REST_URL?.trim()
  const token = env.UPSTASH_REDIS_REST_TOKEN?.trim()
  if (!rawUrl || !token) return { provider: "memory" }

  try {
    const parsed = new URL(rawUrl)
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return { provider: "memory" }
    }
    return { provider: "upstash", url: rawUrl.replace(/\/+$/, ""), token }
  } catch {
    return { provider: "memory" }
  }
}

export function isDeepSeekConfigured(env: EnvMap = process.env): boolean {
  return Boolean(env.DEEPSEEK_API_KEY?.trim())
}

export function getDeepSeekConfig(env: EnvMap = process.env): AiProviderConfig {
  const apiKey = env.DEEPSEEK_API_KEY?.trim()
  if (!apiKey) {
    throw new ChatbotConfigurationError("DEEPSEEK_API_KEY is not set")
  }
  const baseUrl = parseDeepSeekBaseUrl(env.DEEPSEEK_BASE_URL)
  const model = env.DEEPSEEK_MODEL?.trim() || DEFAULT_DEEPSEEK_MODEL
  const { timeoutMs } = getChatbotRuntimeConfig(env)

  return {
    apiKey,
    baseUrl,
    model,
    timeoutMs,
  }
}

export function getChatbotConfig(env: EnvMap = process.env): ChatbotConfig {
  const runtime = getChatbotRuntimeConfig(env)
  const provider = getDeepSeekConfig(env)
  return {
    ...provider,
    ...runtime,
  }
}
