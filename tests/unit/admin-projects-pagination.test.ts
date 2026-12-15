import { describe, it, expect } from 'vitest'
import {
  DEFAULT_ADMIN_PROJECTS_PAGE_SIZE,
  buildProjectsSearchFilter,
  calculatePaginationRange,
  calculateTotalPages,
  clampPage,
  getVisiblePageNumbers,
  sanitizePostgrestSearch,
} from '@/lib/admin-projects'

describe('Admin Projects Pagination Helpers (lib/admin-projects.ts)', () => {
  describe('calculatePaginationRange', () => {
    it('computes 0-based inclusive Supabase range bounds', () => {
      expect(calculatePaginationRange(1, 10)).toEqual({
        safePage: 1,
        safePageSize: 10,
        from: 0,
        to: 9,
      })
      expect(calculatePaginationRange(2, 10)).toEqual({
        safePage: 2,
        safePageSize: 10,
        from: 10,
        to: 19,
      })
      expect(calculatePaginationRange(3, 20)).toEqual({
        safePage: 3,
        safePageSize: 20,
        from: 40,
        to: 59,
      })
    })

    it('clamps invalid page and pageSize inputs safely', () => {
      expect(calculatePaginationRange(0, 0)).toEqual({
        safePage: 1,
        safePageSize: 1,
        from: 0,
        to: 0,
      })
      expect(calculatePaginationRange(-5, 500)).toEqual({
        safePage: 1,
        safePageSize: 100,
        from: 0,
        to: 99,
      })
      expect(calculatePaginationRange(Number.NaN, Number.NaN)).toEqual({
        safePage: 1,
        safePageSize: DEFAULT_ADMIN_PROJECTS_PAGE_SIZE,
        from: 0,
        to: 9,
      })
    })
  })

  describe('calculateTotalPages', () => {
    it('returns at least 1 page and rounds up partial pages', () => {
      expect(calculateTotalPages(0, 10)).toBe(1)
      expect(calculateTotalPages(1, 10)).toBe(1)
      expect(calculateTotalPages(10, 10)).toBe(1)
      expect(calculateTotalPages(11, 10)).toBe(2)
      expect(calculateTotalPages(25, 10)).toBe(3)
    })
  })

  describe('clampPage', () => {
    it('clamps page numbers into [1, totalPages]', () => {
      expect(clampPage(2, 5)).toBe(2)
      expect(clampPage(0, 5)).toBe(1)
      expect(clampPage(-3, 5)).toBe(1)
      expect(clampPage(8, 5)).toBe(5)
      expect(clampPage(3, 0)).toBe(1)
    })
  })

  describe('sanitizePostgrestSearch & buildProjectsSearchFilter', () => {
    it('returns null on empty or punctuation-only queries', () => {
      expect(sanitizePostgrestSearch('   ')).toBe('')
      expect(buildProjectsSearchFilter('   ')).toBeNull()
      expect(buildProjectsSearchFilter(',()%*\\')).toBeNull()
    })

    it('strips PostgREST operator characters and builds ilike OR filter', () => {
      expect(sanitizePostgrestSearch('  blackframe, (cabin)%  ')).toBe(
        'blackframe cabin'
      )
      expect(buildProjectsSearchFilter('Phnom Penh')).toBe(
        'title.ilike.%Phnom Penh%,slug.ilike.%Phnom Penh%,location.ilike.%Phnom Penh%'
      )
    })
  })

  describe('getVisiblePageNumbers', () => {
    it('shows all pages when totalPages <= 7', () => {
      expect(getVisiblePageNumbers(1, 1)).toEqual([1])
      expect(getVisiblePageNumbers(3, 5)).toEqual([1, 2, 3, 4, 5])
      expect(getVisiblePageNumbers(4, 7)).toEqual([1, 2, 3, 4, 5, 6, 7])
    })

    it('inserts ellipsis cleanly for larger page counts', () => {
      expect(getVisiblePageNumbers(1, 10)).toEqual([1, 2, 'ellipsis', 10])
      expect(getVisiblePageNumbers(5, 10)).toEqual([
        1,
        'ellipsis',
        4,
        5,
        6,
        'ellipsis',
        10,
      ])
      expect(getVisiblePageNumbers(10, 10)).toEqual([1, 'ellipsis', 9, 10])
    })
  })
})
