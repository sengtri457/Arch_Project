export type AiRole = "system" | "user" | "assistant"

export interface AiMessage {
  role: AiRole
  content: string
}

export interface AiProviderConfig {
  apiKey: string
  baseUrl: string
  model: string
  timeoutMs: number
}

export interface AiUsage {
  promptTokens: number
  completionTokens: number
  totalTokens: number
}

export interface AiUsageEvent extends AiUsage {
  model: string
}

export interface AiOptions {
  /** Ask for a JSON object. The prompt must also say "JSON" and show an example. */
  json?: boolean
  maxTokens?: number
  temperature?: number
  timeoutMs?: number
  /** Disable reasoning/thinking tokens when supported (defaults to env/true). */
  disableThinking?: boolean
  /** Number of retries for transient failures (default 1, clamped 0..2). */
  maxRetries?: number
  /** Delay between retries in ms (default 500, clamped 0..5000). */
  retryDelayMs?: number
  /** Lightweight attempt hook fired once per logical call right before outbound HTTP fetch. */
  onAttempt?: () => void
  /** Lightweight token-count telemetry hook (counts & model only — never prompts/secrets). */
  onUsage?: (usage: AiUsageEvent) => void
}

export interface AiCompletionResult {
  content: string
  finishReason: string | null
  model?: string
  usage?: AiUsage
}

export interface DeepSeekChatCompletionChoice {
  finish_reason?: string | null
  message?: {
    role?: string
    content?: string | null
  }
}

export interface DeepSeekChatCompletionPayload {
  choices?: DeepSeekChatCompletionChoice[]
  model?: string
  usage?: {
    prompt_tokens?: number
    completion_tokens?: number
    total_tokens?: number
  }
}

export type AiErrorReason = "not_configured" | "timeout" | "network" | "http" | "bad_response"

/** Any failure of the AI provider. The API route turns it into a 502. */
export class AiError extends Error {
  constructor(
    public readonly reason: AiErrorReason,
    message: string,
    public readonly status?: number
  ) {
    super(message)
    this.name = "AiError"
  }
}
