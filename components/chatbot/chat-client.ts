import {
  MAX_HISTORY_LENGTH,
  MAX_HISTORY_MESSAGES,
  MAX_MESSAGE_LENGTH,
  type ChatErrorCode,
  type ChatMessage,
  type ChatRequest,
  type ChatResponse,
  type ChatResponseData,
} from "@/lib/chatbot/types"

export const NETWORK_ERROR_MESSAGE =
  "Could not reach the assistant. Check your connection and try again."

const DEFAULT_RATE_LIMIT_RETRY_SECONDS = 5
const MAX_RETRY_AFTER_SECONDS = 300

export interface ChatApiFailure {
  ok: false
  status: number
  code: ChatErrorCode | "NETWORK_ERROR"
  message: string
  retryAfterSeconds: number | null
  canRetry: boolean
  aborted?: boolean
}

export type ChatApiResult = { ok: true; data: ChatResponseData } | ChatApiFailure

/**
 * Builds a bounded `ChatRequest` payload from the client conversation thread.
 * Keeps the last entry as `message` and at most `MAX_HISTORY_MESSAGES` prior turns.
 */
export function buildChatPayload(
  thread: ReadonlyArray<ChatMessage>,
  pageCourse?: string
): ChatRequest | null {
  if (thread.length === 0) return null

  const last = thread[thread.length - 1]
  const message = last.content.trim().slice(0, MAX_MESSAGE_LENGTH)
  if (!message) return null

  const history: ChatMessage[] = thread
    .slice(0, -1)
    .filter((entry): entry is ChatMessage => entry.role === "user" || entry.role === "assistant")
    .map((entry) => ({
      role: entry.role,
      content: entry.content.trim().slice(0, MAX_HISTORY_LENGTH),
    }))
    .filter((entry) => entry.content.length > 0)
    .slice(-MAX_HISTORY_MESSAGES)

  const slug = pageCourse?.trim()
  return {
    message,
    history,
    ...(slug ? { pageCourse: slug } : {}),
  }
}

export function parseRetryAfterSeconds(headerValue: string | null): number | null {
  if (!headerValue) return null
  const trimmed = headerValue.trim()
  if (!trimmed) return null

  const numeric = Number(trimmed)
  if (!Number.isFinite(numeric) || numeric <= 0) return null
  return Math.min(MAX_RETRY_AFTER_SECONDS, Math.max(1, Math.ceil(numeric)))
}

export function mapChatHttpFailure(
  status: number,
  json: ChatResponse | null,
  retryAfterHeader: string | null
): Omit<ChatApiFailure, "ok" | "aborted"> {
  const serverError = json && !json.success ? json.error : undefined
  const serverCode = serverError?.code
  const serverMessage = serverError?.message?.trim()

  if (status === 429 || serverCode === "RATE_LIMITED") {
    const messageSecondsMatch = serverMessage ? /\b(\d+)\s*seconds?\b/i.exec(serverMessage) : null
    const parsedFromMessage = messageSecondsMatch
      ? parseRetryAfterSeconds(messageSecondsMatch[1])
      : null
    const retryAfterSeconds =
      parseRetryAfterSeconds(retryAfterHeader) ??
      parsedFromMessage ??
      DEFAULT_RATE_LIMIT_RETRY_SECONDS

    return {
      status,
      code: "RATE_LIMITED",
      message:
        serverMessage ||
        `Too many questions. Please wait ${retryAfterSeconds} seconds and try again.`,
      retryAfterSeconds,
      canRetry: true,
    }
  }

  if (status === 400) {
    return {
      status,
      code: serverCode ?? "INVALID_REQUEST",
      message: serverMessage || "Please write a question of 1 to 1,000 characters.",
      retryAfterSeconds: null,
      canRetry: false,
    }
  }

  if (status === 502) {
    return {
      status,
      code: serverCode ?? "AI_UNAVAILABLE",
      message:
        serverMessage || "The assistant is not available right now. Please try again in a moment.",
      retryAfterSeconds: null,
      canRetry: true,
    }
  }

  return {
    status,
    code: serverCode ?? "INTERNAL_ERROR",
    message: serverMessage || "Something went wrong. Please try again.",
    retryAfterSeconds: null,
    canRetry: true,
  }
}

export interface SendChatRequestOptions {
  signal?: AbortSignal
  fetchImpl?: typeof fetch
}

export async function sendChatRequest(
  payload: ChatRequest,
  options: SendChatRequestOptions = {}
): Promise<ChatApiResult> {
  const fetchFn = options.fetchImpl ?? fetch

  try {
    const res = await fetchFn("/api/chat", {
      method: "POST",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      signal: options.signal,
      body: JSON.stringify(payload),
    })

    const json = (await res.json().catch(() => null)) as ChatResponse | null
    if (options.signal?.aborted) {
      return {
        ok: false,
        status: 0,
        code: "NETWORK_ERROR",
        message: NETWORK_ERROR_MESSAGE,
        retryAfterSeconds: null,
        canRetry: true,
        aborted: true,
      }
    }

    if (res.ok && json?.success && json.data) {
      return { ok: true, data: json.data }
    }

    return {
      ok: false,
      ...mapChatHttpFailure(res.status, json, res.headers.get("retry-after")),
    }
  } catch (err) {
    const isAborted =
      Boolean(options.signal?.aborted) || (err instanceof Error && err.name === "AbortError")
    return {
      ok: false,
      status: 0,
      code: "NETWORK_ERROR",
      message: NETWORK_ERROR_MESSAGE,
      retryAfterSeconds: null,
      canRetry: true,
      ...(isAborted ? { aborted: true } : {}),
    }
  }
}
