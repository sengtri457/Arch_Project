# Architecture Audit — Course Information Chatbot Integration

**Issue:** `#64` (`Issue 01: Audit Existing Architecture for Course Chatbot Integration`)  
**Phase:** Phase 1 — Repository Audit and Planning  
**Audit Status:** Complete (Docs-Only Audit — No Application, Dependency, or Database Changes)  
**Audited Branch / Commit:** `origin/development` @ `529848b` (post PR `#117`, merged `2026-12-31T11:22:51Z`)  
**Reference Specification:** `docs/chatbot/COURSE_CHATBOT_IMPLEMENTATION.md` (PR `#80`)  
**Target Architecture:** Next.js 16 App Router + Supabase PostgreSQL Direct Queries + DeepSeek Flash  

> [!IMPORTANT]
> **Critical Baseline Discovery (`529848b`):** While preparing this audit, **PR `#117` (`daline-work-branch`, authored by `rensodalin`)** merged into `development` (`529848b`). That merge already added a working MVP course chatbot (commit `90de963`: `app/api/chat/route.ts`, `components/chatbot/*`, `lib/ai/*`, `lib/chatbot/*`, `lib/validations/chat-schema.ts`, `tests/unit/chatbot.test.ts`, `.env.example`, `AGENTS.md`, and `zod` `^4.6.7`), plus Gamification v2 and site tracking (`20261231000000_gamification_v2.sql`). Meanwhile, GitHub Issues `#64`–`#79` remain `OPEN`. Section 8 provides a full issue-by-issue reconciliation and concrete gap audit of PR `#117`.

---

## 1. Executive Summary & Architecture Baseline

This audit reconciles `docs/chatbot/COURSE_CHATBOT_IMPLEMENTATION.md` and legacy documentation (`structure/data_models.md`, `structure/api_endpoints.md`) against the **actual** ArchTipsBox repository state on `origin/development` (`529848b`).

The approved MVP architecture remains unchanged:
- **Direct Supabase PostgreSQL queries** (single source of truth for dynamic course facts; zero vector DB, zero embeddings, zero `pgvector`, zero fine-tuning, zero separate AI backend service, zero unnecessary DB migrations).
- **DeepSeek Flash** via server-only API credentials for structured intent classification and grounded natural-language answers.
- **Next.js 16 App Router** Route Handler (`POST /api/chat`) and client chat UI mounted from `components/chatbot/`.

### Reconciliation Matrix (`COURSE_CHATBOT_IMPLEMENTATION.md` & Legacy Docs vs Actual Repo at `529848b`)

| Area | Handoff Doc / Legacy Docs Assumption | Actual Repository State (`529848b`) | Impact / Action |
|---|---|---|---|
| **Course primary key** | `id` (`structure/data_models.md`: `VARCHAR(100)`) | `course_id` (`UUID PRIMARY KEY DEFAULT gen_random_uuid()`) | Always query `course_id`; map cleanly to public DTO `id`. |
| **Course difficulty** | `level` (`COURSE_CHATBOT_IMPLEMENTATION.md` / mocks) | `difficulty` (`TEXT CHECK (difficulty IN ('beginner', 'intermediate', 'advanced'))`) | Map DB `difficulty` explicitly; `lib/courses-data.ts` uses `level`. |
| **Course price** | Formatted string (`"$49.99"`) or separate `currency` column | `price NUMERIC(10, 2) NOT NULL DEFAULT 49.99` (implicit USD; no `currency` column) | Format USD from numeric DB value; do not fabricate currency columns. |
| **Course URL pattern** | `/courses/react-development` (example) | Canonical `/courses/[slug]` (`slug UNIQUE NOT NULL`). Sub-routes: `/courses/[slug]/modules`, `/courses/[slug]/modules/[moduleId]`, `/courses/[slug]/[lessonId]` | Always emit `/courses/${slug}` for source references. |
| **Instructor** | Possibly linked profile entity | `courses.instructor TEXT DEFAULT 'Bun Sambath'` (plain text column, **not** an FK to `public.profiles`) | Read `courses.instructor` only; never query `public.profiles`. |
| **Prerequisites** | Free-text `prerequisites` column assumed missing | Still **no free-text `prerequisites` column**. However, Gamification v1 (`20261230000000_gamification_v1.sql`) added nullable `courses.prerequisite_course_id UUID REFERENCES public.courses(course_id) ON DELETE SET NULL` with self-reference check (`courses_no_self_prerequisite`) and cycle trigger (`trg_prevent_course_prerequisite_cycle`, `20261230010000_gamification_qa_hardening.sql`), managed via `PUT /api/admin/courses/prerequisite` | Resolve linked prerequisite **only** if that prerequisite course is published; otherwise report unavailable/not published. Still note no free-text skill/hardware prerequisites exist. |
| **Course showcase projects** | Not mentioned in handoff spec | `20261230020000_course_showcase_projects.sql` added `courses.showcase_projects JSONB NOT NULL DEFAULT '[]'::jsonb` (validated in `lib/courses/showcase.ts`, managed via `PUT /api/admin/courses/showcase`) | Optional future enrichment; not required for MVP core retrieval. |
| **Real catalog domain** | React / Angular examples | Architectural visualization masterclasses: **D5 Masterclass**, **Enscape Masterclass**, **InDesign Masterclass**, **Photoshop Masterclass** | Prompts, suggestions, docs, and tests must reflect ArchViz courses. |
| **Component directory** | `app/components/chatbot/` | `components/` at repo root (`app/components/` does **not** exist; `components.json` maps `@/components` and `@/components/ui`) | All chatbot UI lives in `components/chatbot/`. |
| **`next.config.mjs`** | `AGENTS.md` states `next.config.mjs` ignores TS/ESLint build errors | `next.config.mjs` actually sets `typescript: { ignoreBuildErrors: false }`, `images: { unoptimized: true }`, and permanent redirects `/index` & `/index.html` → `/` | Keep running `pnpm typecheck && pnpm lint && pnpm test` explicitly. |
| **Schema file drift** | Single `schema.sql` assumed complete | `supabase/migrations/schema.sql` mirrors Gamification v1 & QA hardening, but **omits** `introduction_url`, `gumroad_url`, `showcase_projects`, `course_modules`, `lessons.module_id`, and `lessons.thumbnail_url` | Treat `schema.sql` + all dated migration files (34 `.sql` files total) together as authoritative. |
| **Legacy `structure/*.md`** | `structure/data_models.md`, `structure/api_endpoints.md` | Pre-Supabase docs describing normalized `project_details`/`project_gallery`, Mongoose schemas, `VARCHAR` prices, and non-existent `/api/projects` or `/api/courses` list routes | Do not rely on `structure/*.md`; trust live SQL migrations and code. |

