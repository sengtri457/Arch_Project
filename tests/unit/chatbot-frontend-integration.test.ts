import { readdirSync, readFileSync } from "node:fs"
import path from "node:path"
import { describe, expect, it, vi } from "vitest"
import {
  buildChatPayload,
  NETWORK_ERROR_MESSAGE,
  parseRetryAfterSeconds,
  sendChatRequest,
} from "@/components/chatbot/chat-client"
import { MAX_HISTORY_LENGTH, MAX_HISTORY_MESSAGES, MAX_MESSAGE_LENGTH, type ChatMessage } from "@/lib/chatbot/types"

describe("buildChatPayload", () => {
  it("keeps the latest 6 prior turns, clamps lengths, skips blanks, and attaches pageCourse", () => {
    const thread: ChatMessage[] = [
      { role: "user", content: "old-0" },
      { role: "assistant", content: "old-1" },
      { role: "user", content: "   " },
      { role: "assistant", content: "keep-1" },
      { role: "user", content: "keep-2" },
      { role: "assistant", content: "x".repeat(MAX_HISTORY_LENGTH + 250) },
      { role: "user", content: "keep-4" },
      { role: "assistant", content: "keep-5" },
      { role: "user", content: "keep-6" },
      { role: "user", content: `  ${"m".repeat(MAX_MESSAGE_LENGTH + 100)}  ` },
    ]

    const payload = buildChatPayload(thread, "  d5-masterclass  ")
    expect(payload).not.toBeNull()
    expect(payload?.message.length).toBe(MAX_MESSAGE_LENGTH)
    expect(payload?.pageCourse).toBe("d5-masterclass")
    expect(payload?.history).toHaveLength(MAX_HISTORY_MESSAGES)
    expect(payload?.history?.[0]?.content).toBe("keep-1")
    expect(payload?.history?.[2]?.content.length).toBe(MAX_HISTORY_LENGTH)
    expect(payload?.history?.[5]?.content).toBe("keep-6")
  })

  it("returns null for empty threads or whitespace-only last message", () => {
    expect(buildChatPayload([])).toBeNull()
    expect(buildChatPayload([{ role: "user", content: "   " }])).toBeNull()
  })
})

