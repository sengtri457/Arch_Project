# Chatbot Database Access

## Zero-Migration Confirmation

The Course Information Chatbot requires **zero database migrations**, **zero new tables**, **zero `pgvector` extensions**, and **zero changes to existing RLS policies**. It reads exclusively from existing public course tables and syllabus RPCs.

## Stateless Anon Supabase Client

`createPublicSupabaseClient()` in `lib/chatbot/course-service.ts` builds a fresh, stateless `anon` client:

- Uses `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` only.
- `auth: { persistSession: false, autoRefreshToken: false }`.
- Custom `fetch` wrapper with `cache: "no-store"` and `AbortSignal.timeout(8_000)`.
- **Never** uses `SUPABASE_SERVICE_ROLE_KEY`, `lib/supabase/server.ts` (cookie/admin session risk), `lib/supabase/db.ts` (mock fallback risk), `lib/courses-data.ts`, or `unstable_cache`.

Every query also applies `.eq("is_published", true)` explicitly in addition to RLS.

## Allowlisted Tables & Columns

### `public.courses`

Queried via `PUBLIC_COURSE_COLUMNS_WITH_PREREQUISITE` (falls back cleanly to `PUBLIC_COURSE_BASE_COLUMNS` only on PostgreSQL `42703` if `prerequisite_course_id` has not yet been migrated):

| Column | Type / Notes | Mapping |
|---|---|---|
| `course_id` | `UUID PRIMARY KEY` | Public DTO `course_id` (source `id`) |
| `slug` | `TEXT UNIQUE NOT NULL` | Builds canonical `/courses/${slug}` URL |
| `title` | `TEXT NOT NULL` | Course title (sanitized as untrusted data in prompts) |
| `description` | `TEXT` | Truncated and wrapped in `<UNTRUSTED_COURSE_DATA>` |
| `category` | `TEXT` | Course category |
| `difficulty` | `'beginner' \| 'intermediate' \| 'advanced'` | Validated against `COURSE_DIFFICULTIES` |
| `duration` | `TEXT` | Preserved verbatim |
| `price` | `NUMERIC(10, 2)` (implicit USD) | Formatted as `$49.99 USD` or `Free ($0.00 USD)`; no `currency` column exists |
| `features` | `JSONB` | Filtered to string items only |
| `instructor` | `TEXT` | Plain text column (not an FK to `public.profiles`) |
| `software_used` | `TEXT` | Used for display and deterministic matching |
| `lessons` | `INT` | Non-negative integer (`0` preserved, never coerced to `null`) |
| `students` | `INT` | Non-negative integer |
| `prerequisite_course_id` | Nullable `UUID` FK (`courses`) | Resolved **only** if target course is currently published; never exposes unpublished prerequisite titles |

> Note: There is **no** free-text `prerequisites` column on `public.courses`.

### `public.subscription_plans` & `public.projects` (`WEBSITE_INFO`)

Queried by `lib/chatbot/site-info-service.ts` using the same stateless `anon` client (`cache: "no-store"`):

- **`public.subscription_plans`** (`.eq("is_active", true)`): `plan_id`, `plan_code`, `name`, `price_usd`, `billing_interval`.
- **`public.projects`** (`.eq("is_published", true)`): `project_id`, `slug`, `title`, `category`, `software_used`, `year`, `location`, `is_featured` (strictly strips `downloadable_asset_url`, `required_plan_id`, `created_by`, `client`, and `price`).

### Syllabus RPCs (`course_modules` & `lessons`)

Because `public.lessons` has no `anon` RLS `SELECT` policy, syllabus retrieval goes exclusively through RPCs **after** verifying the parent course is published:

1. **`get_course_modules(p_slug)`** — primary RPC; filters out any module with `is_published === false`.
2. **`get_course_curriculum(p_slug)`** — fallback when a published course has lessons without `course_modules` rows. Safe only because `courseVerifiedPublished` is confirmed first (migration `20260910000000` dropped the internal `is_published = true` filter from that RPC).

> Ensure migration `20261230010000_gamification_qa_hardening.sql` is applied in hosted Supabase so `get_course_modules` does not return raw video IDs. Regardless, `toPublicLessonSummary()` strictly allowlists only `lesson_id`, `order_index`, `title`, `duration_minutes`, and `is_preview`.

## Restricted & Stripped Fields

Defined in `RESTRICTED_CHATBOT_FIELDS` (`lib/chatbot/types.ts`) and never returned in DTOs, API responses, or DeepSeek prompts:

`video_external_id`, `video_source_type`, `video_url`, `downloadable_asset_url`, `required_plan_id`, `gumroad_url`, `introduction_url`, `email`, `password`, `questions_json`.

## Forbidden Tables

The chatbot must **never** query, join, or expose:
- Private/core/admin: `profiles`, `course_enrollments`, `pending_enrollments`, `lesson_progress`, `payment_transactions`, `user_subscriptions`, `exercises`, `exercise_submissions`, `certificates`, `contact_messages`, `user_active_devices`, `promo_codes`, `student_course_history`.
- Gamification v1: `module_quizzes` (answer keys), `quiz_attempts`, `xp_events`.
- Gamification v2 & tracking: `module_loot`, `hotkey_runs`, `render_jams`, `jam_entries`, `jam_votes`, `student_badges`, `portfolios`, `portfolio_items`, `site_events`.

## Search Safety

- `sanitizeSearchTerm()` strips control characters and PostgREST/SQL delimiters while preserving Unicode letters/marks (including Khmer).
- `escapeLikePattern()` escapes `\`, `%`, and `_` before `.ilike("title", pattern)`.
- Raw `.or(...)` filter strings are forbidden and guarded by `tests/unit/chatbot-course-service.test.ts`.
