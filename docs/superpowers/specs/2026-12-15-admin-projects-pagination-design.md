# Admin Project Showcase Pagination & Performance Design

Date: 2026-12-15
Status: Implemented & Verified
Target Base Branch: development

## Problem Statement

The Admin **Project Showcase CMS** tab (`app/admin/page.tsx`) became slow to load and navigate as portfolio projects grew (especially after adding Behance sync):

1. **Unpaginated `SELECT *`:** `useAdminData` (`lib/react-query/hooks/use-admin.ts`) fetched every row and every heavy column (`description`, `gallery_images_json`, `before_after_render_json`, `features_json`, `challenges_json`, `solutions_json`) on tab open.
2. **Eager image loading:** All project cover thumbnails loaded simultaneously with no `loading="lazy"` or `decoding="async"`.
3. **Full-dashboard loading flash:** `loadingData` hid the entire Admin board instead of updating only the Projects tab inline.
4. **Overview over-fetching:** The Overview KPI card downloaded the entire `projects` table just to display `projects.length`.
5. **Missing sort index:** `public.projects` lacked an index on `(created_at DESC)` for newest-first pagination.

---

## Implemented Architecture

```
Admin Projects Tab (page, pageSize, debouncedSearch, category, source)
        │
        ▼
useAdminProjectsPage (keepPreviousData + 11 lean columns + .range(from, to))
        │  (if Edit clicked → single-row SELECT * on demand)
        ▼
Supabase public.projects (idx_projects_created_at DESC)
```

### 1. Database Index (`supabase/migrations/20261215010000_add_projects_created_at_index.sql`)
- Added `idx_projects_created_at ON public.projects (created_at DESC)` + `NOTIFY pgrst, 'reload schema';`.

### 2. Pure Pagination & Filter Helpers (`lib/admin-projects.ts`)
- `DEFAULT_ADMIN_PROJECTS_PAGE_SIZE = 10` with `ADMIN_PROJECTS_PAGE_SIZES = [10, 20, 50]`.
- `calculatePaginationRange(page, pageSize)` — computes clamped 0-based inclusive Supabase `.range(from, to)` bounds.
- `calculateTotalPages(totalCount, pageSize)` & `clampPage(page, totalPages)` — prevents empty trailing pages after deletions.
- `sanitizePostgrestSearch(query)` & `buildProjectsSearchFilter(query)` — strips PostgREST syntax characters (`[,()%*\\]`) before building `title.ilike.%...%,slug.ilike.%...%,location.ilike.%...%`.
- `getVisiblePageNumbers(currentPage, totalPages)` — generates compact numbered page buttons with `'ellipsis'` gaps.

### 3. Lean Server-Side Queries & Cache Keys (`lib/react-query/query-keys.ts`, `lib/react-query/hooks/use-admin.ts`)
- Replaced `useAdminData`'s heavy `projects` query with `projectsCount`, a zero-row count query (`select("project_id", { count: "exact", head: true })`) enabled only on `overview`.
- Added `useAdminProjectsPage`:
  - Selects only the 11 columns needed for list rows (`project_id, title, slug, category, location, year, cover_image_url, is_featured, behance_id, behance_url, created_at`).
  - Applies server-side category (`.ilike`), source (`behance` via `.not("behance_id", "is", null)`, `manual` via `.is("behance_id", null)`), debounced search (`.or(...)`), `.order("created_at", { ascending: false })`, and `.range(from, to)` with `{ count: "exact" }`.
  - Uses `placeholderData: keepPreviousData` so page switches stay smooth without flashing.
  - Falls back cleanly to legacy 9 columns (`ADMIN_PROJECT_LIST_COLUMNS_LEGACY`) if Supabase returns missing-column error `42703` prior to running the Behance migration.

### 4. Admin UI & On-Demand Edit Fetch (`app/admin/page.tsx`)
- Added debounced search bar (300ms), category selector, source pills (`All`, `Behance`, `Manual`), and page size selector (`10 / 20 / 50`).
- Added inline skeleton rows on initial load, `opacity-60` transition while fetching next pages, retryable error banner, and `loading="lazy"` + `decoding="async"` on thumbnails.
- Added `handleOpenEditProject` to fetch `SELECT *` for a single `project_id` on demand when clicking Edit.
- Added pagination bar (`Showing X–Y of N projects`, `Previous`, numbered pages with ellipsis, `Next`), auto-reset to page 1 on create/sync, and automatic page clamping when deleting the last item on the final page.

---

## Verification

- `pnpm test`: **15 test files, 113 tests passed** (including 8 new tests in `tests/unit/admin-projects-pagination.test.ts`).
- `pnpm typecheck`: **exit 0**.
- `pnpm exec eslint --quiet` on all created/modified TS/TSX files: **exit 0 (0 errors)**.
- `pnpm build`: **exit 0** (71 static pages + dynamic routes compiled).
