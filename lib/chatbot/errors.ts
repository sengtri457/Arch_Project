import { AiError } from "@/lib/ai/types"
import {
  CHAT_ERROR_CODES,
  type ChatErrorCode,
  type ChatErrorResponse,
  type ChatLanguage,
} from "@/lib/chatbot/types"

export type ChatbotHttpStatus = 400 | 401 | 404 | 429 | 500 | 502

export const CHAT_ERROR_HTTP_STATUS: Record<ChatErrorCode, ChatbotHttpStatus> = {
  INVALID_REQUEST: 400,
  PAYLOAD_TOO_LARGE: 400,
  UNSUPPORTED_MEDIA_TYPE: 400,
  UNAUTHORIZED: 401,
  COURSE_NOT_FOUND: 404,
  RATE_LIMITED: 429,
  DATABASE_ERROR: 500,
  INTERNAL_ERROR: 500,
  AI_NOT_CONFIGURED: 502,
  AI_UNAVAILABLE: 502,
}

const PUBLIC_ERROR_MESSAGES: Record<ChatLanguage, Record<ChatErrorCode, string>> = {
  en: {
    INVALID_REQUEST: "Please write a question of 1 to 1,000 characters.",
    PAYLOAD_TOO_LARGE: "The message is too long.",
    UNSUPPORTED_MEDIA_TYPE: "Requests must use application/json.",
    UNAUTHORIZED: "Please sign in to use the assistant.",
    COURSE_NOT_FOUND: "I could not find that course on Archtipsbox.",
    RATE_LIMITED: "Too many questions. Please wait a moment and try again.",
    AI_NOT_CONFIGURED: "The assistant is not available right now. Please try again in a moment.",
    AI_UNAVAILABLE: "The assistant is not available right now. Please try again in a moment.",
    DATABASE_ERROR: "Course information could not be loaded right now. Please try again.",
    INTERNAL_ERROR: "Something went wrong. Please try again.",
  },
  km: {
    INVALID_REQUEST: "សូមសរសេរសំណួរចន្លោះពី ១ ដល់ ១,០០០ តួអក្សរ។",
    PAYLOAD_TOO_LARGE: "សាររបស់អ្នកវែងពេក។",
    UNSUPPORTED_MEDIA_TYPE: "សំណើត្រូវតែប្រើទម្រង់ application/json។",
    UNAUTHORIZED: "សូមចូលគណនីជាមុនដើម្បីប្រើជំនួយការ។",
    COURSE_NOT_FOUND: "ខ្ញុំរកមិនឃើញវគ្គសិក្សានោះនៅលើ Archtipsbox ទេ។",
    RATE_LIMITED: "សំណួរច្រើនពេក។ សូមរង់ចាំបន្តិចហើយព្យាយាមម្ដងទៀត។",
    AI_NOT_CONFIGURED: "ជំនួយការមិនទាន់ដំណើរការទេនៅពេលនេះ។ សូមព្យាយាមម្ដងទៀតនៅពេលក្រោយ។",
    AI_UNAVAILABLE: "ជំនួយការមិនទាន់ដំណើរការទេនៅពេលនេះ។ សូមព្យាយាមម្ដងទៀតនៅពេលក្រោយ។",
    DATABASE_ERROR: "មិនអាចទាញយកព័ត៌មានវគ្គសិក្សាបានទេនៅពេលនេះ។ សូមព្យាយាមម្ដងទៀត។",
    INTERNAL_ERROR: "មានបញ្ហាមួយបានកើតឡើង។ សូមព្យាយាមម្ដងទៀត។",
  },
}

/**
 * Strips control characters (preventing CR/LF log forging) and redacts secrets,
 * bearer tokens, JWTs, API keys, emails, and cookie/auth values before logging.
 */
export function sanitizeLogMessage(raw: string, maxLength = 160): string {
  const safeLimit = Math.max(1, Math.trunc(maxLength))
  const sanitized = raw
    .replace(/[\u0000-\u001F\u007F]+/g, " ")
    .replace(/Bearer\s+[A-Za-z0-9._~+/-]+=*/gi, "Bearer [REDACTED]")
    .replace(/\bsk-[A-Za-z0-9_-]{6,}\b/gi, "[REDACTED_KEY]")
    .replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}(?:\.[A-Za-z0-9_-]*)?\b/gi, "[REDACTED_JWT]")
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[REDACTED_EMAIL]")
    .replace(
      /\b(cookie|set-cookie|authorization|api[_-]?key|access[_-]?token|refresh[_-]?token|password|secret)\s*[:=]\s*[^\s;,]+/gi,
      "$1=[REDACTED]"
    )
    .replace(/\s+/g, " ")
    .trim()

  if (!sanitized) return "unknown error"
  return sanitized.length <= safeLimit ? sanitized : `${sanitized.slice(0, safeLimit - 3)}...`
}

/** Returns a safe, user-facing message that never leaks secrets, SQL, or stack traces. */
export function getSafePublicErrorMessage(
  code: ChatErrorCode,
  language: ChatLanguage = "en"
): string {
  return PUBLIC_ERROR_MESSAGES[language][code]
}

export class ChatbotError extends Error {
  readonly code: ChatErrorCode
  readonly status: ChatbotHttpStatus
  readonly publicMessage: string
  readonly retryAfter?: number

