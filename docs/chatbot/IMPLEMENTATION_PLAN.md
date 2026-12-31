# Chatbot Implementation Plan & Delivery Status

All **16 sequential issues (`#64`–`#79`)** defined from [`COURSE_CHATBOT_IMPLEMENTATION.md`](./COURSE_CHATBOT_IMPLEMENTATION.md) have been delivered via pull requests targeting `development`.

## Delivery Summary

| Issue | Deliverable | PR | Status |
|---|---|---|---|
| `#64` | Issue 01: Architecture audit ([`ARCHITECTURE_AUDIT.md`](./ARCHITECTURE_AUDIT.md)) | PR `#118` | Merged (`0e2a470`) |
| `#65` | Issue 02: Shared types & API contracts | PR `#119` | Merged (`945711f`) |
| `#66` | Issue 03: Server config, `.env.example`, errors & Zod validation | PR `#120` | Merged (`591d00c`) |
| `#67` | Issue 04: Stateless published course retrieval service | PR `#121` | Merged (`f895912`) |
| `#68` | Issue 05: Course info & syllabus RPC retrieval | PR `#122` | Merged (`dae517b`) |
| `#69` | Issue 06: Course comparison & `<UNTRUSTED_COURSE_DATA>` context builder | PR `#123` | Merged (`b5189c4`) |
| `#70` | Issue 07: DeepSeek Flash server-only client | PR `#124` | Merged (`e20e053`) |
| `#71` | Issue 08: Intent detection, SQL guard & history resolution | PR `#125` | Merged (`c709ab7`) |
| `#72` | Issue 09: Grounded bilingual response generation | PR `#126` | Merged (`9d96dc1`) |
| `#73` | Issue 10: End-to-end `POST /api/chat` orchestration | PR `#127` | Merged (`a517ef1`) |
| `#74` | Issue 11: Security headers, log sanitization, Upstash rate limiter & price guard | PR `#128` | Merged (`bf977d5`) |
| `#75` | Issue 12: Polished accessible bilingual UI components | PR `#129` | Merged (`7602f5d`) |
| `#76` | Issue 13: Client API helper, double-submit lock, `429` countdown & bundle audit | PR `#130` | Merged (`1197d93`) |
| `#77` | Issue 14: Unit & TC-01..TC-12 integration test suites | PR `#131` | Merged (`39e9069`) |
| `#78` | Issue 15: Dynamic Tests A/B/C, BR-01..BR-10 & adversarial security QA | PR `#132` | Merged (`95f4c2e`) |
| `#79` | Issue 16: Final docs suite, `AGENTS.md` notes & delivery checklist | This PR | Open → `development` |

> GitHub auto-closes linked issues once `development` is merged into the default branch (`main`).

## Vercel Deployment & Operations Checklist

1. **Required Environment Variable (Preview & Production):**
   - `DEEPSEEK_API_KEY` *(server-only; create at `platform.deepseek.com`)*
2. **Optional Tuning Variables:**
   - `DEEPSEEK_BASE_URL` (default: `https://api.deepseek.com`)
   - `DEEPSEEK_MODEL` (default: `deepseek-flash` — set to `deepseek-chat` if required by your DeepSeek account)
   - `CHATBOT_TIMEOUT_MS` (default: `15000`)
   - `CHATBOT_RATE_LIMIT_MAX` (default: `10`)
   - `CHATBOT_RATE_LIMIT_WINDOW_MS` (default: `60000`)
3. **Recommended for Multi-Instance Vercel Production:**
   - `UPSTASH_REDIS_REST_URL`
   - `UPSTASH_REDIS_REST_TOKEN`
4. **Supabase Check:**
   - Confirm existing migration `20261230010000_gamification_qa_hardening.sql` is applied in hosted Supabase (no new chatbot migrations are required).
5. **Monitoring Spending & Health:**
   - Track token usage and monthly budget alerts in the DeepSeek dashboard (and optionally wire `AiOptions.onUsage` in `lib/ai/deepseek.ts` for structured count-only telemetry).
   - Check Vercel function logs for `[Chat]` errors (all sensitive tokens/emails/CR-LF are redacted by `sanitizeLogMessage()`).
6. **Staging Verification:**
   - Run the Dynamic Tests A/B/C and Manual Staging Smoke Checklist in [TESTING.md](./TESTING.md) before promoting `development` → `main`.

## Section 17 Definition of Done Sign-Off

### Backend
- [x] DeepSeek Flash server-only connection works (`lib/ai/deepseek.ts`, `tests/unit/chatbot-deepseek.test.ts`).
- [x] Question classification & Zod validation work (`lib/chatbot/intent-service.ts`, `tests/unit/chatbot-intent-service.test.ts`).
- [x] Direct Supabase course retrieval works (`lib/chatbot/course-service.ts`, `tests/unit/chatbot-course-service.test.ts`).
- [x] Only published course & module data is exposed (`tests/unit/chatbot-security.test.ts`).
- [x] Course details are retrieved dynamically with zero caching (`Cache-Control: no-store`).
- [x] Consistent `ChatResponse` contract returned (`tests/unit/chatbot-api-route.test.ts`).
- [x] Errors mapped safely in EN & KM (`lib/chatbot/errors.ts`, `tests/unit/chatbot-validation.test.ts`).

### Frontend
- [x] Accessible bilingual chat UI integrated under `components/chatbot/` (`tests/unit/chatbot-ui.test.ts`).
- [x] Students can send questions and receive live grounded answers (`components/chatbot/chat-client.ts`).
- [x] Follow-up questions work with rolling 6-turn client history.
- [x] Loading, empty-input, duplicate-submit lock, `429` countdown, `400` draft restore, and `Edit message` error states work.
- [x] Course source chips link safely to `/courses/[slug]`.
- [x] Responsive mobile & desktop layout coordinated with `ScrollToTopButton`.

### Data Accuracy
- [x] Dynamic Test A (price update) passes even against stale history/AI echo.
- [x] Dynamic Test B (description update) passes without restart.
- [x] Dynamic Test C (unpublishing) hides course immediately.
- [x] Missing fields (e.g., `prerequisites`) return BR-04 notice rather than inventing data.
- [x] Ambiguous course names ask clarification (BR-05).

### Security
- [x] `DEEPSEEK_API_KEY` is server-only; `.next/static` bundle audit reported `BUNDLE_HITS=0`.
- [x] No private student/admin/gamification data exposed (BR-08, admin cookie isolation verified).
- [x] No SQL execution path; SQL payloads downgraded to `UNKNOWN`.
- [x] Rate limiting implemented with `UpstashRestChatRateLimiter` + `InMemoryChatRateLimiter` fallback (`429` + `Retry-After`).
- [x] Existing Supabase RLS rules and all 9 other `lib/rate-limit.ts` routes preserved.

## Phase 2 Roadmap (Out of MVP Scope)

- Persistent per-user conversation history tables with RLS.
- Dedicated free-text `prerequisites` column on `public.courses`.
- Streaming token-by-token responses.
- Anonymous satisfaction feedback / topic analytics (counts only, no PII).
- Optional FAQ / help-center retrieval once content grows beyond structured course records.
