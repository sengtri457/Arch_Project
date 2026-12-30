# Course Outcome Showcase ("What You'll Build") Design

**Date:** 2026-12-30
**Routes:** `/courses/[slug]`, `/courses/[slug]/modules`, `/admin/courses/[courseId]/edit`, `/admin/courses/new`

## Understanding Summary

- **Goal:** Let admins curate per-course finished architectural showcase projects (cover + gallery renders, title, category, scope, description, skills, software) so students see the concrete results they will be able to produce after completing a course.
- **Placement:**
  - Full **"What You'll Build"** section (`#outcomes`) at the top of `/courses/[slug]` right above `#syllabus` and first in `CourseSectionNav`.
  - Compact **"Final Goal"** preview card inside the Learning Path sticky right rail (and `< xl` collapsible drawer) on `/courses/[slug]/modules`.
  - Shared fullscreen accessible Gallery Lightbox (`CourseShowcaseLightbox`) for inspecting renders and project specs.
- **Data Storage:** `public.courses.showcase_projects JSONB NOT NULL DEFAULT '[]'::jsonb` (bounded to 6 projects per course and 8 gallery images per project), validated server-side via `PUT /api/admin/courses/showcase`.
- **Empty & Unmigrated Behavior:** When a course has 0 showcase projects (or before the SQL migration runs in Supabase), both the `/courses/[slug]` section and `/courses/[slug]/modules` `"Final Goal"` card stay cleanly hidden, with zero fake data or errors.
- **Non-goals:** No standalone `/courses/[slug]/showcase/[id]` pages, no modifications to `/projects` or `/student-work`, and no student comments/ratings on showcase items.

## Decision Log

| Decision | Chosen Option | Rationale |
|---|---|---|
| Management model | Dedicated per-course items in Admin Course Editor | Keeps outcomes tailored to each curriculum without coupling to portfolio posts. |
| Storage model | `courses.showcase_projects JSONB` | One-line idempotent migration, zero extra joins, atomic reorder saves. |
| Viewing UX | In-page fullscreen Gallery Lightbox | Keeps prospects on `/courses/[slug]` and students inside the Learning Path. |
| Course page placement | Above `#syllabus` | Immediate visual proof of course outcomes above the fold. |
| Empty state | Hide cleanly | Avoids fake placeholders while rolling out course-by-course. |