describe("sendChatRequest", () => {
  it("sends POST /api/chat with JSON and no-store cache and returns verified data", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          success: true,
          data: {
            answer: "D5 Masterclass costs $49.99 USD.",
            intent: "COURSE_PRICE",
            sources: [{ id: "1", title: "D5 Masterclass", url: "/courses/d5-masterclass" }],
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    )

    const result = await sendChatRequest(
      { message: "How much is D5?", history: [], pageCourse: "d5-masterclass" },
      { fetchImpl: fetchMock }
    )

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0] ?? []
    expect(url).toBe("/api/chat")
    expect(init?.method).toBe("POST")
    expect(init?.cache).toBe("no-store")
    expect(new Headers(init?.headers).get("content-type")).toBe("application/json")
    expect(result).toEqual({
      ok: true,
      data: {
        answer: "D5 Masterclass costs $49.99 USD.",
        intent: "COURSE_PRICE",
        sources: [{ id: "1", title: "D5 Masterclass", url: "/courses/d5-masterclass" }],
      },
    })
  })

  it("maps HTTP 400 as non-retryable and preserves server validation message", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          success: false,
          error: { code: "INVALID_REQUEST", message: "Please write a question of 1 to 1,000 characters." },
        }),
        { status: 400 }
      )
    )

    const result = await sendChatRequest({ message: "hi", history: [] }, { fetchImpl: fetchMock })
    expect(result).toEqual({
      ok: false,
      status: 400,
      code: "INVALID_REQUEST",
      message: "Please write a question of 1 to 1,000 characters.",
      retryAfterSeconds: null,
      canRetry: false,
    })
  })

  it("maps HTTP 429 with Retry-After header, message fallback, and safe default", async () => {
    expect(parseRetryAfterSeconds("12")).toBe(12)
    expect(parseRetryAfterSeconds("999")).toBe(300)
    expect(parseRetryAfterSeconds("0")).toBeNull()
    expect(parseRetryAfterSeconds("invalid")).toBeNull()

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: false,
            error: { code: "RATE_LIMITED", message: "Too many questions." },
          }),
          { status: 429, headers: { "Retry-After": "12" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: false,
            error: { code: "RATE_LIMITED", message: "Please wait 9 seconds and try again." },
          }),
          { status: 429 }
        )
      )
      .mockResolvedValueOnce(new Response("rate limited", { status: 429 }))

    const fromHeader = await sendChatRequest({ message: "hi", history: [] }, { fetchImpl: fetchMock })
    expect(fromHeader.ok).toBe(false)
    if (!fromHeader.ok) {
      expect(fromHeader.code).toBe("RATE_LIMITED")
      expect(fromHeader.retryAfterSeconds).toBe(12)
      expect(fromHeader.canRetry).toBe(true)
    }

    const fromMessage = await sendChatRequest({ message: "hi", history: [] }, { fetchImpl: fetchMock })
    if (!fromMessage.ok) expect(fromMessage.retryAfterSeconds).toBe(9)

    const fromDefault = await sendChatRequest({ message: "hi", history: [] }, { fetchImpl: fetchMock })
    if (!fromDefault.ok) expect(fromDefault.retryAfterSeconds).toBe(5)
  })

  it("maps 502, 500 non-JSON, network errors, and AbortError safely", async () => {
    const controller = new AbortController()
    controller.abort()

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: false,
            error: { code: "AI_UNAVAILABLE", message: "Assistant temporarily down." },
          }),
          { status: 502 }
        )
      )
      .mockResolvedValueOnce(new Response("<html>500</html>", { status: 500 }))
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockRejectedValueOnce(Object.assign(new Error("aborted"), { name: "AbortError" }))

    const res502 = await sendChatRequest({ message: "hi", history: [] }, { fetchImpl: fetchMock })
    expect(res502).toMatchObject({ ok: false, status: 502, code: "AI_UNAVAILABLE", canRetry: true })

    const res500 = await sendChatRequest({ message: "hi", history: [] }, { fetchImpl: fetchMock })
    expect(res500).toMatchObject({ ok: false, status: 500, code: "INTERNAL_ERROR", canRetry: true })

    const resNet = await sendChatRequest({ message: "hi", history: [] }, { fetchImpl: fetchMock })
    expect(resNet).toEqual({
      ok: false,
      status: 0,
      code: "NETWORK_ERROR",
      message: NETWORK_ERROR_MESSAGE,
      retryAfterSeconds: null,
      canRetry: true,
    })

    const resAbort = await sendChatRequest(
      { message: "hi", history: [] },
      { fetchImpl: fetchMock, signal: controller.signal }
    )
    expect(resAbort).toMatchObject({ ok: false, code: "NETWORK_ERROR", aborted: true })
  })
})

describe("layout mount and client bundle boundary audit", () => {
  it("mounts ChatWidget alongside ScrollToTopButton and keeps server modules out of components/chatbot", () => {
    const root = process.cwd()
    const layout = readFileSync(path.join(root, "app/layout.tsx"), "utf8")
    expect(layout).toContain("<ScrollToTopButton />")
    expect(layout).toContain("<ChatWidget />")

    const chatbotDir = path.join(root, "components/chatbot")
    const files = readdirSync(chatbotDir)
      .filter((f) => f.endsWith(".ts") || f.endsWith(".tsx"))
      .map((f) => path.join(chatbotDir, f))

    const forbidden = [
      /lib\/ai\//,
      /lib\/chatbot\/course-service/,
      /lib\/chatbot\/chat-service/,
      /lib\/chatbot\/config/,
      /lib\/chatbot\/rate-limiter/,
      /lib\/supabase\/server/,
      /from\s+["']next\/headers["']/,
      /DEEPSEEK_API_KEY/,
      /SUPABASE_SERVICE_ROLE_KEY/,
      /UPSTASH_REDIS_REST_TOKEN/,
      /NEXT_PUBLIC_DEEPSEEK/i,
    ]

    for (const filePath of files) {
      const source = readFileSync(filePath, "utf8")
      const rel = path.relative(root, filePath)
      for (const pattern of forbidden) {
        expect(source, `${rel} matched forbidden pattern ${pattern}`).not.toMatch(pattern)
      }
    }
  })
})
