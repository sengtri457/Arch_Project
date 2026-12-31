# Richer Course Advisor, Contextual Follow-Up Chips, Telemetry & Bilingual Eval Harness Plan

> **For Claude:** REQUIRED SUB-SKILL: Use `executing-plans` to implement this plan task-by-task.

**Goal:** Upgrade the ArchTipsBox bilingual (EN/KM) chatbot with structured course-advisor context (`showcase_projects` + `learningPath`), deterministic contextual follow-up chips, zero-PII structured telemetry, and a repeatable bilingual AI evaluation harness.

**Architecture:** All enhancements preserve the existing `POST /api/chat` response contract, require zero database migrations, zero new npm dependencies, and zero extra AI calls for follow-up chips. Course showcase metadata and live prerequisite chains are projected into `<UNTRUSTED_COURSE_DATA>`, telemetry logs only numeric/enum metrics, and `scripts/eval-chat.mjs` audits any OpenAI-compatible provider against a 24-case EN/KM golden benchmark.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript strict, Zod 4, Supabase JS (`anon`, `no-store`), native `fetch` OpenAI-compatible client, Vitest 5.

---

## Understanding Summary (from Brainstorming)

- **What:** Combine (1) a richer course advisor using live `courses.showcase_projects` + `prerequisite_course_id` learning-path order and contextual follow-up chips, with (2) a bilingual AI eval harness and zero-PII server-log metrics.
- **Why:** Help undecided students pick the right course/path faster while giving maintainers repeatable pre-release proof of intent accuracy, grounding, Khmer fluency, latency, and token usage.
- **Who:** Prospective/current ArchTipsBox students (EN/KM) and maintainers evaluating prompt or model changes.
- **Constraints:** Zero DB migrations, zero new npm dependencies, strict `anon` published-only queries, zero dynamic-data caching, zero PII in logs.
- **Non-Goals:** No new Supabase analytics table, no logged-in private student context, no vector DB/RAG, no token streaming, and no admin dashboard UI changes.

## Non-Functional Assumptions

- **Performance:** Client-side follow-up chips add ~0ms and \$0 token cost; `showcase_projects` omits image URLs and caps text lengths to fit well inside `MAX_CONTEXT_CHARS` (12,000 chars).
- **Scale:** Sized for ArchTipsBox's current catalog and single-instance dev/staging or Upstash-backed Vercel production.
- **Security & Privacy:** All `showcase_projects` fields are sanitized inside `<UNTRUSTED_COURSE_DATA>`; telemetry records only enum/numeric fields (`intent`, `language`, `latencyMs`, `status`, token counts, `aiCalls`, `fallbackReason`, `sourceCount`).
- **Reliability:** Missing `showcase_projects` column on un-migrated DBs degrades gracefully via PostgreSQL `42703` fallback (same pattern as `prerequisite_course_id`).
- **Maintenance:** `pnpm test` remains 100% deterministic and free; `pnpm eval:chat` runs live against `.env` on demand.

## Decision Log

| # | Decision | Alternatives Considered | Rationale |
|---|---|---|---|
| 1 | Generate follow-up chips purely client-side (`components/chatbot/follow-ups.ts`) | Adding `followUps?: string[]` to `ChatResponseData` | Keeps `POST /api/chat` contract 100% backwards-compatible, 0ms latency, \$0 extra tokens, bilingual EN/KM. |
| 2 | Read `courses.showcase_projects` with `42703` fallback and strip image URLs | Separate RPC or omitting showcase data | Column already exists (`20261230020000_course_showcase_projects.sql`); stripping image URLs keeps context compact and safe. |
| 3 | Emit zero-PII structured metrics via `console.info("[ChatMetrics]", ...)` using existing `AiOptions.onUsage` | New Supabase analytics table + Admin tab | Matches user's zero-DB-migration choice and reuses existing `onUsage` hook with zero PII risk. |
| 4 | Offline-tested golden dataset (`lib/chatbot/eval-dataset.ts`) + standalone Node CLI (`scripts/eval-chat.mjs`) | Putting live LLM calls inside Vitest | Keeps `pnpm test` fast/free/deterministic while providing a real pre-release audit via `pnpm eval:chat`. |

## Task Breakdown

1. **Task 1:** Extend `lib/chatbot/types.ts` with `PublicShowcaseProjectSummary` and optional `showcase_projects` on `PublicCourseSummary`.
2. **Task 2:** Update `lib/chatbot/course-service.ts` (`PUBLIC_COURSE_COLUMNS_FULL`, `parsePublicShowcaseProjects`, `42703` fallbacks) and `tests/unit/chatbot-course-service.test.ts`.
3. **Task 3:** Add `buildLearningPathSummary()` and `showcaseProjects` projection in `lib/chatbot/context-builder.ts`, update `lib/ai/prompts.ts` (rule 14 for grounded recommendations), and extend `tests/unit/chatbot-context-builder.test.ts`.
4. **Task 4:** Create `lib/chatbot/telemetry.ts`, wire `onUsage` + `onFallback` in `lib/chatbot/chat-service.ts` and `lib/chatbot/response-service.ts`, and add `tests/unit/chatbot-telemetry.test.ts`.
5. **Task 5:** Create `components/chatbot/follow-ups.ts`, render follow-up pills in `components/chatbot/ChatMessage.tsx`, wire into `components/chatbot/ChatWidget.tsx`, and extend `tests/unit/chatbot-ui.test.ts`.
6. **Task 6:** Create `lib/chatbot/eval-dataset.ts`, `scripts/eval-chat.mjs`, add `"eval:chat"` script in `package.json`, and add `tests/unit/chatbot-eval.test.ts`.
7. **Task 7:** Update `docs/chatbot/{TESTING,ARCHITECTURE}.md`, run `pnpm typecheck`, `pnpm exec eslint`, `pnpm lint`, `pnpm test`, `pnpm build`, `.next/static` bundle audit, and live `node scripts/eval-chat.mjs --spawn --limit=6 --delay-ms=500`.
8. **Task 8:** Commit on `feat/chatbot-advisor-and-eval` and open PR targeting `development`.
