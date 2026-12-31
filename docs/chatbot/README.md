# ArchTipsBox Course Information Chatbot

The **ArchTipsBox Course Information Chatbot** is a grounded, bilingual (**English** and **Khmer**) course assistant built directly on the existing Next.js 16 App Router, Supabase PostgreSQL, and DeepSeek Flash stack. Every dynamic course fact (titles, prices, durations, difficulties, instructors, syllabus modules, and publication status) is queried live from Supabase on each request — no vector database, no embeddings, no fine-tuning, and no separate backend service.

## Documentation Index

| Document | Contents |
|---|---|
| [ARCHITECTURE.md](./ARCHITECTURE.md) | Shipped module map, request flow diagram, direct DB retrieval rationale, UI mounting & layout coordination |
| [API.md](./API.md) | `POST /api/chat` contract, headers, 12 intents, error codes, and ArchTipsBox request/response examples |
| [DATABASE.md](./DATABASE.md) | Stateless anon Supabase access, column allowlists, RPC caveats, forbidden tables, zero-migration confirmation |
| [SECURITY.md](./SECURITY.md) | Secret handling, prompt/SQL injection defenses, serverless rate limiting, admin isolation, log sanitization |
| [TESTING.md](./TESTING.md) | Running Vitest suites, full 17-file inventory, TC-01..TC-12 matrix, Dynamic Tests A/B/C, live bilingual eval, manual QA checklist |
| [IMPLEMENTATION_PLAN.md](./IMPLEMENTATION_PLAN.md) | Delivered Issues `#64`–`#79` (PRs `#118`–`#132`), Vercel deployment checklist, roadmap & Definition of Done |
| [ARCHITECTURE_AUDIT.md](./ARCHITECTURE_AUDIT.md) | Initial Issue `#64` repository audit reconciling the spec against the live schema |
| [COURSE_CHATBOT_IMPLEMENTATION.md](./COURSE_CHATBOT_IMPLEMENTATION.md) | Original specification and business rules (BR-01..BR-10) |

## Quick Start (Local Development)

1. Install dependencies (repo uses `pnpm@10.10.0` exclusively):
   ```powershell
   pnpm install --frozen-lockfile
   ```
2. Add the server-only chatbot variables to `.env` (see [`.env.example`](../../.env.example)):
   ```env
   # Required (server-only — never add NEXT_PUBLIC_)
   DEEPSEEK_API_KEY=your_deepseek_api_key_here

   # Optional tuning (defaults shown)
   DEEPSEEK_BASE_URL=https://api.deepseek.com
   DEEPSEEK_MODEL=deepseek-flash
   CHATBOT_TIMEOUT_MS=15000
   CHATBOT_RATE_LIMIT_MAX=10
   CHATBOT_RATE_LIMIT_WINDOW_MS=60000

   # Optional shared serverless rate limiter (recommended for Vercel production)
   UPSTASH_REDIS_REST_URL=
   UPSTASH_REDIS_REST_TOKEN=
   ```
   > Verify whether your DeepSeek account uses `deepseek-flash` or `deepseek-chat`, and set `DEEPSEEK_MODEL` accordingly.
3. Start the dev server:
   ```powershell
   pnpm dev
   ```
4. Run chatbot unit & integration tests (deterministic mocks — zero live API cost):
   ```powershell
   pnpm vitest run tests/unit/chatbot*.test.ts
   ```
   Or run the full repository test suite, checks, and optional live bilingual eval:
   ```powershell
   pnpm typecheck
   pnpm lint
   pnpm test
   pnpm eval:chat -- --spawn --delay-ms=2500
   ```

## Supported MVP Scope

- **Languages:** English (`"en"`) and Khmer (`"km"`), detected automatically per request.
- **Public Catalog Questions:** Listing courses, course details, exact USD pricing, duration, difficulty level, instructor, syllabus/lessons, published prerequisites, multi-course comparison (up to 4 courses), and multi-turn follow-ups (latest 6 turns).
- **ArchTipsBox Website Info (`WEBSITE_INFO`):** Studio/founder info, services, contact details & business hours, social channels, live subscription plans (`public.subscription_plans`), published portfolio projects (`public.projects`), payment methods (Bakong KHQR, Gumroad), certificates, Play/Arcade/Jams, and Terms/Privacy summaries with safe internal links.
- **Advisor & Quality:** Grounded `showcase_projects` and `learningPath` recommendations, client-side bilingual contextual follow-up chips, zero-PII `[ChatMetrics]` telemetry, and a 24-case EN/KM live evaluation harness (`pnpm eval:chat`).
- **Safe Fallbacks:** Out-of-scope refusal, missing-course notification, ambiguous-match clarification, missing-prerequisite notice, and graceful `502`/`500` recovery without fabricated answers.

## Known MVP Limitations

- **Ephemeral conversation history:** Client holds at most the latest 6 `user`/`assistant` turns in React state (no Supabase or `localStorage` persistence).
- **No free-text `prerequisites` column:** Only the structured `courses.prerequisite_course_id` FK (Gamification v1) is stored; courses without a linked published prerequisite return the deterministic BR-04 clarification message.
- **No vector / PDF RAG or streaming:** Uses direct structured Supabase queries and non-streaming JSON responses.
- **No in-chat enrollment or checkout:** Source chips link students directly to `/courses/[slug]`.
- **In-memory rate-limit fallback:** When `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` are unset, `/api/chat` uses a per-instance in-memory limiter suitable for local dev and single-instance staging (logs a one-time warning on Vercel production).
