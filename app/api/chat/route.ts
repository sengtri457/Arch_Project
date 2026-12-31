import { NextResponse } from "next/server"
import { AiError } from "@/lib/ai/types"
import { answerQuestion } from "@/lib/chatbot/chat-service"
import type { ChatErrorCode, ChatResponse } from "@/lib/chatbot/types"
import { getClientIp, rateLimit } from "@/lib/rate-limit"
import { chatRequestSchema, MAX_REQUEST_LENGTH } from "@/lib/validations/chat-schema"

export const dynamic = "force-dynamic"
export const maxDuration = 60

const QUESTIONS_PER_MINUTE = 10

function fail(status: number, code: ChatErrorCode, message: string, headers?: HeadersInit) {
  return NextResponse.json<ChatResponse>({ success: false, error: { code, message } }, { status, headers })
}

export async function POST(request: Request) {
  const limit = rateLimit(`chat:${getClientIp(request)}`, QUESTIONS_PER_MINUTE, 60_000)
  if (!limit.ok) {
    return fail(429, "RATE_LIMITED", `Too many questions. Please wait ${limit.retryAfter} seconds and try again.`, {
      "Retry-After": String(limit.retryAfter),
    })
  }

  if (Number(request.headers.get("content-length") ?? 0) > MAX_REQUEST_LENGTH * 4) {
    return fail(400, "INVALID_REQUEST", "The message is too long.")
  }
  const text = await request.text().catch(() => "")
  if (text.length > MAX_REQUEST_LENGTH) return fail(400, "INVALID_REQUEST", "The message is too long.")

  let body: unknown
  try {
    body = JSON.parse(text)
  } catch {
    return fail(400, "INVALID_REQUEST", "The request is not valid JSON.")
  }
  const parsed = chatRequestSchema.safeParse(body)
  if (!parsed.success) {
    return fail(400, "INVALID_REQUEST", "Please write a question of 1 to 1,000 characters.")
  }

  try {
    return NextResponse.json<ChatResponse>({ success: true, data: await answerQuestion(parsed.data) })
  } catch (err) {
    // Log the reason only. The student's question stays out of the logs.
    if (err instanceof AiError) {
      console.error(`[Chat] AI provider failed (${err.reason}):`, err.message)
      return fail(502, "AI_UNAVAILABLE", "The assistant is not available right now. Please try again in a moment.")
    }
    console.error("[Chat] Failed:", err instanceof Error ? `${err.name}: ${err.message}` : "unknown error")
    return fail(500, "INTERNAL_ERROR", "Something went wrong. Please try again.")
  }
}