---

## 2. Verified Repository Stack, Tooling & Test Baseline

Verified directly from `package.json`, `tsconfig.json`, `eslint.config.mjs`, and `vitest.config.mts`:

| Tool / Package | Verified Version / Config | Notes |
|---|---|---|
| **Framework** | `next` `16.3.3` (App Router) | Route Handlers under `app/api/`. |
| **UI Runtime** | `react` `19.2.0`, `react-dom` `19.2.0` | `react-icons` (`^5.5.0`) must render via `components/render-icon.tsx`. |
| **Language** | `typescript` `5.9.3` (`strict: true`) | Path alias `@/*` → `./*` (`tsconfig.json`). |
| **Styling & Icons** | `tailwindcss` `^4.1.9` (`@tailwindcss/postcss`, `tw-animate-css`), `lucide-react` `^0.454.0` | CSS-first theme in `app/globals.css`. |
| **Backend & State** | `@supabase/supabase-js` `^2.48.0`, `@supabase/ssr` `^0.5.2`, `@tanstack/react-query` `^5.102.6` | Supabase Auth + PostgreSQL + RLS. |
| **Validation** | `zod` `^4.6.7` | **Added in PR `#117`** (`package.json` + `pnpm-lock.yaml`). Run `pnpm install` locally after pulling `529848b`. |
| **AI SDK** | `openai` **not installed** | PR `#117` uses native `fetch` in `lib/ai/deepseek.ts`. |
| **Package Manager** | `pnpm@10.10.0` (pinned via `packageManager`) | Use `pnpm` only. |
| **Testing** | `vitest` `^5.0.2` (`vitest.config.mts`: `environment: 'node'`, `globals: true`, `@` → `./`) | **27** `tests/unit/*.test.ts` files (incl. `tests/unit/chatbot.test.ts` from PR `#117`). |
| **Linting** | `eslint` `^9.39.5` flat config (`eslint.config.mjs`) | Ignores `node_modules/`, `.next/`, `out/`, `supabase/functions/`, `scratch/`, `scripts/`, `.agents/`. `@typescript-eslint/no-explicit-any` is globally `off`; chatbot public contracts should still avoid `any`. |

Available scripts (`package.json`): `pnpm dev`, `pnpm build` (chains `node scripts/remove-large-files.js`), `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm test:watch`.

---

## 3. Verified Supabase Database Schema & Column Allowlist

### 3.1 `public.courses`

Sources: `schema.sql`, `20260821000000_add_missing_schema_and_tables.sql`, `20260826000004_ensure_course_duration_lessons.sql`, `20260827213000_add_course_introduction.sql`, `20261102000000_add_course_gumroad_url.sql`, `20261230000000_gamification_v1.sql`, `20261230010000_gamification_qa_hardening.sql`, `20261230020000_course_showcase_projects.sql`.

