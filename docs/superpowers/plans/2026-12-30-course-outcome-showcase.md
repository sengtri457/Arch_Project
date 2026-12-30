# Course Outcome Showcase ("What You'll Build") Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Let admins curate per-course finished architectural showcase projects and render them as a top `"What You'll Build"` section with fullscreen Gallery Lightbox on `/courses/[slug]` plus a compact `"Final Goal"` card on `/courses/[slug]/modules`.

**Architecture:** `courses.showcase_projects JSONB` validated by `lib/courses/showcase.ts`, persisted by admin-only `PUT /api/admin/courses/showcase` with Next 16 tag/path revalidation, gracefully degrading to `[]` if unmigrated.

**Tech Stack:** Next.js 16.3.3 App Router, React 19, TypeScript strict, Tailwind CSS v4, Lucide React, Supabase PostgreSQL + Storage (`projects` bucket), Vitest 5, pnpm.

## Tasks
1. **Database migration:** `supabase/migrations/20261230020000_course_showcase_projects.sql`
2. **Domain schema & tests:** `lib/courses/showcase.ts`, `lib/courses-data.ts`, `tests/unit/course-showcase.test.ts`
3. **Admin API & tests:** `app/api/admin/courses/showcase/route.ts`, API coverage in `tests/unit/course-showcase.test.ts`
4. **Shared Lightbox & Course Page section:** `components/course-showcase-lightbox.tsx`, `components/course-showcase-section.tsx`, `app/courses/[slug]/page.tsx`
5. **Learning Path Final Goal card:** `app/courses/[slug]/modules/page.tsx`, `components/gamification/learning-path/LearningPathShell.tsx`, `components/gamification/learning-path/LearningPathRightRail.tsx`
6. **Admin Showcase Manager:** `components/admin/course-showcase-manager.tsx`, `app/admin/courses/[courseId]/edit/page.tsx`, `app/admin/courses/new/page.tsx`
7. **Verification & PR:** `pnpm typecheck`, `pnpm test`, `eslint`, `pnpm build`, anti-slop diff audit, and PR targeting `development`.
