# Chatbot Architecture

The chatbot is implemented directly inside the Next.js 16 App Router project with no external vector store, no separate backend service, and no caching of dynamic course facts.

## Request Pipeline

```mermaid
flowchart TD
    UI["ChatWidget (components/chatbot/ChatWidget.tsx)"] -->|"POST /api/chat (chat-client.ts)"| Route["app/api/chat/route.ts"]
    Route --> RL["checkChatRateLimit (rate-limiter.ts)"]
    RL -->|"429 + Retry-After"| Out["JSON Response (no-store, nosniff, no-referrer)"]
    RL -->|ok| Val["validateContentType + validateRawRequestSize + parseChatRequestBody"]
    Val -->|"400"| Out
    Val -->|valid| Svc["answerQuestion (chat-service.ts)"]
    Svc --> Cat["listPublishedCourses() — stateless anon Supabase"]
    Cat --> Cls["analyzeQuestion() — DeepSeek JSON + Zod + SQL guard"]
    Cls -->|"UNKNOWN / empty catalog / ambiguous / notFound"| Fixed["Zero-AI bilingual fixed reply"]
    Cls -->|matched courses| Enrich["enrichPublishedCourseDetail() — allowlisted syllabus & prereq"]
    Enrich --> Ctx["buildTrustedContext() — <UNTRUSTED_COURSE_DATA> block"]
    Ctx --> Gen["generateGroundedResponse() — DeepSeek or zero-AI prereq reply"]
    Gen --> Check["cleanAnswer() + containsUnsafeOutput() + usesOnlyKnownValues(courses)"]
    Check --> Out
    Fixed --> Out
```

## Module Responsibilities