  constructor(
    code: ChatErrorCode,
    message: string,
    options?: { publicMessage?: string; retryAfter?: number }
  ) {
    super(message)
    this.name = "ChatbotError"
    this.code = code
    this.status = CHAT_ERROR_HTTP_STATUS[code]
    this.publicMessage = options?.publicMessage ?? getSafePublicErrorMessage(code)
    this.retryAfter = options?.retryAfter
  }
}

export type ValidationErrorCode =
  | typeof CHAT_ERROR_CODES.INVALID_REQUEST
  | typeof CHAT_ERROR_CODES.PAYLOAD_TOO_LARGE
  | typeof CHAT_ERROR_CODES.UNSUPPORTED_MEDIA_TYPE

export class ChatbotValidationError extends ChatbotError {
  constructor(
    message: string,
    code: ValidationErrorCode = CHAT_ERROR_CODES.INVALID_REQUEST,
    publicMessage?: string
  ) {
    super(code, message, { publicMessage })
    this.name = "ChatbotValidationError"
  }
}

export class ChatbotAuthError extends ChatbotError {
  constructor(message = "Authentication required", publicMessage?: string) {
    super(CHAT_ERROR_CODES.UNAUTHORIZED, message, { publicMessage })
    this.name = "ChatbotAuthError"
  }
}

export class ChatbotNotFoundError extends ChatbotError {
  constructor(message = "Course not found", publicMessage?: string) {
    super(CHAT_ERROR_CODES.COURSE_NOT_FOUND, message, { publicMessage })
    this.name = "ChatbotNotFoundError"
  }
}

export class ChatbotRateLimitError extends ChatbotError {
  constructor(retryAfter: number, publicMessage?: string) {
    const safeRetry = Math.max(1, Math.ceil(retryAfter))
    super(CHAT_ERROR_CODES.RATE_LIMITED, `Rate limit exceeded (retry after ${safeRetry}s)`, {
      retryAfter: safeRetry,
      publicMessage:
        publicMessage ??
        `Too many questions. Please wait ${safeRetry} seconds and try again.`,
    })
    this.name = "ChatbotRateLimitError"
  }
}

export class ChatbotConfigurationError extends ChatbotError {
  constructor(message: string) {
    super(CHAT_ERROR_CODES.AI_NOT_CONFIGURED, message, {
      publicMessage: getSafePublicErrorMessage(CHAT_ERROR_CODES.AI_NOT_CONFIGURED),
    })
    this.name = "ChatbotConfigurationError"
  }
}

export class ChatbotProviderError extends ChatbotError {
  constructor(message: string) {
    super(CHAT_ERROR_CODES.AI_UNAVAILABLE, message, {
      publicMessage: getSafePublicErrorMessage(CHAT_ERROR_CODES.AI_UNAVAILABLE),
    })
    this.name = "ChatbotProviderError"
  }
}

export class ChatbotDatabaseError extends ChatbotError {
  constructor(message: string) {
    super(CHAT_ERROR_CODES.DATABASE_ERROR, message, {
      publicMessage: getSafePublicErrorMessage(CHAT_ERROR_CODES.DATABASE_ERROR),
    })
    this.name = "ChatbotDatabaseError"
  }
}

export interface MappedChatError {
  status: ChatbotHttpStatus
  body: ChatErrorResponse
  headers?: Record<string, string>
  logReason: string
}

/**
 * Converts any thrown error into a safe HTTP response shape while keeping internal
 * error details, SQL messages, credentials, and stack traces out of the body.
 */
export function toChatErrorResult(
  err: unknown,
  language: ChatLanguage = "en"
): MappedChatError {
  if (err instanceof ChatbotError) {
    const hasCustomMessage = err.publicMessage !== getSafePublicErrorMessage(err.code, "en")
    return {
      status: err.status,
      body: {
        success: false,
        error: {
          code: err.code,
          message:
            language === "en" || hasCustomMessage
              ? err.publicMessage
              : getSafePublicErrorMessage(err.code, language),
        },
      },
      ...(err.retryAfter !== undefined
        ? { headers: { "Retry-After": String(err.retryAfter) } }
        : {}),
      logReason: `${err.name}(${err.code}): ${sanitizeLogMessage(err.message)}`,
    }
  }

  if (err instanceof AiError) {
    const code =
      err.reason === "not_configured"
        ? CHAT_ERROR_CODES.AI_NOT_CONFIGURED
        : CHAT_ERROR_CODES.AI_UNAVAILABLE
    return {
      status: CHAT_ERROR_HTTP_STATUS[code],
      body: {
        success: false,
        error: {
          code,
          message: getSafePublicErrorMessage(code, language),
        },
      },
      logReason: `AiError(${err.reason})`,
    }
  }

  return {
    status: CHAT_ERROR_HTTP_STATUS[CHAT_ERROR_CODES.INTERNAL_ERROR],
    body: {
      success: false,
      error: {
        code: CHAT_ERROR_CODES.INTERNAL_ERROR,
        message: getSafePublicErrorMessage(CHAT_ERROR_CODES.INTERNAL_ERROR, language),
      },
    },
    logReason: err instanceof Error ? err.name : "UnknownError",
  }
}
