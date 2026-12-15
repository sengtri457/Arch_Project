export const DEFAULT_ADMIN_PROJECTS_PAGE_SIZE = 10
export const ADMIN_PROJECTS_PAGE_SIZES = [10, 20, 50] as const

export const ADMIN_PROJECT_CATEGORIES = [
  'All',
  'Interior',
  'Exterior',
  'Residential',
  'Office',
  'Commercial',
  'Institutional',
  'Landscape',
] as const

export type AdminProjectSourceFilter = 'all' | 'behance' | 'manual'

export interface PaginationRange {
  safePage: number
  safePageSize: number
  from: number
  to: number
}

/**
 * Calculates zero-based inclusive Supabase `.range(from, to)` bounds from 1-based page & pageSize.
 */
export function calculatePaginationRange(
  page: number,
  pageSize: number
): PaginationRange {
  const safePage = Math.max(
    1,
    Math.floor(Number.isFinite(page) ? page : 1)
  )
  const safePageSize = Math.min(
    100,
    Math.max(
      1,
      Math.floor(
        Number.isFinite(pageSize) ? pageSize : DEFAULT_ADMIN_PROJECTS_PAGE_SIZE
      )
    )
  )
  const from = (safePage - 1) * safePageSize
  const to = from + safePageSize - 1
  return { safePage, safePageSize, from, to }
}

/**
 * Computes total pages (minimum 1) from total row count and page size.
 */
export function calculateTotalPages(totalCount: number, pageSize: number): number {
  const safeCount = Math.max(0, Number.isFinite(totalCount) ? totalCount : 0)
  const safeSize = Math.max(
    1,
    Math.floor(
      Number.isFinite(pageSize) ? pageSize : DEFAULT_ADMIN_PROJECTS_PAGE_SIZE
    )
  )
  return Math.max(1, Math.ceil(safeCount / safeSize))
}

/**
 * Clamps a 1-based page number to [1, totalPages].
 */
export function clampPage(page: number, totalPages: number): number {
  const maxPage = Math.max(1, Number.isFinite(totalPages) ? totalPages : 1)
  const safePage = Math.floor(Number.isFinite(page) ? page : 1)
  return Math.min(maxPage, Math.max(1, safePage))
}

/**
 * Sanitizes free-text input before embedding it into a PostgREST `.or()` filter.
 */
export function sanitizePostgrestSearch(query: string): string {
  if (!query) return ''
  return query
    .replace(/[,()%*\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Builds a PostgREST `.or()` expression searching project title, slug, and location.
 */
export function buildProjectsSearchFilter(query: string): string | null {
  const clean = sanitizePostgrestSearch(query)
  if (!clean) return null
  return `title.ilike.%${clean}%,slug.ilike.%${clean}%,location.ilike.%${clean}%`
}

/**
 * Returns compact page numbers with `'ellipsis'` gaps for pagination controls.
 */
export function getVisiblePageNumbers(
  currentPage: number,
  totalPages: number
): Array<number | 'ellipsis'> {
  const safeTotal = Math.max(1, Math.floor(totalPages))
  if (safeTotal <= 7) {
    return Array.from({ length: safeTotal }, (_, idx) => idx + 1)
  }

  const safeCurrent = clampPage(currentPage, safeTotal)
  const candidates = new Set<number>([1, safeTotal])

  for (let offset = -1; offset <= 1; offset++) {
    const p = safeCurrent + offset
    if (p >= 1 && p <= safeTotal) {
      candidates.add(p)
    }
  }

  const sorted = Array.from(candidates).sort((a, b) => a - b)
  const output: Array<number | 'ellipsis'> = []

  for (let i = 0; i < sorted.length; i++) {
    if (i > 0 && sorted[i] - sorted[i - 1] > 1) {
      output.push('ellipsis')
    }
    output.push(sorted[i])
  }

  return output
}