| Column | SQL Type / Default / Constraint | Source | Chatbot Policy |
|---|---|---|---|
| `course_id` | `UUID PRIMARY KEY DEFAULT gen_random_uuid()` | `schema.sql` | **ALLOW** (public ID) |
| `title` | `TEXT NOT NULL` | `schema.sql` | **ALLOW** |
| `slug` | `TEXT UNIQUE NOT NULL` | `schema.sql` | **ALLOW** (builds `/courses/[slug]`) |
| `description` | `TEXT` | `schema.sql` | **ALLOW** (untrusted data — isolate in prompt) |
| `thumbnail_url` | `TEXT` | `schema.sql` | **EXCLUDE** (UI media only; unneeded in LLM context) |
| `required_plan_id` | `INT REFERENCES public.subscription_plans(plan_id)` | `schema.sql` | **EXCLUDE** (internal entitlement tier) |
| `difficulty` | `TEXT CHECK (difficulty IN ('beginner', 'intermediate', 'advanced'))` | `schema.sql` | **ALLOW** |
| `software_used` | `TEXT` | `schema.sql` | **ALLOW** |
| `price` | `NUMERIC(10, 2) NOT NULL DEFAULT 49.99` | `schema.sql` / `20260821000000` | **ALLOW** (exact numeric USD) |
| `category` | `TEXT` | `schema.sql` / `20260821000000` | **ALLOW** |
| `duration` | `TEXT` | `schema.sql` / `20260821000000` / `20260826000004` | **ALLOW** |
| `features` | `JSONB DEFAULT '[]'` | `schema.sql` / `20260821000000` | **ALLOW** (filter to strings) |
| `instructor` | `TEXT DEFAULT 'Bun Sambath'` | `schema.sql` / `20260821000000` | **ALLOW** (plain text; not FK) |
| `students` | `INT DEFAULT 0` | `schema.sql` / `20260821000000` | **OPTIONAL** (omit if not needed) |
| `lessons` | `INT DEFAULT 0` | `schema.sql` / `20260821000000` / `20260826000004` | **ALLOW** (watch `0` vs `null` coercion) |
| `is_published` | `BOOLEAN DEFAULT false` | `schema.sql` | **FILTER ONLY** (always `.eq('is_published', true)`) |
| `introduction_url` | `TEXT` | `20260827213000` | **EXCLUDE** |
| `gumroad_url` | `TEXT` | `20261102000000` | **EXCLUDE** (payment/checkout out of MVP scope) |
| `prerequisite_course_id` | `UUID REFERENCES public.courses(course_id) ON DELETE SET NULL` | `20261230000000` (+ trigger `20261230010000`) | **RESOLVE IF PUBLISHED** (never leak unpublished course title) |
| `showcase_projects` | `JSONB NOT NULL DEFAULT '[]'::jsonb` | `20261230020000` | **EXCLUDE** (optional future enrichment) |
| `created_at` | `TIMESTAMPTZ DEFAULT now()` | `schema.sql` | **EXCLUDE** |

> Note: There is **no** free-text `prerequisites` column and **no** `currency` column on `public.courses`.

### 3.2 `public.course_modules`

Source: `20260910000001_add_course_modules.sql`.

| Column | SQL Type / Default | Chatbot Policy |
|---|---|---|
| `module_id` | `UUID PRIMARY KEY DEFAULT gen_random_uuid()` | **ALLOW** (internal/DTO key) |
| `course_id` | `UUID NOT NULL REFERENCES public.courses(course_id) ON DELETE CASCADE` | **ALLOW** |
| `title` | `TEXT NOT NULL` | **ALLOW** |
| `description` | `TEXT` | **ALLOW** (untrusted data) |
| `cover_image_url` | `TEXT` | **EXCLUDE** |
| `order_index` | `INT NOT NULL DEFAULT 1` | **ALLOW** (ordering) |
| `is_published` | `BOOLEAN DEFAULT true` | **FILTER ONLY** (require parent `courses.is_published = true` AND `course_modules.is_published = true`) |
| `created_at` | `TIMESTAMPTZ DEFAULT now()` | **EXCLUDE** |

### 3.3 `public.lessons`

Sources: `schema.sql`, `20260823000000_phase_a_security_hardening.sql`, `20260826000002_grant_lessons_downloadable_asset_url.sql`, `20260909000000_add_lesson_thumbnail_url.sql`, `20260910000000_fix_lessons_curriculum_permissions.sql`, `20260910000001_add_course_modules.sql`.

| Column | SQL Type / Default | Chatbot Policy |
|---|---|---|
| `lesson_id` | `UUID PRIMARY KEY DEFAULT gen_random_uuid()` | **ALLOW** (metadata only) |
| `course_id` | `UUID NOT NULL REFERENCES public.courses(course_id) ON DELETE CASCADE` | **ALLOW** |
| `module_id` | `UUID REFERENCES public.course_modules(module_id) ON DELETE SET NULL` | **ALLOW** (via RPC only — see Section 4) |
| `title` | `TEXT NOT NULL` | **ALLOW** |
| `duration_minutes` | `INT NOT NULL` | **ALLOW** (public syllabus metadata) |
| `order_index` | `INT NOT NULL` | **ALLOW** (ordering) |
| `is_preview` | `BOOLEAN DEFAULT false` | **ALLOW** (public syllabus metadata) |
| `thumbnail_url` | `TEXT` | **EXCLUDE** (UI media only) |
| `video_source_type` | `TEXT NOT NULL` | **NEVER EXPOSE** (restricted) |
| `video_external_id` | `TEXT NOT NULL` | **NEVER EXPOSE** (paid video ID) |
| `video_url` *(legacy RPC alias)* | Alias of `video_external_id` in pre-`20261230010000` `get_course_modules` | **NEVER EXPOSE** (paid video ID) |
| `downloadable_asset_url` | `TEXT` | **NEVER EXPOSE** (paid asset URL) |

