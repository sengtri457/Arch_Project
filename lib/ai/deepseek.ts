import { AiError, type AiMessage, type AiOptions } from "@/lib/ai/types"

// Server only: DEEPSEEK_API_KEY has no NEXT_PUBLIC_ prefix, so it never reaches the browser.
const TIMEOUT_MS = 15_000
const RETRY_DELAY_MS = 500

async function callOnce(messages: AiMessage[], options: AiOptions): Promise<string> {
  const apiKey = process.env.DEEPSEEK_API_KEY?.trim()
  if (!apiKey) throw new AiError("not_configured", "DEEPSEEK_API_KEY is not set")
  const baseUrl = (process.env.DEEPSEEK_BASE_URL?.trim() || "https://api.deepseek.com").replace(/\/+$/, "")

  let json: any
  try {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: process.env.DEEPSEEK_MODEL?.trim() || "deepseek-flash",
        messages,
        // Thinking is on by default. It is slower, costs more and is not needed here.
        thinking: { type: "disabled" },
        temperature: 0,
        max_tokens: options.maxTokens ?? 1500,
        ...(options.json && { response_format: { type: "json_object" } }),
      }),
    })
    if (!res.ok) throw new AiError("http", `DeepSeek answered ${res.status}`, res.status)
    json = await res.json()
  } catch (err) {
    if (err instanceof AiError) throw err
    if (err instanceof Error && err.name === "TimeoutError") throw new AiError("timeout", "DeepSeek timed out")
    throw new AiError("network", "DeepSeek could not be reached")
  }

  const choice = json?.choices?.[0]
  const content = typeof choice?.message?.content === "string" ? choice.message.content.trim() : ""
  if (!content || choice.finish_reason !== "stop") {
    throw new AiError("bad_response", `Unusable DeepSeek answer (finish_reason: ${choice?.finish_reason ?? "none"})`)
  }
  return content
}

function canRetry(err: unknown): boolean {
  if (!(err instanceof AiError)) return false
  if (err.reason === "network" || err.reason === "bad_response") return true
  return err.reason === "http" && (err.status === 429 || (err.status ?? 0) >= 500)
}

/** Sends one chat request. Retries once when the failure is likely to be short-lived. */
export async function askDeepSeek(messages: AiMessage[], options: AiOptions = {}): Promise<string> {
  try {
    return await callOnce(messages, options)
  } catch (err) {
    if (!canRetry(err)) throw err
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS))
    return callOnce(messages, options)
  }
}
