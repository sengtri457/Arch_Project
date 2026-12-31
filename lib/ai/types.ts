export interface AiMessage {
  role: "system" | "user" | "assistant"
  content: string
}

export interface AiOptions {
  /** Ask for a JSON object. The prompt must also say "JSON" and show an example. */
  json?: boolean
  maxTokens?: number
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
