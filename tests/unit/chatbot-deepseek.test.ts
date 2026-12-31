import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  askDeepSeek,
  askDeepSeekJson,
  createDeepSeekCompletion,
  DEFAULT_JSON_MAX_TOKENS,
  HARD_MAX_TOKENS,
} from "@/lib/ai/deepseek"
import { AiError, type AiUsageEvent } from "@/lib/ai/types"
import { toChatErrorResult } from "@/lib/chatbot/errors"

const SECRET_KEY = "sk-super-secret-test-key"

const okResponse = (
  content: string,
  extra: { finish_reason?: string; model?: string; usage?: Record<string, number> } = {}
) =>
  new Response(
    JSON.stringify({
      model: extra.model ?? "deepseek-flash",
      choices: [{ finish_reason: extra.finish_reason ?? "stop", message: { content } }],
      ...(extra.usage ? { usage: extra.usage } : {}),
    }),
    { status: 200, headers: { "Content-Type": "application/json" } }
  )

const mockFetch = vi.fn<typeof fetch>()

beforeEach(() => {
  mockFetch.mockReset()
  vi.stubGlobal("fetch", mockFetch)
  vi.stubEnv("DEEPSEEK_API_KEY", SECRET_KEY)
  vi.stubEnv("DEEPSEEK_BASE_URL", "https://api.deepseek.com/")
  vi.stubEnv("DEEPSEEK_MODEL", "deepseek-flash")
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe("DeepSeek Flash server client", () => {
  it("sends clamped text requests and emits token usage counts only", async () => {
    const usageEvents: AiUsageEvent[] = []
    mockFetch.mockResolvedValueOnce(
      okResponse("  D5 Masterclass costs $49.99 USD.  ", {
        model: "deepseek-flash-v1",
        usage: { prompt_tokens: 120, completion_tokens: 18, total_tokens: 138 },
      })
    )

    const result = await createDeepSeekCompletion(
      [{ role: "user", content: "How much is D5?" }],
      {
        maxTokens: 99_999,
        temperature: 5,
        onUsage: (event) => usageEvents.push(event),
      }
    )

    expect(result).toEqual({
      content: "D5 Masterclass costs $49.99 USD.",
      finishReason: "stop",
      model: "deepseek-flash-v1",
      usage: { promptTokens: 120, completionTokens: 18, totalTokens: 138 },
    })
    expect(usageEvents).toEqual([
      { model: "deepseek-flash-v1", promptTokens: 120, completionTokens: 18, totalTokens: 138 },
    ])

    const [url, init] = mockFetch.mock.calls[0]
    expect(url).toBe("https://api.deepseek.com/chat/completions")
    expect(init?.cache).toBe("no-store")
    expect((init?.headers as Record<string, string>).Authorization).toBe(`Bearer ${SECRET_KEY}`)

    const body = JSON.parse(String(init?.body))
    expect(body.model).toBe("deepseek-flash")
    expect(body.max_tokens).toBe(HARD_MAX_TOKENS)
    expect(body.temperature).toBe(1)
    expect(body.thinking).toEqual({ type: "disabled" })
  })

  it("supports JSON mode and respects disableThinking toggles", async () => {
    mockFetch.mockResolvedValueOnce(okResponse('{"intent":"COURSE_PRICE","courseNames":["D5"]}'))
    const text = await askDeepSeekJson([{ role: "user", content: "D5 price?" }], {
      disableThinking: false,
    })
    expect(text).toContain("COURSE_PRICE")
    const body1 = JSON.parse(String(mockFetch.mock.calls[0][1]?.body))
    expect(body1.response_format).toEqual({ type: "json_object" })
    expect(body1.max_tokens).toBe(DEFAULT_JSON_MAX_TOKENS)
    expect(body1.temperature).toBe(0)
    expect(body1).not.toHaveProperty("thinking")

    vi.stubEnv("DEEPSEEK_DISABLE_THINKING", "false")
    mockFetch.mockResolvedValueOnce(okResponse("ok"))
    await askDeepSeek([{ role: "user", content: "hi" }])
    const body2 = JSON.parse(String(mockFetch.mock.calls[1][1]?.body))
    expect(body2).not.toHaveProperty("thinking")
  })

  it("aborts timed-out requests without retrying", async () => {
    vi.useFakeTimers()
    mockFetch.mockImplementationOnce((_url, init) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          const abortErr = new Error("Aborted")
          abortErr.name = "AbortError"
          reject(abortErr)
        })
      })
    })

    const promise = askDeepSeek([{ role: "user", content: "slow" }], { timeoutMs: 1_000 })
    const assertion = expect(promise).rejects.toMatchObject({
      name: "AiError",
      reason: "timeout",
    })
    await vi.advanceTimersByTimeAsync(1_000)
    await assertion
    expect(mockFetch).toHaveBeenCalledTimes(1)
  })

  it("retries transient HTTP 429 and 500 errors and maps unrecovered failures cleanly", async () => {
    mockFetch
      .mockResolvedValueOnce(new Response(`rate limited ${SECRET_KEY}`, { status: 429 }))
      .mockResolvedValueOnce(okResponse("Recovered!"))

    expect(
      await askDeepSeek([{ role: "user", content: "hi" }], { maxRetries: 1, retryDelayMs: 0 })
    ).toBe("Recovered!")
    expect(mockFetch).toHaveBeenCalledTimes(2)

    mockFetch
      .mockResolvedValueOnce(new Response("down", { status: 500 }))
      .mockResolvedValueOnce(new Response(`still down ${SECRET_KEY}`, { status: 500 }))

    try {
      await askDeepSeek([{ role: "user", content: "hi" }], { maxRetries: 1, retryDelayMs: 0 })
      expect.unreachable("Should have thrown AiError")
    } catch (err) {
      expect(err).toBeInstanceOf(AiError)
      expect((err as AiError).reason).toBe("http")
      expect((err as AiError).status).toBe(500)
      expect((err as Error).message).not.toContain(SECRET_KEY)
      const mapped = toChatErrorResult(err)
      expect(mapped.status).toBe(502)
      expect(mapped.body.error.code).toBe("AI_UNAVAILABLE")
    }
  })

  it("fails immediately on HTTP 401 without retrying or leaking API key", async () => {
    mockFetch.mockResolvedValueOnce(new Response(`Invalid key: ${SECRET_KEY}`, { status: 401 }))

    try {
      await askDeepSeek([{ role: "user", content: "hi" }], { retryDelayMs: 0 })
      expect.unreachable("Should have thrown AiError")
    } catch (err) {
      expect(err).toBeInstanceOf(AiError)
      expect((err as AiError).status).toBe(401)
      expect((err as Error).message).not.toContain(SECRET_KEY)
      expect(mockFetch).toHaveBeenCalledTimes(1)
    }
  })

  it("handles network errors, invalid JSON, empty content, and truncated responses", async () => {
    mockFetch.mockRejectedValueOnce(new Error(`connect ECONNREFUSED ${SECRET_KEY}`))
    await expect(
      askDeepSeek([{ role: "user", content: "hi" }], { maxRetries: 0 })
    ).rejects.toMatchObject({ reason: "network" })

    mockFetch.mockResolvedValueOnce(new Response("not-json", { status: 200 }))
    await expect(
      askDeepSeek([{ role: "user", content: "hi" }], { maxRetries: 0 })
    ).rejects.toMatchObject({ reason: "bad_response" })

    mockFetch.mockResolvedValueOnce(okResponse("   "))
    await expect(
      askDeepSeek([{ role: "user", content: "hi" }], { maxRetries: 0 })
    ).rejects.toMatchObject({ reason: "bad_response" })

    mockFetch.mockResolvedValueOnce(okResponse("partial", { finish_reason: "length" }))
    await expect(
      askDeepSeek([{ role: "user", content: "hi" }], { maxRetries: 0 })
    ).rejects.toMatchObject({ reason: "bad_response" })
  })

  it("rejects missing API key and browser runtime without calling fetch", async () => {
    vi.stubEnv("DEEPSEEK_API_KEY", "")
    try {
      await askDeepSeek([{ role: "user", content: "hi" }])
      expect.unreachable("Should have thrown AiError")
    } catch (err) {
      expect(err).toBeInstanceOf(AiError)
      expect((err as AiError).reason).toBe("not_configured")
      expect((err as Error).message).not.toContain("DEEPSEEK_API_KEY")
      expect(mockFetch).not.toHaveBeenCalled()
    }

    vi.stubEnv("DEEPSEEK_API_KEY", SECRET_KEY)
    vi.stubGlobal("window", {})
    await expect(askDeepSeek([{ role: "user", content: "hi" }])).rejects.toMatchObject({
      reason: "not_configured",
    })
    expect(mockFetch).not.toHaveBeenCalled()
  })
})
