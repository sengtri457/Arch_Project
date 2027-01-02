# AGENTS.md

Archtipsbox: archviz portfolio + paid course platform. Next.js 16 App Router, React 19, TypeScript strict, Tailwind v4, shadcn/ui, Supabase backend, Bunny Stream HLS video, Bakong KHQR payments. Originally v0.app-generated; deployed on Vercel.

## Commands (pnpm only - packageManager pins pnpm@10.10.0)

    pnpm dev          # next dev
    pnpm build        # next build + prune >25MB from out/
    pnpm typecheck    # tsc --noEmit   -> must exit 0
    pnpm lint         # eslint .       -> must exit 0
    pnpm test         # vitest run     -> must exit 0

`next.config.mjs` ignores TS/ESLint errors during `build`, so a passing build proves nothing. Always verify with `pnpm typecheck && pnpm lint`. Both are green as of 2026-08 - keep them that way.

## Gotchas

- `/public` is gitignored (.gitignore line 12). Persistent assets belong in `app/` (favicon = `app/icon.png`) or cloud URLs (`lib/utils.ts getMediaUrl`, base `https://public.archtipsbox.com`).
- Path alias `@/*` maps to the repo root.
- Env vars per `.env.example`; `.env` is loaded locally and by `scratch/` scripts. Server-only secrets: SUPABASE_SERVICE_ROLE_KEY, BAKONG_*, BUNNY_STREAM_TOKEN_SECURITY_KEY, RESEND_API_KEY, DEEPSEEK_API_KEY, UPSTASH_REDIS_REST_TOKEN.
- `scripts/remove-large-files.js` prunes >25MB files from `out/` after build (legacy Cloudflare limit).
- ESLint flat config (`eslint.config.mjs`) scopes `scripts/`, `.agents/`, `supabase/functions/`, `scratch/` out of linting; some React-compiler opinion rules run as warnings by design.

## Architecture