### 3.4 Forbidden / Out-of-Scope Tables

The chatbot must **never** query, join, or expose rows from:
- **Core / Private / Admin tables:** `profiles`, `course_enrollments`, `pending_enrollments`, `lesson_progress`, `payment_transactions`, `user_subscriptions`, `exercises`, `exercise_submissions`, `certificates`, `contact_messages`, `user_active_devices`, `promo_codes`, `student_course_history`.
- **Gamification v1 tables (`20261230000000`):** `module_quizzes` (contains quiz answer keys; `REVOKE ALL FROM anon`), `quiz_attempts`, `xp_events`.
- **Gamification v2 & Site Tracking tables (`20261231000000_gamification_v2.sql`, added in PR `#117`):** `module_loot`, `hotkey_runs`, `render_jams`, `jam_entries`, `jam_votes`, `student_badges`, `portfolios`, `portfolio_items`, `site_events` (RLS enabled with no policies; grants revoked).

---

## 4. Authentication, RLS Policies, RPC Caveats & Admin Update Flow

### 4.1 Middleware Scope (`middleware.ts`)
- `config.matcher = ["/dashboard/:path*", "/admin/:path*"]`.
- Public course pages (`/courses/*`) and API routes (`/api/chat`) are **not** intercepted by `middleware.ts`.

### 4.2 Table RLS & Column Grants Audit

| Table | Verified Policy / Grant State | Risk & Chatbot Rule |
|---|---|---|
| `public.courses` | `"Public can view published courses"` (`SELECT USING (is_published = true)`) + `"Admins and instructors manage courses"` (`ALL USING (public.is_instructor_or_admin(auth.uid()))`) | Reusing cookie-based `lib/supabase/server.ts` risks inheriting an admin/instructor session and returning unpublished courses. Always use a **stateless `anon` client** (`persistSession: false`) **plus** explicit `.eq('is_published', true)`. |
| `public.course_modules` | `"Public can view published course modules"` (`SELECT USING (is_published = true)`) | Policy does **not** join `courses.is_published = true`. Verify the parent course is published first before querying or returning modules. |
| `public.lessons` | `20260823000000` dropped public SELECT and created `"Authenticated users can view lesson metadata" FOR SELECT TO authenticated USING (true)` only. `20260910000000` granted column-level `SELECT` to `anon` **without** adding an `anon` RLS `SELECT` policy. `20260910000001` added `module_id` with **no** column `SELECT` grant. | Direct stateless `anon` `.from('lessons')` queries return **0 rows under RLS** (and fail if selecting `module_id`). Public syllabus retrieval must go through `SECURITY DEFINER` RPCs behind parent publication checks and strict field allowlisting. |

### 4.3 RPC Caveats

1. **`public.get_course_modules(p_slug text)`**
   - Evolution: `20260910000001_add_course_modules.sql` → `20261104000000_fix_course_modules_lesson_thumbnail.sql` → hardened in `20261230010000_gamification_qa_hardening.sql`.
   - Enforces `c.is_published = true AND m.is_published = true`.
   - **Critical caveat:** `20261230010000` removed `video_external_id` and `video_url`, **but still returns `downloadable_asset_url` and `video_source_type`** inside the `lessons` JSONB array. Any Supabase environment that has **not** applied `20261230010000` yet still exposes `video_external_id` and `video_url` from `20261104000000`.
   - **Edge case:** Returns `[]` if a published course has lessons but zero published `course_modules` rows.
   - **Mandatory rule:** Allowlist only `{ module_id, course_id, title, description, order_index }` and per-lesson `{ lesson_id, title, duration_minutes, order_index, is_preview }`. Discard all other JSONB keys.

2. **`public.get_course_curriculum(p_slug text)`**
   - Evolution: `20260824000000_phase_b_curriculum_rpc.sql` → `20260909000000_add_lesson_thumbnail_url.sql` → `20260910000000_fix_lessons_curriculum_permissions.sql`.
   - **Critical regression:** `20260910000000` **dropped `AND c.is_published = true`** and added `downloadable_asset_url` to the return table.
   - **Mandatory rule:** Never call on unverified slugs/IDs. Only use as a fallback for module-less courses **after** verifying `courses.is_published = true` via stateless `anon` query, and strictly strip `downloadable_asset_url` and `thumbnail_url`.

