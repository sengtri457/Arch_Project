# Behance Project Sync Design

Date: 2026-12-15
Status: Approved
Target Base Branch: development

## Context & Understanding Summary

- **What is being built:** A one-click **"Sync Behance"** button inside the Admin **Project Showcase CMS** (`app/admin/page.tsx`) that imports projects from the creator's Behance account (`archtipsbox`) into the existing `public.projects` portfolio table. Each synced project renders as a portfolio card on `/projects` (and optionally in homepage `Selected Works` when marked Featured) and has its own `/projects/[slug]` detail page featuring a **"View Full Project on Behance"** CTA and official Behance preview card embed, plus optional Admin enrichment.
- **Why it exists:** Eliminate double-entry after publishing architectural visualization projects on Behance, mirroring the existing YouTube channel sync workflow (`app/api/youtube/sync/route.ts`).
- **Who it is for:** The site Admin (triggering sync and optionally enriching project details/galleries) and public visitors/prospective clients browsing the Archtipsbox portfolio.
- **Key constraints (live-verified 2026-12-15):**
  - Adobe closed self-service Behance v2 API key creation, and direct server-side HTTP fetches to `behance.net/gallery/...` return `403 Forbidden`.
  - The public Behance RSS feed `https://www.behance.net/feeds/user?username=archtipsbox` returns `200 OK` (`application/rss+xml`) with the **latest 12 projects** (title, Behance URL/ID, `pubDate`, and `404` cover image; `max_808` cover image verified `200 OK`).
  - Behance's official embed endpoint (`https://www.behance.net/embed/project/{behanceId}?ilo0=1`) returns `200 OK` with no blocking `X-Frame-Options` or `Content-Security-Policy` headers and renders an interactive cover preview card (not the full inner multi-image project layout).
  - Cover images are hotlinked directly from `mir-s3-cdn-cf.behance.net` (0 MB Supabase Storage used).
  - Sync is **insert-only for new Behance projects**: existing synced projects are never overwritten (preserving Admin edits), never auto-deleted, and existing manual projects with a matching `slug` or `title` are skipped cleanly.
- **Explicit non-goals (v1):**
  - Auto-scraping inner multi-image galleries or project write-ups, or paying for third-party scraper services (e.g., Apify, Scrappa).
  - Scheduled/cron background syncing (manual Admin button only).
  - Two-way sync back to Behance or multi-account Behance syncing.
  - Mirroring Behance cover images into Supabase Storage.

## Non-Functional Requirements, Cost & Assumptions

### Ongoing Cost Breakdown

| Component | Monthly Cost | Notes |
|---|---|---|
| Behance Public RSS Feed (`behance.net/feeds/user`) | **$0** | Public feed, no API key or subscription required |
| Behance CDN Covers (`mir-s3-cdn-cf.behance.net`) | **$0** | Hotlinked directly; **0 MB** used in Supabase Storage |
| Behance Official Embed / Link | **$0** | Free public preview embed card and outbound link |
| Vercel API Route (`POST /api/behance/sync`) | **$0** | Executes only on manual Admin click (~1–3s per run) |
| Supabase Postgres (`public.projects` rows) | **$0** | Minimal metadata rows inside the existing table |

### Non-Functional Requirements

- **Performance:** Manual sync completes in ~1–3 seconds (single RSS XML fetch + 1 Supabase dedup query + batch insert). Public `/projects` and `/projects/[id]` performance remains identical to existing Supabase-backed pages.
- **Scale:** Single portfolio account (`archtipsbox`), tens to low hundreds of total projects over time, synced manually when new projects are published.
- **Security & Privacy:** Sync route is strictly **Admin-only** (`supabase.auth.getUser()` + `profiles.role === 'admin'`). Only public Behance RSS metadata is fetched; no Behance credentials or session cookies are stored. External URLs are hostname-validated (`behance.net`, `mir-s3-cdn-cf.behance.net`) and XML/HTML entities are safely decoded without raw HTML injection.
- **Reliability & Availability:** Because Behance's RSS feed is undocumented, RSS fetch or XML parse errors fail gracefully with an HTTP `502` response and clear Admin alert without mutating existing database rows. Broken CDN images fall back cleanly to `/placeholder.svg`.
- **Maintenance & Ownership:** Zero external API keys or paid third-party subscriptions to maintain; Behance username is configured via an optional `BEHANCE_USERNAME` environment variable (defaulting to `archtipsbox`).

### Explicit Assumptions

1. Newly synced projects default to `is_published = true` (visible on `/projects` immediately) and `is_featured = false` (keeping homepage `Selected Works` curated until explicitly toggled in Admin).
2. `created_by` on inserted rows is set to the authenticated Admin user's `user.id` (required by `public.projects.created_by NOT NULL`).
3. Projects older than the latest 12 items returned by the Behance RSS feed are out of scope for automatic RSS backfill and can be added manually in Admin if needed.

## Decision Log

