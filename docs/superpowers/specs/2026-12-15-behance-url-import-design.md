# Behance URL Batch Importer (Mode A) Design

Date: 2026-12-15
Status: Implemented & Verified
Target Base Branch: development

## Context

Behance's public RSS feed (`https://www.behance.net/feeds/user?username=archtipsbox`) only exposes the latest **12** projects. While direct server-side HTTP fetches to full Behance gallery pages (`behance.net/gallery/...`) return `403 Forbidden`, Behance's official public embed endpoint (`https://www.behance.net/embed/project/{id}?ilo0=1`) returns `200 OK` with both the project title and `max_808_webp` / `404` cover image for any historical project ID at **$0/month**.

Mode A allows the Admin to backfill older Behance projects in batches of up to **25 URLs per click** directly inside the Admin **Project Showcase CMS** (`app/admin/page.tsx`) without any new SQL migrations or paid APIs.

---

## Implemented Architecture

```
Admin "Import URLs" Modal (up to 25 URLs + optional Default Year)
        │
        ▼
POST /api/behance/import (Admin-only)
  ├─ 1. Validate & deduplicate URLs (parseBehanceUrlList)
  ├─ 2. Query Supabase public.projects to pre-skip existing behance_id rows
  ├─ 3. Fetch public Behance embed HTML in batches of 5 (parseBehanceEmbedMeta)
  ├─ 4. Filter slug/title collisions (filterNewBehanceProjects)
  └─ 5. Insert new projects + revalidateTag('projects' / 'featured-projects') + revalidatePath
```

### 1. Helpers (`lib/behance.ts`)
- `MAX_BEHANCE_IMPORT_URLS = 25`
- `buildBehanceEmbedUrl(behanceId)` — returns `https://www.behance.net/embed/project/{id}?ilo0=1`.
- `normalizeImportYear(rawYear)` — keeps valid 4-digit `(19|20)\d{2}` years or falls back to the current UTC year.
- `parseBehanceUrlList(rawText, maxItems)` — validates `behance.net/gallery/<id>` URLs, separates invalid lines into `invalid[]` without failing valid lines, deduplicates by `behanceId`, and enforces the 25-URL batch cap (`truncatedCount`).
- `parseBehanceEmbedMeta(html)` — decodes `<title>` (stripping ` :: Behance` and rejecting generic/404 titles), requires an explicit image filename + extension (`max_808_webp > max_808 > 808_webp > 808 > 404_webp > 404 > original_webp > original`) so bare CDN config prefixes are ignored, and validates `https://mir-s3-cdn-cf.behance.net`.

### 2. Batch Import Route (`app/api/behance/import/route.ts`)
- Strictly Admin-only (`supabase.auth.getUser()` + `profiles.role === 'admin'`).
- Pre-skips already-synced `behance_id` rows before making outbound HTTP requests to Behance.
- Fetches Behance embed HTML with bounded concurrency (`5`) and `8s` timeout per request.
- Uses `filterNewBehanceProjects` so existing manual projects with matching `slug` or normalized `title` are skipped cleanly and Admin edits are never overwritten.
- Inserts new rows with `is_published: true`, `is_featured: false`, `behance_id`, `behance_url`, `cover_image_url`, `category` (auto-classified), and `year`.
- Calls `revalidateTag('projects', { expire: 0 })`, `revalidateTag('featured-projects', { expire: 0 })`, `revalidatePath('/projects')`, and `revalidatePath('/')`.

### 3. Admin UI (`app/admin/page.tsx`)
- Added **Import URLs** button next to **Sync Behance** and **Create Project**.
- Added **Import Older Behance Projects** modal with multi-line URL textarea, live `X / 25 URLs` counter, optional **Default Year** input, loading spinner, and detailed result summary (imported, skipped, failed reasons).
- Automatically resets paginated list to Page 1 and invalidates Admin React Query caches when projects are imported.

---

## Verification

- `pnpm test`: **16 test files, 119 tests passed** (including 6 new tests in `tests/unit/behance-import.test.ts`).
- `pnpm typecheck`: **exit 0**.
- `pnpm exec eslint --quiet` on all 4 modified/new TS/TSX files: **exit 0 (0 errors)**.
- `pnpm build`: **exit 0** (72 static pages + dynamic routes including `/api/behance/import`).