### 4.4 Admin Course Update Flow (Dynamic Data Verification)
- `app/admin/courses/[courseId]/edit/page.tsx` updates core course columns (`title`, `slug`, `description`, `price`, `difficulty`, `duration`, `instructor`, `category`, `software_used`, `features`, `lessons`, `is_published`, `introduction_url`, `gumroad_url`) directly from the browser client via `supabase.from('courses').update(payload)` **without** calling Next.js `revalidateTag('courses')`.
- Prerequisites update via `PUT /api/admin/courses/prerequisite` (no `revalidateTag`).
- Showcase projects update via `PUT /api/admin/courses/showcase` (revalidates `courses` tag + paths).
- Therefore, `POST /api/chat` must keep `export const dynamic = "force-dynamic"`, use `cache: "no-store"` on Supabase fetches, and never use `unstable_cache` — guaranteeing admin edits reflect immediately on the next student question (BR-01, BR-02, BR-09).

---

## 5. Reusable Services, Helpers & Anti-Patterns to Avoid

| Path | Verdict | Reason |
|---|---|---|
| `lib/supabase/server.ts` | **DO NOT REUSE** (for public chatbot queries) | Reads request cookies → can inherit admin/instructor RLS privileges and leak unpublished courses. |
| `lib/supabase/db.ts` | **DO NOT REUSE** (for chatbot truth) | `getCourses`, `getCourseBySlug`, `getCourseLessons`, `getCourseModules` fall back to `mockCourses` / `d5Modules`; `getCourseLessons` Tier 2 selects `video_external_id` and `video_source_type`. |
| `lib/supabase/cached-queries.ts` | **DO NOT REUSE** | Uses `unstable_cache` with `revalidate: 3600`, violating BR-09 (real-time admin updates). |
| `app/api/courses/[courseId]/lessons/route.ts` | **DO NOT REUSE / CALL** | Uses `SUPABASE_SERVICE_ROLE_KEY`, omits `is_published` check, selects `video_external_id` & `video_source_type`. |
| `app/api/courses/[courseId]/modules/route.ts` | **DO NOT REUSE / CALL** | Uses `SUPABASE_SERVICE_ROLE_KEY` and falls back to `d5Modules`. |
| `app/courses/[slug]/page.tsx` (`anonClient`) | **Reference pattern** | Stateless anon client (`persistSession: false`, `autoRefreshToken: false`, `db: { retry: false }`, `AbortSignal.timeout(...)`) — omit `unstable_cache` and mock fallbacks. |
| `lib/rate-limit.ts` (`rateLimit`, `getClientIp`) | **Reusable for MVP** | Reused by `app/api/contact/route.ts` and PR `#117`'s `app/api/chat/route.ts`. Limitation: per-instance in-memory `Map` (`MAX_BUCKETS = 10_000`) resets on cold start and is not shared across Vercel serverless isolates. |
| `lib/courses-data.ts` | **Domain reference only** | Confirms ArchViz catalog structure; never use as runtime fallback data. |
| `components/ui/` | **Existing primitives** | Contains `button.tsx`, `input.tsx`, `textarea.tsx` only (shadcn/ui `new-york`). |

---

## 6. Dependencies & Environment Variables Status (`529848b`)

| Item | Status at `529848b` | Notes |
|---|---|---|
| `zod` | Installed in `package.json` (`^4.6.7`) & `pnpm-lock.yaml` (PR `#117`) | Local workspaces must run `pnpm install` after pulling `529848b` (otherwise `tests/unit/chatbot.test.ts` fails with `Cannot find package 'zod'`). |
| `openai` SDK | Not installed | PR `#117` uses native `fetch` in `lib/ai/deepseek.ts` — lightweight, zero extra dependencies, easy to mock in Vitest. |
| `DEEPSEEK_API_KEY` | Documented in `.env.example` (PR `#117`) | Server-only (no `NEXT_PUBLIC_` prefix). |
| `DEEPSEEK_BASE_URL` | Documented in `.env.example` (`https://api.deepseek.com`) | Server-only. |
| `DEEPSEEK_MODEL` | Documented in `.env.example` (`deepseek-flash`) | Server-only. |
| `CHATBOT_TIMEOUT_MS` / `CHATBOT_RATE_LIMIT_MAX` | **Not yet present** in `.env.example` or code | Issue `#66` mentions optional env-configurable timeout & rate-limit settings; currently hardcoded (`15_000` ms and `10`/min). |

---

## 7. Frontend Design System & Layout Integration Audit

- **Location:** `components/chatbot/` (matches root `components/` convention; `app/components/` does not exist).
- **Theme & Typography (`app/globals.css`, `app/layout.tsx`, `components.json`):**
  - Backgrounds: `#141414` (`--background`, `--card`), `#060010` (course pages), `#0B0714` (chat dialog), `zinc-950` / `zinc-900` / `zinc-850` (`#1e1e24`) / `zinc-800`.
  - Primary accent: `#9ACD32` (hover `#a6d93f` / `#8fbc2f`, dark foreground `#0A0E04` / `black`).
  - Font: `Poppins` (`--font-poppins`, weights 300–700 via `next/font/google`).
  - Base `--radius: 0rem` with explicit rounded utilities (`rounded-xl`, `rounded-2xl`, `rounded-full`) on cards/controls.
  - Global `html, body { overflow-x: hidden; }` — mobile drawer uses `inset-x-0 bottom-0 h-[85dvh]` to prevent horizontal overflow.
