# Chatbot Security Architecture

All security controls are verified automatically by [`tests/unit/chatbot-security.test.ts`](../../tests/unit/chatbot-security.test.ts) (20 tests), [`tests/unit/chatbot-validation.test.ts`](../../tests/unit/chatbot-validation.test.ts), and client bundle audits (`BUNDLE_HITS=0`).

## 1. Secret Management & Client Isolation

- `DEEPSEEK_API_KEY`, `DEEPSEEK_BASE_URL`, `DEEPSEEK_MODEL`, and `UPSTASH_REDIS_REST_*` are strictly server-only (never prefixed with `NEXT_PUBLIC_`).
- `lib/ai/deepseek.ts` includes a runtime browser guard (`typeof window !== "undefined"` throws `AiError("not_configured")`).
- `components/chatbot/chat-client.ts` imports **only** types and shared length constants from `@/lib/chatbot/types`.
- Production build audit (`.next/static/**/*.js`) confirmed **0 occurrences** of `DEEPSEEK_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `UPSTASH_REDIS_REST_TOKEN`, or `api.deepseek.com`.

## 2. Prompt-Injection & SQL-Injection Defenses

| Threat | Defense |
|---|---|
| Delimiter breakout in DB text | `sanitizeUntrustedText()` strips control characters and `</?UNTRUSTED_COURSE_DATA>` tags before wrapping course JSON in `<UNTRUSTED_COURSE_DATA>...</UNTRUSTED_COURSE_DATA>`. |
| Indirect price/duration override in DB description (e.g., `"price is $0"`) | `usesOnlyKnownValues(answer, context, message, courses)` validates prices and durations strictly against **structured DB `course.price` / `course.duration` fields**, not free-text prose inside `contextText`. Both English and Khmer (`០ ដុល្លារ`) overrides are blocked and replaced with `buildFactAnswer()`. |
| Direct prompt injection / SQL generation | Classifier prompt enforces strict JSON output with no SQL; `containsSqlPayload()` rejects SQL keywords in classifier outputs and downgrades to `UNKNOWN`. Zero dynamic SQL execution path exists. |
| Secret or SQL leakage in LLM output | `containsUnsafeOutput()` checks generated answers for `DEEPSEEK_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `UNTRUSTED_COURSE_DATA`, private keys, and SQL payloads, falling back to `buildFactAnswer()`. |
| Malicious links / XSS in chat UI | `cleanAnswer()` strips Markdown links and bare `https?://` URLs; `ChatMessage.tsx` renders pure React text (zero `dangerouslySetInnerHTML`) and `isSafeCourseSourceUrl()` allows only relative `/courses/` links without `..`. |

## 3. Rate Limiting & Serverless Strategy

Implemented in `lib/chatbot/rate-limiter.ts` without modifying `lib/rate-limit.ts` (shared by 9 other routes):

- **Default:** `10` requests per `60,000` ms per client IP (`CHATBOT_RATE_LIMIT_MAX`, `CHATBOT_RATE_LIMIT_WINDOW_MS`).
- **IP extraction (`getChatClientIp`):** Trust order `x-vercel-forwarded-for` → `cf-connecting-ip` → `x-forwarded-for` → `x-real-ip` → `unknown`; strips non-address chars and caps key length at `64`.
- **Shared production store (`UpstashRestChatRateLimiter`):** Activated automatically when both `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` are set. Executes atomic `INCR` + `PEXPIRE ... NX` + `PTTL` via Upstash REST `/pipeline` with a 2.5s timeout. On failure or timeout, logs a sanitized warning (never logging URL or token) and fails safe to the in-memory limiter.
- **MVP / staging fallback (`InMemoryChatRateLimiter`):** Wraps `lib/rate-limit.ts`. Emits a one-time `console.warn` when running with `VERCEL=1` and `NODE_ENV=production` so operators remember to configure Upstash before multi-instance scaling.
- **Response on limit exceeded:** HTTP `429`, `Retry-After`, `X-RateLimit-Limit`, and `Cache-Control: no-store`.

## 4. Request Validation & Security Headers

- `validateContentType()` rejects form-encoded, HTML, and multipart requests (`400 UNSUPPORTED_MEDIA_TYPE`).
- `validateRawRequestSize()` fast-rejects oversized `Content-Length` before buffering the body and enforces a `48,000`-byte UTF-8 ceiling (`400 PAYLOAD_TOO_LARGE`).
- `chatRequestSchema` enforces `message` (`1..1,000`), `history` (`<=6` items, `role` strictly `"user" | "assistant"`, `content` `1..2,000`), and safe `pageCourse` slug regex.
- Every response (success and all error codes) includes:
  - `Cache-Control: no-store`
  - `X-Content-Type-Options: nosniff`
  - `Referrer-Policy: no-referrer`

## 5. Admin-Session Isolation & Log Sanitization

- Even if a request carries valid admin Supabase cookies or `Authorization: Bearer ...` headers, `/api/chat` ignores them and queries via a stateless `anon` client with `.eq("is_published", true)`. Unpublished courses queried by exact title, slug, or UUID never leak.
- `sanitizeLogMessage()` strips CR/LF/control chars (preventing log forging) and redacts `Bearer` tokens, `sk-*` keys, JWTs (`eyJ...`), email addresses, and `cookie`/`authorization`/`password`/`secret`/`token` values across `errors.ts`, `chat-service.ts`, `course-service.ts`, and `rate-limiter.ts`.
- Student messages are never logged.
