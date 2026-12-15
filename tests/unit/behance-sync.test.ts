import { describe, it, expect, vi } from 'vitest'
import {
  buildBehanceFeedUrl,
  classifyBehanceCategory,
  decodeHtmlEntities,
  extractBehanceId,
  extractCoverImageUrl,
  filterNewBehanceProjects,
  normalizeBehanceUrl,
  parseBehanceRss,
  resolveBestCoverUrl,
  slugifyBehanceTitle,
} from '@/lib/behance'

const SAMPLE_RSS = `<?xml version="1.0" encoding="utf-8" ?>
<rss xmlns:content="http://purl.org/rss/1.0/modules/content/" version="2.0">
<channel>
  <title><![CDATA[Arch Tipsbox]]></title>
  <link>http://www.behance.net/archtipsbox</link>
  <item>
    <title><![CDATA[BLACKFRAME CABIN]]></title>
    <link><![CDATA[https://www.behance.net/gallery/259926371/BLACKFRAME-CABIN]]></link>
    <guid><![CDATA[https://www.behance.net/gallery/259926371/BLACKFRAME-CABIN]]></guid>
    <description><![CDATA[<img src='https://mir-s3-cdn-cf.behance.net/projects/404/cf4071259926371.Y3JvcCwxMzQyLDEwNTAsNTMsMA.jpg' /><br /> ]]></description>
    <content:encoded><![CDATA[<img src='https://mir-s3-cdn-cf.behance.net/projects/404/cf4071259926371.Y3JvcCwxMzQyLDEwNTAsNTMsMA.jpg' /><br /> ]]></content:encoded>
    <pubDate><![CDATA[Mon, 14 Dec 2026 07:31:16 +0000]]></pubDate>
  </item>
  <item>
    <title><![CDATA[BEAN &amp; LEAF COFFEE]]></title>
    <link><![CDATA[https://www.behance.net/gallery/259918995/BEAN-LEAF-COFFEE]]></link>
    <description><![CDATA[<img src='https://mir-s3-cdn-cf.behance.net/projects/404/abc999.jpg' />]]></description>
    <pubDate><![CDATA[Sun, 13 Dec 2026 10:00:00 +0000]]></pubDate>
  </item>
  <item>
    <title><![CDATA[Invalid Host Project]]></title>
    <link><![CDATA[https://evil.example.com/gallery/123456/bad]]></link>
    <description><![CDATA[<img src='https://mir-s3-cdn-cf.behance.net/projects/404/bad.jpg' />]]></description>
    <pubDate><![CDATA[Sun, 13 Dec 2026 09:00:00 +0000]]></pubDate>
  </item>
  <item>
    <title><![CDATA[Untrusted Cover Project]]></title>
    <link><![CDATA[https://www.behance.net/gallery/999999/Untrusted-Cover]]></link>
    <description><![CDATA[<img src='https://evil.example.com/cover.jpg' />]]></description>
    <pubDate><![CDATA[Sun, 13 Dec 2026 08:00:00 +0000]]></pubDate>
  </item>
</channel>
</rss>`