- **`ScrollToTopButton` Coordination (`components/scroll-to-top-button.tsx`, `app/layout.tsx`):**
  - `app/layout.tsx` mounts both `<ScrollToTopButton />` and `<ChatWidget />` globally.
  - `components/chatbot/chat-visibility.ts` hides the chat widget on `/admin*`, `/checkout*`, and `/courses/[slug]/*` classroom routes.
  - `ScrollToTopButton` dynamically shifts from `bottom-6 right-6` (when chat is hidden) to `bottom-28 right-6` (when chat launcher is visible) so the two buttons do not overlap.

---

## 8. Audit of PR `#117` (`daline-work-branch`, Commit `90de963`) vs Open Issues `#64`–`#79`

PR `#117` merged `28` chatbot-related files (`1,353` insertions, `7` deletions) into `development` (`529848b`). All 16 GitHub Issues (`#64`–`#79`) remain `OPEN`.

### 8.1 Issue-by-Issue Coverage Matrix

| Issue | Title | Status at `529848b` | Key Files Present |
|---|---|---|---|
| **#64** | Issue 01: Audit Existing Architecture | **Completed by this PR** | `docs/chatbot/ARCHITECTURE_AUDIT.md` *(new)* |
| **#65** | Issue 02: Define Chatbot Types and API Contracts | **Implemented — Gaps Noted** | `lib/chatbot/types.ts`, `lib/ai/types.ts` (uses `PublicCourse`/`PublicChapter` & `ChatIntent` union vs enum; lacks explicit `CourseLookupResult` union) |
| **#66** | Issue 03: Chatbot Configuration and Validation | **Partially Implemented — Gaps** | `lib/validations/chat-schema.ts`, `.env.example`, `package.json` (`zod`) (missing `lib/chatbot/config.ts`, `lib/chatbot/errors.ts`, `CHATBOT_TIMEOUT_MS`/`CHATBOT_RATE_LIMIT_MAX`, byte-size check, `.trim().min(1)` on history content) |
| **#67** | Issue 04: Published Course Retrieval Service | **Implemented — Needs Test Verification** | `lib/chatbot/course-service.ts` (`getPublishedCourses`, `matchCourses`, `selectCourses`, stateless anon client, `cache: "no-store"`, no mock fallback) |
| **#68** | Issue 05: Course Information Retrieval | **Partially Implemented — Gaps** | `lib/chatbot/course-service.ts` (`getCourseChapters` lacks module-less fallback and strips `duration_minutes`/`is_preview`) |
| **#69** | Issue 06: Course Comparison and Data Formatting | **Implemented — Needs Verification** | `lib/chatbot/context-builder.ts`, `lib/chatbot/chat-service.ts` |
| **#70** | Issue 07: Integrate DeepSeek Flash | **Implemented — Compatibility Check Needed** | `lib/ai/deepseek.ts`, `lib/ai/prompts.ts` (verify `thinking: { type: "disabled" }` against live API) |
| **#71** | Issue 08: Intent Detection and Context Resolution | **Implemented — Needs Expanded Tests** | `lib/chatbot/intent-service.ts`, `lib/ai/prompts.ts`, `chat-visibility.ts` (`pageCourse`) |
| **#72** | Issue 09: Grounded Response Generation | **Partially Implemented — Gaps** | `lib/chatbot/response-service.ts` (price guard false-positive on user budget; fragile `answer.includes(c.title)` source filter) |
| **#73** | Issue 10: Implement `POST /api/chat` | **Implemented — Hardening Gaps** | `app/api/chat/route.ts` |
| **#74** | Issue 11: Chat API Security and Rate Limiting | **Partially Implemented — Gaps** | `app/api/chat/route.ts`, `lib/rate-limit.ts` (in-memory `Map`, no `Content-Type` check, `request.text()` before byte limit) |
| **#75** | Issue 12: Build Course Chatbot Interface | **Implemented — Minor UX Gaps** | `components/chatbot/*`, `components/scroll-to-top-button.tsx` (no visible character counter) |
| **#76** | Issue 13: Integrate Frontend with Chat API | **Implemented — Needs Verification** | `components/chatbot/ChatWidget.tsx`, `app/layout.tsx` (abort/reset, `pageCourse`, retry button) |
| **#77** | Issue 14: Add Chatbot Unit and Integration Tests | **Partially Implemented — Gaps** | `tests/unit/chatbot.test.ts` (12 baseline tests; needs `pnpm install` locally + deeper coverage) |
| **#78** | Issue 15: Security and Accuracy Testing | **Not Verified** | Needs live DB dynamic Tests A/B/C, prompt-injection tests, live DeepSeek verification |
| **#79** | Issue 16: Documentation and Delivery Checklist | **Not Started** | Only `COURSE_CHATBOT_IMPLEMENTATION.md` & `ARCHITECTURE_AUDIT.md` exist; 7 delivery docs pending |

