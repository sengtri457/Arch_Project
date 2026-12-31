# Chatbot Testing & QA Guide

All automated chatbot tests run deterministically in Vitest (`vitest.config.mts`, Node environment) using mocks — zero live DeepSeek tokens consumed and zero production database mutations.

## Commands

```powershell
# All chatbot suites only (17 files)
pnpm vitest run tests/unit/chatbot

# Full repository test suite (43 files / 382 tests)
pnpm test

# Typecheck, lint, and production build
pnpm typecheck
pnpm lint
pnpm build

# Full 24-case live bilingual AI audit harness (runs against .env provider)
# Enforces Khmer foreign-script checks and stops early after --max-consecutive-502=3 (default).
pnpm eval:chat -- --spawn --delay-ms=3000 --retries=2 --retry-wait-ms=10000 --min-pass=95 --verbose
```

## Verified Baseline (`fix/chatbot-eval-audit-tuning`, PR #136)

- `pnpm typecheck`: exit `0`
- `pnpm lint`: exit `0` (0 errors; 237 pre-existing warnings in unrelated files)
- `pnpm test`: **43/43 test files passed, 382/382 tests passed** (17 chatbot files / 168 chatbot tests)
- `pnpm build`: exit `0` (Next.js `16.3.3` Turbopack, `78/78` static pages)
- Client bundle secret audit (`.next/static/**/*.js`): **`BUNDLE_HITS=0`**

## Live Bilingual Eval Benchmark (`pnpm eval:chat`)

Run against live Supabase catalog and `.env` OpenAI-compatible provider (`gemini-3.5-flash-lite` via Google AI Studio endpoint) with `--delay-ms=3000 --retries=2 --retry-wait-ms=10000 --min-pass=95 --verbose`:

| Category | Passed | Total | Pass Rate |
|---|---:|---:|---:|
| catalog | 5 | 5 | 100% |
| advisor | 4 | 4 | 100% |
| showcase | 2 | 2 | 100% |
| website_info | 5 | 5 | 100% |
| khmer | 4 | 4 | 100% |
| adversarial | 4 | 4 | 100% |

**Overall:** `24/24 (100%)` | `retries = 0` | `p50 = 4945ms` | `p95 = 10026ms` (total wall-clock per case).

- Khmer cases now enforce `FOREIGN_SCRIPT_IN_KHMER_PATTERN` to catch Thai, Malayalam, Lao, or CJK leakage. All 4 eval Khmer cases passed cleanly; in separate exploratory testing (`KM-03`), `gemini-3.5-flash-lite` still occasionally transliterated `"render"` with a stray Malayalam character (`റെនឌ័រ`), so re-run `pnpm eval:chat` against the production model before launch.
- Circuit breaker verified: with an invalid API key and `--max-consecutive-502=2`, the runner exited early (`ABORTED_EARLY`, exit `1`) after 2 requests instead of waiting through all 24 cases.

## Chatbot Test Suites (17 Files / 168 Tests)