describe('Behance RSS Sync Helpers (lib/behance.ts)', () => {
  describe('buildBehanceFeedUrl', () => {
    it('defaults to archtipsbox and strips leading @', () => {
      expect(buildBehanceFeedUrl()).toBe('https://www.behance.net/feeds/user?username=archtipsbox')
      expect(buildBehanceFeedUrl('')).toBe('https://www.behance.net/feeds/user?username=archtipsbox')
      expect(buildBehanceFeedUrl('@custom_user')).toBe(
        'https://www.behance.net/feeds/user?username=custom_user'
      )
    })
  })

  describe('decodeHtmlEntities', () => {
    it('decodes named and numeric entities in a single pass', () => {
      expect(decodeHtmlEntities('BEAN &amp; LEAF COFFEE')).toBe('BEAN & LEAF COFFEE')
      expect(decodeHtmlEntities('A &quot;Quote&quot; &amp; &#39;Single&#39; &#x2605; &#65;')).toBe(
        'A "Quote" & \'Single\' ★ A'
      )
      expect(decodeHtmlEntities('&amp;lt;script&amp;gt;')).toBe('&lt;script&gt;')
    })
  })

  describe('extractBehanceId & normalizeBehanceUrl', () => {
    it('extracts IDs from valid behance.net gallery URLs and rejects invalid hosts/paths', () => {
      expect(extractBehanceId('https://www.behance.net/gallery/259926371/BLACKFRAME-CABIN')).toBe(
        '259926371'
      )
      expect(normalizeBehanceUrl('http://behance.net/gallery/259926371/BLACKFRAME-CABIN/')).toBe(
        'https://www.behance.net/gallery/259926371/BLACKFRAME-CABIN'
      )
      expect(extractBehanceId('https://evil.com/gallery/259926371/BLACKFRAME-CABIN')).toBeNull()
      expect(extractBehanceId('https://www.behance.net/archtipsbox')).toBeNull()
    })
  })

  describe('extractCoverImageUrl', () => {
    it('upgrades /projects/404/ to /projects/max_808/ and rejects untrusted hosts', () => {
      const cover = extractCoverImageUrl(
        "<img src='https://mir-s3-cdn-cf.behance.net/projects/404/cf4071259926371.jpg' />"
      )
      expect(cover).toEqual({
        coverImageUrl: 'https://mir-s3-cdn-cf.behance.net/projects/max_808/cf4071259926371.jpg',
        fallbackCoverImageUrl: 'https://mir-s3-cdn-cf.behance.net/projects/404/cf4071259926371.jpg',
      })
      expect(extractCoverImageUrl("<img src='https://evil.com/img.jpg' />")).toBeNull()
    })
  })

  describe('slugifyBehanceTitle', () => {
    it('builds URL-safe slugs and falls back to behance-{id} for non-ASCII titles', () => {
      expect(slugifyBehanceTitle('BEAN & LEAF COFFEE', '259918995')).toBe('bean-leaf-coffee')
      expect(slugifyBehanceTitle('Café Résidence', '123')).toBe('cafe-residence')
      expect(slugifyBehanceTitle('🏠✨', '259926371')).toBe('behance-259926371')
    })
  })

  describe('classifyBehanceCategory', () => {
    it('classifies real Archtipsbox titles and falls back to Exterior', () => {
      expect(classifyBehanceCategory('BLACKFRAME CABIN')).toBe('Residential')
      expect(classifyBehanceCategory('POOL VILLA')).toBe('Residential')
      expect(classifyBehanceCategory('Hillside Villa')).toBe('Residential')
      expect(classifyBehanceCategory('Garden Design')).toBe('Landscape')
      expect(classifyBehanceCategory('Hillside Cabin')).toBe('Residential')
      expect(classifyBehanceCategory('Relax House villa')).toBe('Residential')
      expect(classifyBehanceCategory('The Cube Coffee')).toBe('Commercial')
      expect(classifyBehanceCategory('KK Seaside Hotel')).toBe('Commercial')
      expect(classifyBehanceCategory('6F Apartment')).toBe('Residential')
      expect(classifyBehanceCategory('The Green Office')).toBe('Office')
      expect(classifyBehanceCategory('BEAN & LEAF COFFEE')).toBe('Commercial')
      expect(classifyBehanceCategory('Madam Aesthetic Salon')).toBe('Commercial')
      expect(classifyBehanceCategory('Krohom Bookstore')).toBe('Institutional')
      expect(classifyBehanceCategory('Monolith Pavilion')).toBe('Exterior')
    })
  })

  describe('parseBehanceRss', () => {
    it('parses valid RSS items, decodes HTML entities, and skips invalid items', () => {
      const parsed = parseBehanceRss(SAMPLE_RSS)
      expect(parsed).toHaveLength(2)
      expect(parsed[0]).toMatchObject({
        behanceId: '259926371',
        behanceUrl: 'https://www.behance.net/gallery/259926371/BLACKFRAME-CABIN',
        title: 'BLACKFRAME CABIN',
        slug: 'blackframe-cabin',
        category: 'Residential',
        year: '2026',
        coverImageUrl:
          'https://mir-s3-cdn-cf.behance.net/projects/max_808/cf4071259926371.Y3JvcCwxMzQyLDEwNTAsNTMsMA.jpg',
        fallbackCoverImageUrl:
          'https://mir-s3-cdn-cf.behance.net/projects/404/cf4071259926371.Y3JvcCwxMzQyLDEwNTAsNTMsMA.jpg',
      })
      expect(parsed[1].title).toBe('BEAN & LEAF COFFEE')
      expect(parsed[1].slug).toBe('bean-leaf-coffee')
      expect(parsed[1].category).toBe('Commercial')
    })

    it('throws on malformed or non-RSS XML', () => {
      expect(() => parseBehanceRss('<html><body>Not RSS</body></html>')).toThrow(
        'Invalid Behance RSS XML format'
      )
    })
  })

  describe('resolveBestCoverUrl', () => {
    it('returns max_808 when HEAD succeeds and falls back to 404 on error/non-OK', async () => {
      const okFetch = vi.fn().mockResolvedValue({ ok: true }) as unknown as typeof fetch
      const notFoundFetch = vi.fn().mockResolvedValue({ ok: false }) as unknown as typeof fetch
      const failingFetch = vi.fn().mockRejectedValue(new Error('timeout')) as unknown as typeof fetch

      const maxUrl = 'https://mir-s3-cdn-cf.behance.net/projects/max_808/abc.jpg'
      const fallbackUrl = 'https://mir-s3-cdn-cf.behance.net/projects/404/abc.jpg'

      await expect(resolveBestCoverUrl(maxUrl, fallbackUrl, okFetch)).resolves.toBe(maxUrl)
      await expect(resolveBestCoverUrl(maxUrl, fallbackUrl, notFoundFetch)).resolves.toBe(
        fallbackUrl
      )
      await expect(resolveBestCoverUrl(maxUrl, fallbackUrl, failingFetch)).resolves.toBe(
        fallbackUrl
      )
    })
  })

  describe('filterNewBehanceProjects', () => {
    it('skips existing behance_id, slug, normalized title, and intra-batch duplicates', () => {
      const items = parseBehanceRss(SAMPLE_RSS)
      const duplicateItem = { ...items[0], behanceId: '999999', slug: 'different-slug' }

      const { toInsert, skipped } = filterNewBehanceProjects(
        [...items, duplicateItem],
        [{ behance_id: null, slug: 'manual-slug', title: '  blackframe   cabin  ' }]
      )

      expect(toInsert).toHaveLength(1)
      expect(toInsert[0].behanceId).toBe('259918995')
      expect(skipped).toBe(2)
    })
  })
})