| File | Layer | Responsibility |
|---|---|---|
| `app/api/chat/route.ts` | API Route | `force-dynamic`, `maxDuration = 60`, rate limiting, `Content-Type` / byte-size / Zod validation, bilingual error mapping, and security headers (`Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`). |
| `lib/chatbot/chat-service.ts` | Orchestration | Coordinates live catalog fetch, `pageCourse` lookup, intent analysis, deterministic zero-AI short-circuits, `MAX_COMPARE_COURSES` cap, safe module enrichment fallback, context building, response generation, and Khmer-safe `COURSE_LIST` source retention. |
| `lib/chatbot/course-service.ts` | Data Access | Stateless anon Supabase client (`createPublicSupabaseClient`), allowlisted queries (`is_published = true`), sanitized/escaped `ilike` search, deterministic EN/KM course matching, syllabus RPCs with restricted-field stripping, and comparison batching. |
| `lib/chatbot/site-info-service.ts` | Website Info | Verified static ArchTipsBox site profile (`ARCHTIPSBOX_SITE_PROFILE`), live `subscription_plans` (`is_active = true`) and allowlisted `projects` (`is_published = true`) queries with graceful fallback, and EN/KM `selectWebsiteSources()`. |
| `lib/chatbot/context-builder.ts` | Formatting | Formats exact USD prices (`$49.99 USD` / `Free ($0.00 USD)`), derives live `lessonCount` from loaded syllabus modules when available (falling back to `courses.lessons`), strips control chars and delimiter tokens, wraps course & website data inside `<UNTRUSTED_COURSE_DATA>...</UNTRUSTED_COURSE_DATA>`, projects intent-specific payloads, and derives canonical internal sources. |
| `lib/chatbot/intent-service.ts` | Classification | Calls `askDeepSeekJson()`, unwraps optional code fences, rejects SQL payloads, validates with Zod, sanitizes up to 6 `user`/`assistant` history turns, and falls back safely to `UNKNOWN`. |
| `lib/chatbot/response-service.ts` | Generation | Language detection (`en`/`km`), bilingual deterministic `fixedReplies`, `buildFactAnswer()` fallback, `cleanAnswer()`, `containsUnsafeOutput()`, and `usesOnlyKnownValues()` verifying prices/durations strictly against structured DB `course` fields. |
| `lib/chatbot/rate-limiter.ts` | Protection | `ChatRateLimiter` abstraction with `UpstashRestChatRateLimiter` (`/pipeline`), `InMemoryChatRateLimiter` (wrapping `lib/rate-limit.ts` with one-time Vercel production warning), and sanitized `getChatClientIp()`. |
| `lib/chatbot/config.ts` | Config | Server-only lazy env loaders (`getDeepSeekConfig`, `getChatbotRuntimeConfig`, `getChatbotRateLimitStoreConfig`, `getChatbotConfig`) with strict range clamping and zero `NEXT_PUBLIC_` AI reads. |
| `lib/chatbot/errors.ts` | Errors & Logs | Typed `ChatbotError` hierarchy, HTTP status map, safe EN/KM public messages, `toChatErrorResult()`, and `sanitizeLogMessage()` redacting secrets, JWTs, emails, cookies, and CR/LF. |
| `lib/chatbot/telemetry.ts` | Telemetry | Zero-PII structured metric logger (`[ChatMetrics]`) tracking `intent`, `language`, `stage` (`data`/`classify`/`answer`/`complete`), `latencyMs`, token counts via `onUsage`, attempted `aiCalls` via `onAttempt`, `fallbackReason`, and `sourceCount`. |
| `lib/chatbot/eval-dataset.ts` & `eval-cases.json` | Evaluation | 24-case bilingual (EN/KM) golden benchmark and deterministic scoring helpers consumed by `scripts/eval-chat.mjs` (`pnpm eval:chat`). |
| `lib/chatbot/types.ts` | Contracts | Shared constants (`MAX_MESSAGE_LENGTH = 1000`, `MAX_HISTORY_MESSAGES = 6`, `MAX_HISTORY_LENGTH = 2000`), `CHAT_INTENTS`, `CHAT_ERROR_CODES`, `RESTRICTED_CHATBOT_FIELDS`, and allowlisted DTOs. |
| `lib/ai/deepseek.ts` | AI Client | Server-only native `fetch` DeepSeek client (`AbortController` timeout, browser guard, bounded retry, parameter clamping, optional `onUsage` token telemetry hook). |
| `lib/ai/prompts.ts` | Prompts | `buildClassifierPrompt()` (strict JSON, bilingual, untrusted-data rules) and `buildAnswerPrompt()` (grounded plain-text, bilingual, zero-hallucination rules). |
| `lib/ai/types.ts` | AI Types | `AiMessage`, `AiOptions`, `AiUsageEvent`, `AiCompletionResult`, and `AiError`. |
| `lib/validations/chat-schema.ts` | Validation | `chatRequestSchema`, `validateContentType()`, `validateRawRequestSize()` (48,000 UTF-8 byte ceiling), `parseChatRequestBody()`, and classifier JSON parsers. |
| `components/chatbot/chat-client.ts` | Client API | Pure client-safe helper importing only `@/lib/chatbot/types` (`buildChatPayload`, `parseRetryAfterSeconds`, `mapChatHttpFailure`, `sendChatRequest`). |
| `components/chatbot/ChatWidget.tsx` | UI Shell | Floating launcher + responsive dialog, synchronous `inFlightRef` lock, `429` `Retry-After` countdown, `400` draft restoration, `Edit message` recovery, global `Escape` close with focus return. |
| `components/chatbot/ChatHeader.tsx` | UI | Title (`ArchTipsBox Course Assistant`), dynamic `Viewing: <Course>` subtitle, conditional `Clear conversation` and `Close chat` controls. |
| `components/chatbot/ChatMessage.tsx` | UI | Distinct user/assistant bubbles, pure React text rendering (zero `dangerouslySetInnerHTML`), `isSafeChatSourceUrl()` filter for `/courses/`, `/projects/`, and verified site-page chips, plus contextual follow-up pills. |
| `components/chatbot/follow-ups.ts` | UI | Deterministic bilingual (EN/KM) follow-up prompt chip generator (`getContextualFollowUps`) running client-side with zero extra API calls or tokens. |
| `components/chatbot/ChatInput.tsx` | UI | Auto-resizing textarea (`useEffect`), `maxLength=1000`, live `tabular-nums` counter with warning tones, Enter-to-send (`isComposing`-safe). |
| `components/chatbot/ChatSuggestions.tsx` | UI | Bilingual ArchTipsBox general and course-page starter prompts with disabled state. |
| `components/chatbot/ChatLoading.tsx` | UI | Polite `role="status"` typing indicator. |
| `components/chatbot/ChatBot.tsx` & `chat.css` | UI | Decorative mascot illustration (green builder) and reduced-motion-aware CSS animations. |
| `components/chatbot/chat-visibility.ts` | Routing | `isChatHidden(pathname)` and `getPageCourse(pathname)` slug extractor. |

## Why Direct Database Retrieval?

1. **Immediate freshness (BR-01, BR-02, BR-09):** Admin edits to prices, descriptions, or publication status take effect on the very next question with no re-indexing or cache invalidation.
2. **Exact numeric fidelity:** Course prices (`NUMERIC(10, 2)` USD) and durations are injected verbatim and checked post-generation against structured DB fields.
3. **Zero extra infrastructure cost:** Reuses existing Supabase PostgreSQL and Next.js Route Handlers with zero vector database or fine-tuning overhead.

## UI Mounting & Layout Coordination

- Mounted globally in `app/layout.tsx` alongside `<ScrollToTopButton />`.
- Automatically hidden by `isChatHidden(pathname)` on `/admin`, `/checkout`, `/dashboard`, and classroom sub-routes (`/courses/[slug]/...`).
- `components/scroll-to-top-button.tsx` coordinates vertical offset: `bottom-28 right-6` when the chat launcher (`bottom-4 right-4`) is visible, and `bottom-6 right-6` when hidden, so the two controls never overlap on mobile or desktop.