| # | Decision | Alternatives Considered | Why Chosen |
|---|---|---|---|
| D1 | Sync into existing `public.projects` (`/projects` & `Selected Works` with `/projects/[slug]` detail pages) | External click-out cards; separate Behance page like `/media` | Keeps one cohesive portfolio experience for visitors, SEO, and sitemap |
| D2 | Free RSS sync (title, cover, link, date) + Behance CTA/embed + optional Admin enrichment | Paid third-party scraper (Apify/Scrappa) for inner galleries; manual upload only | **$0/month** ongoing cost; avoids brittle or blocked scraping (`403`) |
| D3 | Manual **"Sync Behance"** button in Admin, publishing immediately with auto-guessed category | Draft-only import; scheduled daily cron | Matches existing YouTube "Sync Channel" workflow with minimal friction |
| D4 | Insert-only sync: preserve Admin edits, never overwrite existing synced projects, never auto-delete, skip matching manual slugs/titles | Overwrite on re-sync; refresh title/cover only | Protects manual curation/gallery enrichment and prevents duplicates |
| D5 | Hotlink Behance CDN cover URLs directly (`max_808` with `404` fallback) | Mirror cover images into Supabase `projects` Storage bucket | Instant sync and **0 MB** Supabase Storage usage |
| D6 | Newly synced projects default to `is_featured = false` | Default `is_featured = true` | Keeps homepage `Selected Works` curated while `/projects` updates automatically |
| D7 | **Approach A:** Extend `public.projects` + one-click `POST /api/behance/sync` | Approach B: preview-first selection modal; Approach C: separate `behance_projects` table merged on read | Minimal complexity, reuses existing `db.ts`/SEO/sitemap flows, and allows easy enrichment |

---

## Final Design

### Section 1 — Architecture & Data Model

```
Behance RSS Feed (https://www.behance.net/feeds/user?username=archtipsbox)
        │  (server-side XML fetch on Admin click)
        ▼
POST /api/behance/sync ──► lib/behance.ts (parse, sanitize, classify)
        │  (insert-only for new projects)
        ▼
Supabase public.projects ──► /projects, /projects/[id], /sitemap.xml, Admin CMS
```

#### Planned Database Migration (`supabase/migrations/20261215000000_add_behance_project_fields.sql`)

```sql
-- Add optional Behance provenance columns to public.projects
ALTER TABLE public.projects
ADD COLUMN IF NOT EXISTS behance_id TEXT,
ADD COLUMN IF NOT EXISTS behance_url TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_projects_behance_id_unique
ON public.projects (behance_id)
WHERE behance_id IS NOT NULL;

NOTIFY pgrst, 'reload schema';
```

- Existing RLS policy `"Admins and instructors manage projects"` in `supabase/migrations/schema.sql` already authorizes Admin inserts/updates/deletes; `"Public can view published projects"` exposes published rows.
- The partial unique index ensures manual projects remain `NULL` while Behance imports cannot create duplicate `behance_id` rows.

#### TypeScript & Data Access Updates

- **`lib/projects-data.ts`:** Add optional `behanceId?: string` and `behanceUrl?: string` to the `Project` interface.
- **`lib/supabase/db.ts`:** Map `behance_id` -> `behanceId` and `behance_url` -> `behanceUrl` in `db.getProjects` and `db.getProjectBySlug`. Update `db.getProjects` to order by `created_at DESC` so newly published Behance projects appear first.
- **`.env.example`:** Document optional `BEHANCE_USERNAME=archtipsbox`.
- **Cache Revalidation:** After inserting new projects, `POST /api/behance/sync` calls `revalidateTag("projects")` and `revalidatePath("/projects")` so cached queries (`lib/supabase/cached-queries.ts`) and Next.js routes refresh immediately.

---

### Section 2 — Sync Data Flow & Parser (`lib/behance.ts` + `POST /api/behance/sync`)

1. **Authorization:** Verify session via `createClient()` -> `supabase.auth.getUser()` and check `profiles.role === 'admin'`, returning `401` otherwise (matching `app/api/youtube/sync/route.ts`).
2. **Fetch RSS Feed:** Load `username = process.env.BEHANCE_USERNAME || 'archtipsbox'` and fetch `https://www.behance.net/feeds/user?username=${encodeURIComponent(username)}` with `cache: 'no-store'` and `AbortSignal.timeout(10000)`.
3. **Pure-TS RSS Parser (`lib/behance.ts`, zero new npm dependencies):**
   - Extract `<item>` blocks from XML and verify `<rss` / `<channel` structure.
   - Strip `<![CDATA[...]]>` wrappers and decode HTML/XML entities (`&amp;`, `&lt;`, `&gt;`, `&quot;`, `&#39;`, and numeric character references).
   - Extract `behanceId` from `<link>` / `<guid>` matching `/gallery/(\d+)/` and validate the URL hostname ends with `behance.net` over `https:`.
   - Extract `<img src='...'>` from `<description>` / `<content:encoded>`, validate host `mir-s3-cdn-cf.behance.net`, and upgrade `/projects/404/` to `/projects/max_808/` (falling back to the original `404` URL if `HEAD` check fails or skipping upgrade cleanly).
   - Parse `<pubDate>` into `year` (e.g., `"2026"`) and ISO `publishedAt` timestamp (`created_at`).
   - Generate a URL-safe slug matching `/^[a-z0-9]+(?:-[a-z0-9]+)*$/` from the decoded title (falling back to `behance-${behanceId}` if the title yields an empty slug).
   - Auto-classify `category` from title keywords:
     - `villa|house|cabin|apartment|residential|home` -> `Residential`
     - `office|headquarters|tower` -> `Office`
     - `coffee|cafe|hotel|mall|salon|commercial|retail|shop|restaurant` -> `Commercial`
     - `bookstore|school|kindergarten|museum|library|institutional` -> `Institutional`
     - `garden|landscape|park` -> `Landscape`
     - Default fallback -> `Exterior`
