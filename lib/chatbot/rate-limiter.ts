import { getChatbotRateLimitStoreConfig, getChatbotRuntimeConfig } from "@/lib/chatbot/config"
import { sanitizeLogMessage } from "@/lib/chatbot/errors"
import { rateLimit } from "@/lib/rate-limit"

export const MAX_CLIENT_IP_LENGTH = 64
export const UPSTASH_RATE_LIMIT_TIMEOUT_MS = 2_500

export type ChatRateLimitStoreKind = "memory" | "upstash"

export interface ChatRateLimitResult {
  ok: boolean
  retryAfter: number
  limit: number
  store: ChatRateLimitStoreKind
}

export interface ChatRateLimiter {
  readonly kind: ChatRateLimitStoreKind
  check(key: string, limit: number, windowMs: number): Promise<ChatRateLimitResult>
}

type EnvMap = Record<string, string | undefined>

let warnedServerlessMemoryFallback = false

/** Resets the one-time serverless fallback warning flag (intended for unit tests). */
export function resetRateLimiterWarningsForTests(): void {
  warnedServerlessMemoryFallback = false
}

/**
 * Extracts and sanitizes a client IP key from proxy headers in trust order.
 * Strips non-address characters and bounds length to prevent key injection or bloat.
 */
export function getChatClientIp(request: Request): string {
  const candidates = [
    request.headers.get("x-vercel-forwarded-for"),
    request.headers.get("cf-connecting-ip"),
    request.headers.get("x-forwarded-for"),
    request.headers.get("x-real-ip"),
  ]

  for (const header of candidates) {
    if (!header) continue
    const first = header.split(",")[0]?.trim() ?? ""
    const sanitized = first.replace(/[^a-zA-Z0-9.:_-]/g, "").slice(0, MAX_CLIENT_IP_LENGTH)
    if (sanitized) return sanitized
  }

  return "unknown"
}

/**
 * In-memory per-instance rate limiter suitable for local development and single-instance
 * MVP staging. Does not share state across concurrent serverless instances.
 */
export class InMemoryChatRateLimiter implements ChatRateLimiter {
  readonly kind = "memory" as const
  private readonly env: EnvMap

  constructor(env: EnvMap = process.env) {
    this.env = env
  }

  async check(key: string, limit: number, windowMs: number): Promise<ChatRateLimitResult> {
    if (
      !warnedServerlessMemoryFallback &&
      this.env.VERCEL === "1" &&
      this.env.NODE_ENV === "production"
    ) {
      warnedServerlessMemoryFallback = true
      console.warn(
        "[Chat] Using in-memory rate limiter in serverless production; configure UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN for shared rate limits."
      )
    }

    const result = rateLimit(key, limit, windowMs)
    return {
      ok: result.ok,
      retryAfter: result.retryAfter,
      limit,
      store: "memory",
    }
  }
}

export interface UpstashRestChatRateLimiterOptions {
  url: string
  token: string
  fallback?: ChatRateLimiter
  timeoutMs?: number
}

interface UpstashPipelineEntry {
  result?: unknown
  error?: string
}

/**
 * Shared serverless rate limiter backed by Upstash Redis REST `/pipeline`.
 * Falls back safely to an in-memory limiter if the remote store errors or times out.
 */
export class UpstashRestChatRateLimiter implements ChatRateLimiter {
  readonly kind = "upstash" as const
  private readonly url: string
  private readonly token: string
  private readonly fallback: ChatRateLimiter
  private readonly timeoutMs: number

  constructor(options: UpstashRestChatRateLimiterOptions) {
    this.url = options.url.replace(/\/+$/, "")
    this.token = options.token
    this.fallback = options.fallback ?? new InMemoryChatRateLimiter()
    this.timeoutMs = options.timeoutMs ?? UPSTASH_RATE_LIMIT_TIMEOUT_MS
  }

  async check(key: string, limit: number, windowMs: number): Promise<ChatRateLimitResult> {
    const fallbackRetry = Math.max(1, Math.ceil(windowMs / 1000))

    try {
      const response = await fetch(`${this.url}/pipeline`, {
        method: "POST",
        cache: "no-store",
        signal: AbortSignal.timeout(this.timeoutMs),
        headers: {
          Authorization: `Bearer ${this.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify([
          ["INCR", key],
          ["PEXPIRE", key, String(windowMs), "NX"],
          ["PTTL", key],
        ]),
      })

      if (!response.ok) {
        throw new Error(`Upstash REST returned status ${response.status}`)
      }

      const payload: unknown = await response.json()
      if (!Array.isArray(payload) || payload.length < 3) {
        throw new Error("Unexpected Upstash pipeline response")
      }

      const first = payload[0] as UpstashPipelineEntry | undefined
      const third = payload[2] as UpstashPipelineEntry | undefined
      const count = Number(first?.result)
      if (!Number.isFinite(count) || count < 1) {
        throw new Error("Invalid Upstash INCR result")
      }

      const pttl = Number(third?.result)
      if (count > limit) {
        const retryAfter =
          Number.isFinite(pttl) && pttl > 0 ? Math.max(1, Math.ceil(pttl / 1000)) : fallbackRetry
        return { ok: false, retryAfter, limit, store: "upstash" }
      }

      return { ok: true, retryAfter: 0, limit, store: "upstash" }
    } catch (err) {
      const safeReason = sanitizeLogMessage(err instanceof Error ? err.message : "unknown error")
      console.warn(
        "[Chat] Shared rate-limit store unavailable; falling back to in-memory limiter:",
        safeReason
      )
      return this.fallback.check(key, limit, windowMs)
    }
  }
}

export function createChatRateLimiter(env: EnvMap = process.env): ChatRateLimiter {
  const storeConfig = getChatbotRateLimitStoreConfig(env)
  const fallback = new InMemoryChatRateLimiter(env)

  if (storeConfig.provider === "upstash") {
    return new UpstashRestChatRateLimiter({
      url: storeConfig.url,
      token: storeConfig.token,
      fallback,
    })
  }

  return fallback
}

export async function checkChatRateLimit(
  request: Request,
  env: EnvMap = process.env
): Promise<ChatRateLimitResult> {
  const { rateLimitMax, rateLimitWindowMs } = getChatbotRuntimeConfig(env)
  const limiter = createChatRateLimiter(env)
  return limiter.check(`chat:${getChatClientIp(request)}`, rateLimitMax, rateLimitWindowMs)
}