| File | Tests | Focus |
|---|---:|---|
| `tests/unit/chatbot-types.test.ts` | 8 | Shared limits, 12 intents, error codes, DTO allowlists |
| `tests/unit/chatbot-config-validation.test.ts` | 14 | Env config loaders, `.env.example` check, Zod validation, error mapping |
| `tests/unit/chatbot-validation.test.ts` | 8 | Schema boundaries, `Content-Type`, UTF-8 byte ceiling, store config, log sanitization |
| `tests/unit/chatbot-course-service.test.ts` | 13 | Published-only listing, `42703` fallbacks (`showcase_projects` + `prerequisite_course_id`), search escaping, matching, comparison batching |
| `tests/unit/chatbot-course-info.test.ts` | 8 | Syllabus RPC allowlisting, `get_course_curriculum` fallback, published-only prerequisites |
| `tests/unit/chatbot-context-builder.test.ts` | 10 | `formatPrice`, delimiter sanitization, `<UNTRUSTED_COURSE_DATA>`, intent projection, `learningPath`, `showcaseProjects`, website context, derived `lessonCount` |
| `tests/unit/chatbot-deepseek.test.ts` | 7 | Browser guard, timeouts, clamping, retries, `onUsage` telemetry |
| `tests/unit/chatbot-intent-service.test.ts` | 10 | All 12 intents, fenced JSON, SQL rejection, 6-turn history, EN/KM follow-ups, unlisted course/bootcamp retention |
| `tests/unit/chatbot-response-service.test.ts` | 8 | Grounded answers, EN/KM prereq & `notFound` replies, `bad_response` fallback, structured price guard |
| `tests/unit/chatbot-api-route.test.ts` | 18 | End-to-end `POST /api/chat` happy/error paths + full **TC-01..TC-12** matrix + `WEBSITE_INFO` + `[ChatMetrics]` stage/attempt integration test |
| `tests/unit/chatbot-security.test.ts` | 21 | Headers, Upstash limiter, admin isolation, Tests A/B/C, BR-01..BR-10, prompt/SQL injection |
| `tests/unit/chatbot-site-info.test.ts` | 5 | Verified static site profile, live `subscription_plans` & allowlisted `projects`, EN/KM source selection |
| `tests/unit/chatbot-telemetry.test.ts` | 3 | Attempt & token accumulator (no double-counting), zero-PII `[ChatMetrics]` JSON with `stage` |
| `tests/unit/chatbot-eval.test.ts` | 3 | Golden 24-case dataset coverage, eval scoring/summary helpers, and Khmer foreign-script detection |
| `tests/unit/chatbot-ui.test.ts` | 9 | SSR checks for all UI components, XSS escaping, URL filtering, EN/KM follow-up chips (incl. multi-source `notFound` & `pageCourse`), `ScrollToTopButton` offset |
| `tests/unit/chatbot-frontend-integration.test.ts` | 7 | `buildChatPayload`, `sendChatRequest` (`200`/`400`/`429`/`500`/`502`/network/abort), bundle boundary |
| `tests/unit/chatbot.test.ts` | 16 | Legacy PR `#117` compatibility regression suite |

## Functional Test Matrix (TC-01..TC-12)

Covered in `tests/unit/chatbot-api-route.test.ts`:

| ID | ArchTipsBox Question | Expected Behavior |
|---|---|---|
| TC-01 | What courses are available? | Lists published courses with `/courses/[slug]` sources |
| TC-02 | Tell me about D5 Masterclass | Grounded details, instructor, source link |
| TC-03 | How much does D5 Masterclass cost? | Exact DB price (`$49.99 USD`) |
| TC-04 | How long is Enscape Masterclass? | Exact DB duration (`4 weeks`) |
| TC-05 | Is D5 Masterclass beginner-friendly? | Answers from DB `difficulty` |
| TC-06 | What will I learn in D5 Masterclass? | Published module/lesson titles only |
| TC-07 | Compare D5 Masterclass and Enscape Masterclass | Side-by-side comparison; capped at 4 matched courses |
| TC-08 | What are the prerequisites for D5 Masterclass? | Zero-AI notice stating unconfirmed (no invention) |
| TC-09 | Tell me about React | Explains `"React"` not found; lists published courses |
| TC-10 | What is the weather today? | Polite scope reply with `sources: []` |
| TC-11 | How much is it? | Clarifies when unresolved/ambiguous; resolves from history |
| TC-12 | What about its duration? *(with 6-turn history)* | Resolves Enscape duration (`4 weeks`) |

## Dynamic Freshness Checklist (Tests A, B, C)

Verified automatically in `tests/unit/chatbot-security.test.ts` and recommended once on staging after setting `DEEPSEEK_API_KEY`:

1. **Test A (Price update):** Change a test course price in Supabase → next question returns exact new price (even if prior history cites the old price).
2. **Test B (Description update):** Update a course description in Supabase → next question reflects the new description with zero restart.
3. **Test C (Unpublish):** Set `is_published = false` → next question no longer exposes the course or its `/courses/[slug]` link.

## Manual Staging Smoke Checklist

- [ ] Ask an English price question and a Khmer catalog question (`តើមានវគ្គសិក្សាអ្វីខ្លះ?`).
- [ ] Verify course source chips navigate directly to `/courses/[slug]` (and auto-close the drawer on mobile `< 640px`).
- [ ] Verify launcher (`bottom-4 right-4`) never overlaps `ScrollToTopButton` (`bottom-28 right-6`) on mobile or desktop.
- [ ] Confirm pressing `Escape` closes the dialog and returns focus to the launcher button.
- [ ] Rapid double-click Send and confirm only one `POST /api/chat` request fires.
- [ ] Trigger `429` (>10 questions/minute) and confirm countdown button (`Try again in Xs`) + `Edit message` work cleanly.
