import { NextResponse } from "next/server"
import { answerQuestion } from "@/lib/chatbot/chat-service"
import { ChatbotRateLimitError, toChatErrorResult } from "@/lib/chatbot/errors"
import { checkChatRateLimit } from "@/lib/chatbot/rate-limiter"
import { detectChatLanguage } from "@/lib/chatbot/response-service"
import type { ChatResponse } from "@/lib/chatbot/types"
import {
  parseChatRequestBody,
  validateContentType,
  validateRawRequestSize,
} from "@/lib/validations/chat-schema"

export const dynamic = "force-dynamic"
export const maxDuration = 60

function jsonResponse(body: ChatResponse, status = 200, extraHeaders?: HeadersInit) {
  const headers = new Headers(extraHeaders)
  headers.set("Cache-Control", "no-store")
  headers.set("X-Content-Type-Options", "nosniff")
  headers.set("Referrer-Policy", "no-referrer")
  return NextResponse.json<ChatResponse>(body, { status, headers })
}

export async function POST(request: Request) {
  const limit = await checkChatRateLimit(request)
  if (!limit.ok) {
    const mapped = toChatErrorResult(new ChatbotRateLimitError(limit.retryAfter))
    return jsonResponse(mapped.body, mapped.status, {
      ...mapped.headers,
      "X-RateLimit-Limit": String(limit.limit),
    })
  }

  const contentTypeCheck = validateContentType(request.headers.get("content-type"))
  if (!contentTypeCheck.ok) {
    const mapped = toChatErrorResult(contentTypeCheck.error)
    return jsonResponse(mapped.body, mapped.status, mapped.headers)
  }

  const contentLength = request.headers.get("content-length")
  const headerSizeCheck = validateRawRequestSize("", contentLength)
  if (!headerSizeCheck.ok) {
    const mapped = toChatErrorResult(headerSizeCheck.error)
    return jsonResponse(mapped.body, mapped.status, mapped.headers)
  }

  const rawText = await request.text().catch(() => "")
  const parsed = parseChatRequestBody(rawText, contentLength)
  if (!parsed.ok) {
    const mapped = toChatErrorResult(parsed.error)
    return jsonResponse(mapped.body, mapped.status, mapped.headers)
  }

  const language = detectChatLanguage(parsed.data.message)
  try {
    const data = await answerQuestion(parsed.data)
    return jsonResponse({ success: true, data }, 200)
  } catch (err) {
    // Log the safe reason only. Student messages, secrets, and SQL stay out of logs.
    const mapped = toChatErrorResult(err, language)
    console.error("[Chat]", mapped.logReason)
    return jsonResponse(mapped.body, mapped.status, mapped.headers)
  }
}
