import { describe, it, expect } from 'vitest'
import {
  MAX_BEHANCE_IMPORT_URLS,
  buildBehanceEmbedUrl,
  normalizeImportYear,
  parseBehanceEmbedMeta,
  parseBehanceUrlList,
} from '@/lib/behance'

describe('Behance URL Batch Import Helpers (lib/behance.ts)', () => {
  describe('buildBehanceEmbedUrl', () => {
    it('builds the official Behance embed card URL', () => {
      expect(buildBehanceEmbedUrl('259100919')).toBe(
        'https://www.behance.net/embed/project/259100919?ilo0=1'
      )
    })
  })

  describe('normalizeImportYear', () => {
    it('keeps valid 4-digit years and falls back for invalid inputs', () => {
      const currentYear = new Date().getUTCFullYear().toString()
      expect(normalizeImportYear('2024')).toBe('2024')
      expect(normalizeImportYear(' 2023 ')).toBe('2023')
      expect(normalizeImportYear('')).toBe(currentYear)
      expect(normalizeImportYear('abc')).toBe(currentYear)
    })
  })

  describe('parseBehanceUrlList', () => {
    it('parses valid URLs, ignores blank lines, tracks invalid lines, and deduplicates by project ID', () => {
      const input = `
        https://www.behance.net/gallery/259926371/BLACKFRAME-CABIN
        http://behance.net/gallery/259926371/renamed-slug/
        https://evil.example.com/gallery/12345/fake
        not a url
        https://www.behance.net/gallery/259100919/Madam-Aesthetic-Salon/
      `

      const result = parseBehanceUrlList(input)
      expect(result.valid).toEqual([
        {
          behanceId: '259926371',
          behanceUrl: 'https://www.behance.net/gallery/259926371/BLACKFRAME-CABIN',
          rawLine: 'https://www.behance.net/gallery/259926371/BLACKFRAME-CABIN',
        },
        {
          behanceId: '259100919',
          behanceUrl: 'https://www.behance.net/gallery/259100919/Madam-Aesthetic-Salon',
          rawLine: 'https://www.behance.net/gallery/259100919/Madam-Aesthetic-Salon/',
        },
      ])
      expect(result.duplicateCount).toBe(1)
      expect(result.truncatedCount).toBe(0)
      expect(result.invalid).toHaveLength(2)
    })

    it('enforces the MAX_BEHANCE_IMPORT_URLS batch cap', () => {
      const urls = Array.from({ length: MAX_BEHANCE_IMPORT_URLS + 5 }, (_, idx) => {
        const id = 100000 + idx
        return `https://www.behance.net/gallery/${id}/project-${idx}`
      }).join('\n')

      const result = parseBehanceUrlList(urls)
      expect(result.valid).toHaveLength(MAX_BEHANCE_IMPORT_URLS)
      expect(result.truncatedCount).toBe(5)
    })
  })

  describe('parseBehanceEmbedMeta', () => {
    it('extracts decoded title and highest-priority cover image while ignoring bare CDN prefixes', () => {
      const html = `
        <html>
          <head>
            <title>BEAN &amp; LEAF COFFEE :: Behance</title>
            <script>
              window.__CONFIG__ = {
                prefix: "https:\\/\\/mir-s3-cdn-cf.behance.net\\/projects\\/max_808_webp"
              };
            </script>
          </head>
          <body>
            <img src="https://mir-s3-cdn-cf.behance.net/projects/202_webp/2859ef259100919.Y3JvcC.jpg" />
            <img src="https://mir-s3-cdn-cf.behance.net/projects/404_webp/2859ef259100919.Y3JvcC.jpg" />
            <img src="https://mir-s3-cdn-cf.behance.net/projects/max_808_webp/2859ef259100919.Y3JvcC.jpg" />
          </body>
        </html>
      `

      expect(parseBehanceEmbedMeta(html)).toEqual({
        title: 'BEAN & LEAF COFFEE',
        coverImageUrl:
          'https://mir-s3-cdn-cf.behance.net/projects/max_808_webp/2859ef259100919.Y3JvcC.jpg',
      })
    })

    it('returns null when title is missing/generic or cover URL is untrusted/missing', () => {
      expect(
        parseBehanceEmbedMeta(
          '<title>Behance</title><img src="https://mir-s3-cdn-cf.behance.net/projects/404/a.jpg" />'
        )
      ).toBeNull()
      expect(
        parseBehanceEmbedMeta(
          '<title>Page Not Found :: Behance</title><img src="https://mir-s3-cdn-cf.behance.net/projects/404/a.jpg" />'
        )
      ).toBeNull()
      expect(
        parseBehanceEmbedMeta(
          '<title>Valid Project :: Behance</title><img src="https://evil.example.com/a.jpg" />'
        )
      ).toBeNull()
    })
  })
})
