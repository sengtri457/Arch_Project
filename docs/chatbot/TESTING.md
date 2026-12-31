# Chatbot Testing & QA Guide

All automated chatbot tests run deterministically in Vitest (`vitest.config.mts`, Node environment) using mocks — zero live DeepSeek tokens consumed and zero production database mutations.

## Commands

```powershell
# All chatbot suites only (14 files)
pnpm vitest run tests/unit/chatbot*.test.ts

# Full repository test suite (40 files / 360 tests)
pnpm test

# Typecheck, lint, and production build
pnpm typecheck
pnpm lint
pnpm build

# Live bilingual AI audit harness (runs against .env provider)
pnpm eval:chat -- --spawn --limit=6 --delay-ms=500
```

## Verified Baseline (PR #132 / `95f4c2e`)

- `pnpm typecheck`: exit `0`
- `pnpm lint`: exit `0` (0 errors; 237 pre-existing warnings in unrelated files)
- `pnpm test`: **40/40 test files passed, 360/360 tests passed**
- `pnpm build`: exit `0` (Next.js `16.3.3` Turbopack, `78/78` static pages)
- Client bundle secret audit (`.next/static/**/*.js`): **`BUNDLE_HITS=0`**

## Chatbot Test Suites (14 Files)

| File | Tests | Focus |
|---|---:|---|
| `tests/unit/chatbot-types.test.ts` | 8 | Shared limits, 11 intents, error codes, DTO allowlists |
| `tests/unit/chatbot-config-validation.test.ts` | 14 | Env config loaders, `.env.example` check, Zod validation, error mapping |
| `tests/unit/chatbot-validation.test.ts` | 8 | Schema boundaries, `Content-Type`, UTF-8 byte ceiling, store config, log sanitization |
| `tests/unit/chatbot-course-service.test.ts` | 12 | Published-only listing, `42703` fallback, search escaping, matching, comparison batching |
| `tests/unit/chatbot-course-info.test.ts` | 8 | Syllabus RPC allowlisting, `get_course_curriculum` fallback, published-only prerequisites |
| `tests/unit/chatbot-context-builder.test.ts` | 7 | `formatPrice`, delimiter sanitization, `<UNTRUSTED_COURSE_DATA>`, intent projection |
| `tests/unit/chatbot-deepseek.test.ts` | 7 | Browser guard, timeouts, clamping, retries, `onUsage` telemetry |
| `tests/unit/chatbot-intent-service.test.ts` | 8 | All 11 intents, fenced JSON, SQL rejection, 6-turn history, EN/KM follow-ups |
| `tests/unit/chatbot-response-service.test.ts` | 8 | Grounded answers, EN/KM prereq replies, `bad_response` fallback, structured price guard |
| `tests/unit/chatbot-api-route.test.ts` | 16 | End-to-end `POST /api/chat` happy/error paths + full **TC-01..TC-12** matrix |
| `tests/unit/chatbot-security.test.ts` | 20 | Headers, Upstash limiter, admin isolation, Tests A/B/C, BR-01..BR-10, prompt/SQL injection |
| `tests/unit/chatbot-ui.test.ts` | 7 | SSR checks for all 6 UI components, XSS escaping, URL filtering, `ScrollToTopButton` offset |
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