### 8.2 Verified Gaps & Findings in PR `#117`

1. **Module-less courses & lesson metadata (`lib/chatbot/course-service.ts`, Issues `#68`/`#69`):** `getCourseChapters` only calls `rpc("get_course_modules")`, returning `[]` if a published course has lessons without `course_modules` rows (no safe fallback to `get_course_curriculum` after confirming `is_published = true`). It also discards `duration_minutes` and `is_preview`.
2. **DeepSeek `thinking: { type: "disabled" }` compatibility (`lib/ai/deepseek.ts`, Issue `#70`):** Hardcoded on every request to `${baseUrl}/chat/completions`. Confirm whether the target DeepSeek Flash / OpenAI-compatible endpoint accepts `thinking` or rejects it with HTTP `400`. `TIMEOUT_MS` (`15_000`) and `QUESTIONS_PER_MINUTE` (`10`) are also hardcoded instead of env-configurable.
3. **Request size & `Content-Type` hardening (`app/api/chat/route.ts`, Issues `#66`/`#74`):** Calls `request.text()` before checking length when `Content-Length` is omitted/chunked, checks UTF-16 `.length` instead of UTF-8 byte length, does not check `Content-Type: application/json`, and relies on per-isolate in-memory `Map` rate limiting (`lib/rate-limit.ts`).
4. **Price grounding guard false-positive & `0` lesson count coercion (`lib/chatbot/response-service.ts`, `course-service.ts`, Issue `#72`):** `usesOnlyKnownValues` allows durations repeated from the user's message (`[...findDurations(context), ...findDurations(message)]`) but does **not** allow prices stated in the user's message (e.g., *"My budget is $100"*), causing valid answers referencing `$100` to be replaced by the fallback list. Also `toCourse` maps `lessonCount: row.lessons || null`, turning `0` into `null`.
5. **Source reference matching fragility (`lib/chatbot/chat-service.ts`, Issue `#72`/`#73`):** `courses.filter((c) => answer.includes(c.title))` is a case-sensitive exact-title substring check and can drop relevant source links when titles are paraphrased or transliterated in Khmer answers.
6. **History content validation (`lib/validations/chat-schema.ts`, Issue `#66`):** `history[i].content` uses `z.string().max(MAX_HISTORY_LENGTH)` without `.trim().min(1)`, permitting empty/whitespace-only history turns.
7. **Minor UI contract gaps (`components/chatbot/`, Issues `#75`/`#76`):** `ChatInput.tsx` enforces `maxLength={1000}` without displaying a visible character counter; `ChatSuggestions.tsx` uses generic prompts instead of explicit ArchTipsBox course names; `ChatWidget.tsx` silently drops an unanswered failed user turn when the user sends a new question and does not format `Retry-After` countdowns.
8. **Test suite coverage & local dependency gap (`tests/unit/chatbot.test.ts`, Issues `#77`/`#78`):** Running `pnpm vitest run tests/unit/chatbot.test.ts` before `pnpm install` fails with `Cannot find package 'zod'`. Beyond the existing baseline tests, dedicated tests are still needed for: prompt-injection isolation (user message & poisoned DB `description`), malformed classifier JSON retry & double-failure handling, explicit stripping of `downloadable_asset_url` / `video_external_id` / `video_source_type`, module-less course fallback, `COURSE_PREREQUISITES` (published vs `NULL` vs unpublished), `COURSE_DURATION`/`COURSE_LEVEL`/`INSTRUCTOR_INFO`, oversized chunked bodies, and dynamic description update verification (Test B).
9. **Missing Documentation Suite (`docs/chatbot/`, Issue `#79`):** None of `README.md`, `ARCHITECTURE.md`, `API.md`, `DATABASE.md`, `SECURITY.md`, `TESTING.md`, or `IMPLEMENTATION_PLAN.md` exist yet.

---

## 9. Technical Risks Register & Open Clarification Questions

### 9.1 Risk Register