- Routes: portfolio (`/`, `/projects/[id]`), LMS landing + classroom (`/courses/[slug]`, `/courses/[slug]/[lessonId]`), dashboard, certificates, pricing/checkout, account settings, terms/privacy, admin portal with tabs incl. Users management and Submissions detail page at `/admin/submissions/[id]`.
- `middleware.ts`: session guard for `/dashboard*` + `/admin*`; admins bounce from /dashboard to /admin; non-admins bounce from /admin to /.
- **Data layer**: `lib/supabase/db.ts` is the single access layer; catalog queries fall back to mocks in `lib/*-data.ts` when Supabase is empty/unreachable. Keep this pattern for new entities.
- **Video security**: lessons table exposes metadata columns only (column grants); playback URL minted per-request by `/api/lessons/[lessonId]/video` after the `get_lesson_video` SECURITY DEFINER RPC verifies access inside Postgres. Bunny signing in `lib/bunny.ts` (HS256 directory tokens for HLS; MP4 escape hatch via BUNNY_STREAM_FORMAT=mp4). Changing either file requires re-verifying the full purchase->playback flow.
- **Certificates** require 100% watch AND every lab instructor-graded (`exercise_submissions.status='graded'`). Gate lives in `/api/certificates/generate`; classroom auto-retries once per visit when videos are done.
- **Payments**: Bakong KHQR. Fulfillment exists in BOTH `/api/checkout/status` (polling) and the Deno webhook - keep them in parity when editing (promo counting, emails, role upgrade).
- Course access order (`db.checkCourseAccess`): bypass emails (env) -> admin/instructor role -> active enrollment -> unexpired subscription plan hierarchy.
- **Gamification v1**: 3 tables (`module_quizzes`, `quiz_attempts`, `xp_events` with `UNIQUE (student_id, event_type, source_id)`) plus nullable `courses.prerequisite_course_id` in migration `20261230000000_gamification_v1.sql`. `module_quizzes` is admin/instructor-only under RLS so answer keys never leak. Pure rules live in `lib/gamification/progression.ts` (unlocks), `ranks.ts` (5 career ranks + `Asia/Phnom_Penh` UTC+7 streaks), `quiz.ts`, and `prerequisite.ts` (cycle guard). `GET /api/lessons/[lessonId]/video` enforces `MODULE_LOCKED` / `COURSE_PREREQUISITE_LOCKED` server-side after entitlement (even when `get_lesson_video` RPC succeeds), bypassing preview lessons, staff, and bypass emails. Core XP events: `lesson_completed` (+20), `exercise_submitted` (+40), `quiz_passed` (+50), `exercise_graded` (+60), `course_completed` (+150); XP awards require a verified Supabase session (never `body.userId`).
- **Gamification v2 + site tracking**: 9 tables in migration `20261231000000_gamification_v2.sql` (`module_loot`, `hotkey_runs`, `render_jams`, `jam_entries`, `jam_votes`, `student_badges`, `portfolios`, `portfolio_items`, `site_events`). RLS is on with NO policies and grants are revoked, so the browser never queries them; every read/write goes through API routes wrapped by `lib/gamification/play-server.ts` (checks the session, then uses the service role; returns 503 when the migration is missing). Rules live in `lib/gamification/{hotkeys,jams,badges,portfolio,skill-tree}.ts`; A weekly jam is created lazily by `ensureWeeklyJam` when no published jam is planned (deterministic `48000000-...` id per week; unpublish to skip). UI in `components/play/`, constants shared with server pages in `components/play/play-config.ts`. Play lock: `/play`, `/skill-tree`, `/arcade`, `/jams`, `/jams/[jamId]`, `/quest`, and their APIs (`/api/arcade`, `/api/portfolio`, `/api/badges`, `/api/jams`, `/api/jams/[jamId]`, `/api/jams/current`, and full `/api/skill-tree`) open only after a student has active course entitlement (enrollment or unexpired subscription matching `required_plan_id`/fallback slug map) AND finishes all lessons of one published chapter (`getPlayAccess`/`requirePlayUser` in `play-server.ts`, `PlayGate` in the UI, staff and bypass emails skip it). `/api/skill-tree?courseId=...` checks `requireUser()` + course entitlement so `<LootVault>` stays available inside enrolled courses before Chapter 1 finishes. `JamBanner` (`components/play/jam-notice.tsx`) renders only on `/dashboard` once Play is unlocked (not on `/student-work`). `/portfolio/*` and `/badges/*` remain public share links. Play is linked from the student dashboard and the learning-path menu, never from the site header or footer. Loot files are released only by `GET /api/loot/[lootId]` after access + chapter completion. Uploads use the public `student-uploads` bucket. Tracking: `components/tracking/site-tracker.tsx` -> `/api/track` -> `site_events` (pruned after 180 days if pg_cron is on) -> `get_site_traffic(p_days)` in the admin Website Traffic tab.
- **Hotkey Arcade config**: admins edit software, shortcuts, game length and pass score in the admin Hotkey Arcade tab (`components/admin/arcade-panel.tsx` -> `/api/admin/arcade`). One JSON row in `arcade_config` (migration `20270103000000`, RLS on, no policies) with a `version` check against lost updates. `loadArcadeConfig` falls back to `DEFAULT_ARCADE_CONFIG` in `lib/gamification/hotkeys.ts` when the row or table is missing. `hotkey_runs.shortcut_ids` stores a full copy of the questions, so edits never change a running game.
- **Portfolio Quest admin**: `components/admin/portfolio-panel.tsx` -> `/api/admin/portfolios` (migration `20270104000000`). `portfolio_hidden.target_id` is a student id (whole portfolio) or an item id (one render); read it through `loadHiddenIds` in `lib/gamification/portfolio-store.ts` wherever student portfolios are shown publicly. `play_settings` holds the number of renders the quest needs.
- **Course Telegram groups**: one invite link per course in `course_telegram_groups` (migration `20270102000000`, RLS on, no policies, service role only). `GET /api/course-groups` returns links only for courses the student can open; admins edit the link on the course edit page (`/api/admin/courses/telegram`). Never commit real invite links.
- **Course chatbot**: docs index in `docs/chatbot/README.md` (architecture, API, DB, security, testing, delivery checklist). Bilingual (EN/KM) flow: `components/chatbot/{ChatWidget,chat-client}` -> `POST /api/chat` (`no-store`, `nosniff`, `no-referrer`; `UpstashRestChatRateLimiter` or in-memory fallback via `lib/chatbot/rate-limiter.ts`) -> `lib/chatbot/chat-service.ts` -> stateless anon Supabase client (`lib/chatbot/course-service.ts`, zero mock fallback, zero caching, `is_published = true`) -> DeepSeek Flash (`lib/ai/deepseek.ts`, server-only) -> `lib/chatbot/response-service.ts` (validates prices/durations strictly against structured DB course fields; falls back to `buildFactAnswer()` on mismatch or unsafe output). Never import `lib/supabase/db.ts`, `lib/supabase/server.ts`, or `lib/ai/*` into client components. UI hidden on paths in `components/chatbot/chat-visibility.ts`.

## Supabase workflow

No local CLI config. Schema changes are raw SQL pasted into the remote SQL editor:

- `supabase/migrations/schema.sql` + dated migrations are the source of truth; seed via `supabase/seed.sql` + `database_seed_instructions.md`.
- End DDL with `NOTIFY pgrst, 'reload schema';`.
- RPCs added so far: `get_course_curriculum(slug)` public metadata preview; `get_lesson_video(uuid)` gated video URL; `ensure_lesson_exercise(uuid,text)` student-safe lab autorescue.
- Avatars bucket policies live in migration `20260824000001`.

## Conventions

- shadcn/ui ("new-york") primitives in `components/ui`; add via CLI.
- Admin pages wrap their content in `components/admin/admin-shell.tsx` (left menu, `/admin?tab=x` links); no site header or footer there. Student pages use `components/dashboard/dashboard-rail.tsx`.
- Most `components/` are client components; server components mainly under `app/`.
- Tailwind v4 CSS-first config in `app/globals.css`; Poppins via next/font.
- react-icons must render through `components/render-icon.tsx` (upstream IconType typing breaks JSX under React 19 types).
- `scratch/` holds ad-hoc DB inspection scripts using the service-role key from `.env`; not part of the app.
- Frontend contracts + DB shape docs live in `structure/` (partially pre-Supabase; trust code first).

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