4. **Insert-Only Deduplication:**
   - Query existing `behance_id`, `slug`, and `title` rows from `public.projects`.
   - Skip an item if its `behance_id` matches an existing row, its `slug` matches an existing row, or its normalized `title.trim().toLowerCase()` matches an existing row (also deduplicating within the fetched batch).
5. **Insert & Response:**
   - Insert only genuinely new items with `{ title, slug, description: '', category, cover_image_url, behance_id, behance_url, year, is_published: true, is_featured: false, created_by: user.id, created_at: publishedAt }`.
   - Return HTTP `200` JSON: `{ success: true, inserted, skipped, total, message }`.

---

### Section 3 — UI Components

- **Admin Project Showcase CMS (`app/admin/page.tsx`):**
  - Add a **"Sync Behance"** button next to **"Create Project"** in the `projects` tab, mirroring `handleSyncChannelVideos` (SweetAlert2 confirmation prompt -> loading disabled state -> success/error summary alert -> React Query cache invalidation).
  - Display a subtle `Behance` badge and external link on synced project rows.
  - Add an optional read/editable `Behance URL` field in the Project create/edit modal.
- **Portfolio Cards (`components/collage-project-card.tsx`):**
  - Add an `onError` handler on the card `<img>` to fall back cleanly to `/placeholder.svg` if an external CDN image fails to load.
- **Project Detail Page (`app/projects/[id]/page.tsx`):**
  - When `project.behanceUrl` is present, display a **"View Full Project on Behance"** CTA button.
  - When local `gallery` arrays are empty and `project.behanceId` is present, render Behance's official preview embed (`https://www.behance.net/embed/project/${project.behanceId}?ilo0=1`) alongside the outbound Behance link fallback instead of leaving an empty gallery section.
  - Omit empty optional sidebar rows (e.g., `scope`, `duration`, `location`) gracefully when not yet enriched in Admin.

---

### Section 4 — Error Handling, Edge Cases & Acknowledged Risks

| Scenario | Expected Behavior |
|---|---|
| Unauthenticated / non-admin caller | Return `401` before any network or DB write |
| Behance RSS timeout, non-200, or malformed XML | Return `502` with clear message; existing Supabase projects untouched |
| Empty `<channel>` with 0 items | Return `200` `{ success: true, inserted: 0, skipped: 0, total: 0 }` |
| Supabase insert error | Return `500` with error detail; Admin modal displays error alert |
| HTML entities in titles (e.g., `BEAN &amp; LEAF COFFEE`) | Decoded prior to slugging, title dedup, and storage |
| Non-ASCII / emoji-only title | Slug safely falls back to `behance-${behanceId}` |
| Invalid or non-Behance URL in feed item | Item skipped defensively during parsing |
| Broken external CDN cover image | Client `onError` falls back to `/placeholder.svg`; Admin can override `cover_image_url` |

**Acknowledged Risks & Mitigations:**
1. *Undocumented RSS stability:* Behance could modify or rate-limit `/feeds/user`. Isolated behind `lib/behance.ts` so the fetcher can be swapped later without touching DB schema or UI.
2. *Hotlinked CDN durability:* `mir-s3-cdn-cf.behance.net` URLs are subject to Adobe CDN policies. Mitigated with `/placeholder.svg` fallback and optional manual cover override (or future Storage mirroring if needed).
3. *12-item RSS cap:* Behance's feed returns only the 12 most recent projects; older work can be added manually in Admin.

---

### Section 5 — Verification & Testing Strategy

- **Unit Tests (`tests/unit/behance-sync.test.ts`):**
  - RSS `<item>` parsing, CDATA stripping, and HTML entity decoding (`BEAN &amp; LEAF COFFEE`).
  - `behance_id` extraction, URL host validation, and `404` -> `max_808` cover image URL upgrading.
  - Category keyword auto-classification and fallback (`Exterior`).
  - Slug generation and `behance-${behanceId}` fallback.
  - Insert-only deduplication across `behance_id`, `slug`, normalized `title`, and intra-batch duplicates.
- **Implementation Verification Gates:**
  - `pnpm typecheck` (exit 0)
  - `pnpm lint` (exit 0)
  - `pnpm test` (all Vitest suites passing)
  - Manual verification: Admin "Sync Behance" button (first sync + idempotent re-sync), `/projects` grid & category filtering, `/projects/[slug]` Behance CTA & embed card, and Admin edit preservation.