| # | Risk | Severity | Evidence | Mitigation | Target Issue |
|---|---|---|---|---|---|
| R1 | **Unpublished lesson leak via `get_course_curriculum`** | High | `20260910000000` dropped `AND c.is_published = true` and added `downloadable_asset_url`. | Only call after stateless `anon` check confirms `courses.is_published = true`; strip restricted keys. | `#68`, `#78` |
| R2 | **Restricted video/asset fields in `get_course_modules`** | High | `20261230010000` still returns `downloadable_asset_url` & `video_source_type`; un-migrated DBs still return `video_external_id` & `video_url`. | Explicit field allowlist in `course-service.ts`; verify with automated stripping tests. | `#68`, `#77`, `#78` |
| R3 | **Admin RLS privilege escalation** | High | `lib/supabase/server.ts` reads cookies; `courses` policy grants staff read on unpublished rows. | Keep stateless `anon` client (`persistSession: false`) + explicit `.eq('is_published', true)`. | `#67`, `#74` |
| R4 | **Stale/mock course facts** | High | `lib/supabase/db.ts` falls back to `mockCourses`; `cached-queries.ts` caches 1 hour; admin edit page skips `revalidateTag`. | Keep `force-dynamic`, `cache: "no-store"`, zero mock fallbacks. | `#67`, `#78` |
| R5 | **DeepSeek API request rejection (`thinking` param)** | Medium | `lib/ai/deepseek.ts` hardcodes `thinking: { type: "disabled" }`. | Verify live endpoint response; adjust payload or gate behind config if rejected. | `#70`, `#78` |
| R6 | **Serverless rate-limit bypass across isolates** | Medium | `lib/rate-limit.ts` uses per-process in-memory `Map`. | Document MVP constraint or add shared persistent store (Upstash Redis / Supabase). | `#74` |
| R7 | **Prompt injection via user input or DB text** | Medium | Untrusted `courses.description` & `course_modules.description` injected into system prompt JSON. | Keep strict rule isolation, structured JSON validation, numeric grounding guard, and injection tests. | `#72`, `#77`, `#78` |
| R8 | **Price grounding guard false-positives** | Low–Med | `usesOnlyKnownValues` doesn't allow user-mentioned budget prices. | Consider allowing user-mentioned numbers carefully or tuning fallback behavior. | `#72`, `#77` |
| R9 | **Missing `prerequisites` free-text column** | Low | `courses` has `prerequisite_course_id` only. | Clearly state course-level prereq when published; never fabricate skill/software prerequisites. | `#68`, `#79` |
| R10 | **Local env drift (`zod` / `DEEPSEEK_API_KEY`)** | Low | `zod` added in PR `#117`; `DEEPSEEK_API_KEY` absent locally/unverified. | Run `pnpm install`; document Vercel env setup & smoke checks. | `#66`, `#79` |

### 9.2 Open Clarification Questions for Review (Before Next Issue)

1. **Sequencing after PR `#117`:** Since PR `#117` already merged an initial chatbot onto `development`, should we execute remaining issues as **focused gap-closure / hardening PRs** targeting only the verified gaps above (closing already-satisfied issues after verification) and then complete `#77` (Tests), `#78` (Security & Accuracy QA), and `#79` (Final Docs & Delivery Checklist)?
2. **DeepSeek `thinking: { type: "disabled" }` & `DEEPSEEK_MODEL`:** Please confirm the exact DeepSeek API endpoint/model you will use in staging/production (`deepseek-flash` vs `deepseek-chat`) and whether it accepts `thinking: { type: "disabled" }`.
3. **Serverless Rate-Limit Strategy:** Keep `lib/rate-limit.ts` in-memory `Map` for MVP (documented limitation) or integrate a shared store (e.g., Upstash Redis or Supabase-backed table) during Issue `#74`?
4. **Public vs Authenticated `POST /api/chat`:** Confirm keeping `/api/chat` public (as implemented in PR `#117`, matching `middleware.ts` and the public course catalog) with IP rate limiting.
5. **Module-less courses & lesson metadata:** Should `getCourseChapters` add a safe verified-published fallback to `get_course_curriculum` (stripping `downloadable_asset_url`) and return `duration_minutes` / `is_preview` for `COURSE_CONTENT` questions?
6. **Bilingual Khmer + English support:** PR `#117` added Khmer fixed replies and Khmer digit/currency/duration checks. Confirm keeping Khmer + English as an officially supported MVP requirement and expanding test coverage for it.

---

## 10. Issue `#64` Acceptance Criteria Checklist

- [x] Existing repository architecture is documented and reconciled with `docs/chatbot/COURSE_CHATBOT_IMPLEMENTATION.md` (and updated for `origin/development` @ `529848b` / PR `#117`).
- [x] Actual database table names, column names, types, RLS policies, and RPC caveats are verified directly against `supabase/migrations/schema.sql` and dated migrations.
- [x] Reusable services/components, anti-patterns, and dependency/environment status (`zod`, native `fetch`, `DEEPSEEK_*`) are explicitly identified.
- [x] Technical risks, PR `#117` gaps, and open clarification questions are recorded for subsequent issues.
- [x] **No application source code, `package.json`, `.env*`, database schema, or migration changes were made in this audit PR.**

### Verification Evidence
- Branch: `docs/chatbot-01-architecture-audit` (branched cleanly from `origin/development` @ `529848b`).
- Only file added: `docs/chatbot/ARCHITECTURE_AUDIT.md`.
- Baseline Vitest observation: running `pnpm vitest run tests/unit/chatbot.test.ts` confirmed `zod` must be installed via `pnpm install` locally after pulling PR `#117`.
