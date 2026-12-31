import {
  AiError,
  type AiCompletionResult,
  type AiMessage,
  type AiOptions,
  type AiUsage,
  type DeepSeekChatCompletionPayload,
} from "@/lib/ai/types"
import { getDeepSeekConfig } from "@/lib/chatbot/config"
import { ChatbotConfigurationError } from "@/lib/chatbot/errors"

// Server only: DEEPSEEK_API_KEY has no NEXT_PUBLIC_ prefix and runtime guard blocks browser use.
export const DEFAULT_MAX_TOKENS = 1_500
export const HARD_MAX_TOKENS = 2_048
export const DEFAULT_JSON_MAX_TOKENS = 300
export const DEFAULT_TEMPERATURE = 0
export const DEFAULT_MAX_RETRIES = 1
export const DEFAULT_RETRY_DELAY_MS = 500

const MIN_TIMEOUT_MS = 1_000
const MAX_TIMEOUT_MS = 60_000

function assertServerRuntime(): void {
  if (typeof window !== "undefined") {
    throw new AiError("not_configured", "DeepSeek client must only run on the server")
  }
}

function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return Math.min(max, Math.max(min, Math.trunc(value)))
}

function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return Math.min(max, Math.max(min, value))
}

function parseUsage(payload: DeepSeekChatCompletionPayload): AiUsage | undefined {
  const usage = payload.usage
  if (!usage) return undefined
  const { prompt_tokens, completion_tokens, total_tokens } = usage
  if (
    typeof prompt_tokens !== "number" ||
    !Number.isFinite(prompt_tokens) ||
    typeof completion_tokens !== "number" ||
    !Number.isFinite(completion_tokens) ||
    typeof total_tokens !== "number" ||
    !Number.isFinite(total_tokens)
  ) {
    return undefined
  }
  return {
    promptTokens: prompt_tokens,
    completionTokens: completion_tokens,
    totalTokens: total_tokens,
  }
}

function loadProviderConfig() {
  try {
    return getDeepSeekConfig()
  } catch (err) {
    if (err instanceof ChatbotConfigurationError) {
      throw new AiError("not_configured", "DeepSeek provider is not configured")
    }
    throw new AiError("not_configured", "DeepSeek provider configuration is invalid")
  }
}

async function callOnce(
  messages: AiMessage[],
  options: AiOptions,
  attempt = 0
): Promise<AiCompletionResult> {
  assertServerRuntime()
  const config = loadProviderConfig()

  if (attempt === 0 && options.onAttempt) {
    try {
      options.onAttempt()
    } catch {
      // Telemetry failures must never break user-facing responses.
    }
  }

  const maxTokens = clampInt(options.maxTokens ?? DEFAULT_MAX_TOKENS, 1, HARD_MAX_TOKENS)
  const temperature = clampNumber(options.temperature ?? DEFAULT_TEMPERATURE, 0, 1)
  const timeoutMs = clampInt(options.timeoutMs ?? config.timeoutMs, MIN_TIMEOUT_MS, MAX_TIMEOUT_MS)
  const disableThinking =
    options.disableThinking ?? process.env.DEEPSEEK_DISABLE_THINKING?.trim().toLowerCase() !== "false"

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  let payload: DeepSeekChatCompletionPayload
  try {
    const res = await fetch(`${config.baseUrl}/chat/completions`, {
      method: "POST",
      cache: "no-store",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: config.model,
        messages,
        ...(disableThinking ? { thinking: { type: "disabled" } } : {}),
        temperature,
        max_tokens: maxTokens,
        ...(options.json ? { response_format: { type: "json_object" } } : {}),
      }),
    })

    if (!res.ok) {
      const errorMessage =
        res.status === 429 ? "DeepSeek rate limit exceeded (429)" : `DeepSeek answered ${res.status}`
      throw new AiError("http", errorMessage, res.status)
    }

    try {
      payload = (await res.json()) as DeepSeekChatCompletionPayload
    } catch {
      throw new AiError("bad_response", "DeepSeek returned invalid JSON")
    }
  } catch (err) {
    if (err instanceof AiError) throw err
    if (
      controller.signal.aborted ||
      (err instanceof Error && (err.name === "AbortError" || err.name === "TimeoutError"))
    ) {
      throw new AiError("timeout", "DeepSeek timed out")
    }
    throw new AiError("network", "DeepSeek could not be reached")
  } finally {
    clearTimeout(timer)
  }

  const choice = payload?.choices?.[0]
  const content = typeof choice?.message?.content === "string" ? choice.message.content.trim() : ""
  const finishReason = choice?.finish_reason ?? null
  if (!content || finishReason !== "stop") {
    throw new AiError(
      "bad_response",
      `Unusable DeepSeek answer (finish_reason: ${finishReason ?? "none"})`
    )
  }

  const usage = parseUsage(payload)
  const model = typeof payload.model === "string" && payload.model ? payload.model : config.model
  if (usage && options.onUsage) {
    try {
      options.onUsage({ ...usage, model })
    } catch {
      // Telemetry failures must never break user-facing responses.
    }
  }

  return { content, finishReason, model, usage }
}

function canRetry(err: unknown): boolean {
  if (!(err instanceof AiError)) return false
  if (err.reason === "network" || err.reason === "bad_response") return true
  return err.reason === "http" && (err.status === 429 || (err.status ?? 0) >= 500)
}

/** Sends a completion request with bounded retry on transient upstream failures. */
export async function createDeepSeekCompletion(
  messages: AiMessage[],
  options: AiOptions = {}
): Promise<AiCompletionResult> {
  const maxRetries = clampInt(options.maxRetries ?? DEFAULT_MAX_RETRIES, 0, 2)
  const retryDelayMs = clampInt(options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS, 0, 5_000)

  let lastError: unknown
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await callOnce(messages, options, attempt)
    } catch (err) {
      lastError = err
      if (attempt >= maxRetries || !canRetry(err)) throw err
      if (retryDelayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, retryDelayMs))
      }
    }
  }
  throw lastError
}

/** Sends one chat request and returns the trimmed completion text. */
export async function askDeepSeek(messages: AiMessage[], options: AiOptions = {}): Promise<string> {
  const result = await createDeepSeekCompletion(messages, options)
  return result.content
}

/** Sends a low-temperature JSON-mode request suitable for structured intent classification. */
export async function askDeepSeekJson(
  messages: AiMessage[],
  options: Omit<AiOptions, "json"> = {}
): Promise<string> {
  return askDeepSeek(messages, {
    maxTokens: DEFAULT_JSON_MAX_TOKENS,
    temperature: 0,
    ...options,
    json: true,
  })
}
