export const DEFAULT_BEHANCE_USERNAME = 'archtipsbox'

export interface BehanceRssProject {
  behanceId: string
  behanceUrl: string
  title: string
  slug: string
  description: string
  coverImageUrl: string
  fallbackCoverImageUrl: string
  category: string
  year: string
  publishedAt: string
}

export interface ExistingProjectRef {
  behance_id?: string | null
  slug?: string | null
  title?: string | null
}

/**
 * Builds the public Behance user RSS feed URL.
 */
export function buildBehanceFeedUrl(username?: string): string {
  const trimmed = (username || '').trim().replace(/^@+/, '')
  const resolved = trimmed || DEFAULT_BEHANCE_USERNAME
  return `https://www.behance.net/feeds/user?username=${encodeURIComponent(resolved)}`
}

/**
 * Strips wrapping CDATA markers from an XML element value.
 */
export function stripCdata(value: string): string {
  if (!value) return ''
  return value.replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/i, '$1').trim()
}

/**
 * Decodes HTML/XML entities in a single pass so doubly-encoded strings are not over-decoded.
 */
export function decodeHtmlEntities(input: string): string {
  if (!input) return ''
  const namedEntities: Record<string, string> = {
    '&amp;': '&',
    '&lt;': '<',
    '&gt;': '>',
    '&quot;': '"',
    '&#39;': "'",
    '&apos;': "'",
  }

  return input.replace(
    /&(amp|lt|gt|quot|apos|#39|#x[0-9a-fA-F]+|#\d+);/g,
    (match, body: string) => {
      const lower = match.toLowerCase()
      if (namedEntities[lower]) {
        return namedEntities[lower]
      }
      if (body.startsWith('#x') || body.startsWith('#X')) {
        const codePoint = parseInt(body.slice(2), 16)
        return Number.isFinite(codePoint) && codePoint > 0 && codePoint <= 0x10ffff
          ? String.fromCodePoint(codePoint)
          : match
      }
      if (body.startsWith('#')) {
        const codePoint = parseInt(body.slice(1), 10)
        return Number.isFinite(codePoint) && codePoint > 0 && codePoint <= 0x10ffff
          ? String.fromCodePoint(codePoint)
          : match
      }
      return match
    }
  )
}

function isBehanceHostname(hostname: string): boolean {
  const host = hostname.toLowerCase()
  return host === 'behance.net' || host.endsWith('.behance.net')
}

/**
 * Extracts the numeric Behance project ID from a verified behance.net gallery URL.
 */
export function extractBehanceId(url: string): string | null {
  if (!url) return null
  try {
    const parsed = new URL(url.trim())
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null
    }
    if (!isBehanceHostname(parsed.hostname)) {
      return null
    }
    const match = parsed.pathname.match(/\/gallery\/(\d+)(?:\/|$)/)
    return match ? match[1] : null
  } catch {
    return null
  }
}

/**
 * Normalizes a Behance gallery URL to canonical https://www.behance.net/gallery/... form.
 */
export function normalizeBehanceUrl(url: string): string | null {
  const id = extractBehanceId(url)
  if (!id) return null
  try {
    const parsed = new URL(url.trim())
    const cleanPath = parsed.pathname.replace(/\/+$/, '')
    return `https://www.behance.net${cleanPath}`
  } catch {
    return null
  }
}

/**
 * Extracts the cover image URL from RSS item HTML and returns both max_808 and fallback URLs.
 */
export function extractCoverImageUrl(
  html: string
): { coverImageUrl: string; fallbackCoverImageUrl: string } | null {
  if (!html) return null
  const imgMatch = html.match(/<img[^>]+src=["']([^"']+)["']/i)
  if (!imgMatch?.[1]) return null

  const rawUrl = decodeHtmlEntities(imgMatch[1].trim())
  try {
    const parsed = new URL(rawUrl)
    if (parsed.protocol !== 'https:') return null
    if (parsed.hostname.toLowerCase() !== 'mir-s3-cdn-cf.behance.net') {
      return null
    }
    const canonical = parsed.toString()
    const upgraded = canonical.includes('/projects/404/')
      ? canonical.replace('/projects/404/', '/projects/max_808/')
      : canonical
    return {
      coverImageUrl: upgraded,
      fallbackCoverImageUrl: canonical,
    }
  } catch {
    return null
  }
}

/**
 * Extracts plain text from an RSS description HTML fragment.
 */
export function extractPlainDescription(html: string): string {
  if (!html) return ''
  const withoutTags = html.replace(/<[^>]*>/g, ' ')
  return decodeHtmlEntities(withoutTags).replace(/\s+/g, ' ').trim()
}

/**
 * Converts a project title into a URL-safe slug matching /^[a-z0-9]+(?:-[a-z0-9]+)*$/.
 */
export function slugifyBehanceTitle(title: string, behanceId: string): string {
  const normalized = title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

  if (normalized && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(normalized)) {
    return normalized
  }
  return `behance-${behanceId}`
}

/**
 * Classifies a Behance project into an Archtipsbox portfolio category based on title keywords.
 */
export function classifyBehanceCategory(title: string): string {
  if (!title) return 'Exterior'
  if (/(bookstore|school|kindergarten|museum|library|institutional)/i.test(title)) {
    return 'Institutional'
  }
  if (/(coffee|cafe|hotel|mall|salon|commercial|retail|shop|restaurant)/i.test(title)) {
    return 'Commercial'
  }
  if (/(office|headquarters|tower)/i.test(title)) {
    return 'Office'
  }
  if (/(villa|house|cabin|apartment|residential|home)/i.test(title)) {
    return 'Residential'
  }
  if (/(garden|landscape|park)/i.test(title)) {
    return 'Landscape'
  }
  return 'Exterior'
}

/**
 * Normalizes a title for case- and whitespace-insensitive deduplication.
 */
export function normalizeTitleForDedup(title: string): string {
  return title.trim().replace(/\s+/g, ' ').toLowerCase()
}

function extractXmlTag(block: string, tagName: string): string {
  const escaped = tagName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const regex = new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, 'i')
  const match = block.match(regex)
  return match ? stripCdata(match[1]) : ''
}

function parsePubDate(rawPubDate: string): { publishedAt: string; year: string } {
  const parsed = rawPubDate ? new Date(rawPubDate) : new Date()
  const valid = !Number.isNaN(parsed.getTime()) ? parsed : new Date()
  return {
    publishedAt: valid.toISOString(),
    year: valid.getUTCFullYear().toString(),
  }
}

/**
 * Parses a Behance user RSS XML document into normalized Behance project records.
 */
export function parseBehanceRss(xml: string): BehanceRssProject[] {
  if (!xml || !/<rss[\s>]/i.test(xml) || !/<channel[\s>]/i.test(xml)) {
    throw new Error('Invalid Behance RSS XML format')
  }

  const itemMatches = xml.match(/<item\b[^>]*>[\s\S]*?<\/item>/gi) || []
  const results: BehanceRssProject[] = []

  for (const itemXml of itemMatches) {
    const rawTitle = extractXmlTag(itemXml, 'title')
    const title = decodeHtmlEntities(rawTitle).replace(/\s+/g, ' ').trim()
    if (!title) continue

    const rawLink = extractXmlTag(itemXml, 'link') || extractXmlTag(itemXml, 'guid')
    const decodedLink = decodeHtmlEntities(rawLink).trim()
    const behanceId = extractBehanceId(decodedLink)
    const behanceUrl = normalizeBehanceUrl(decodedLink)
    if (!behanceId || !behanceUrl) continue

    const contentHtml =
      extractXmlTag(itemXml, 'content:encoded') || extractXmlTag(itemXml, 'description')
    const cover = extractCoverImageUrl(contentHtml)
    if (!cover) continue

    const rawPubDate = extractXmlTag(itemXml, 'pubDate')
    const { publishedAt, year } = parsePubDate(rawPubDate)

    results.push({
      behanceId,
      behanceUrl,
      title,
      slug: slugifyBehanceTitle(title, behanceId),
      description: extractPlainDescription(contentHtml),
      coverImageUrl: cover.coverImageUrl,
      fallbackCoverImageUrl: cover.fallbackCoverImageUrl,
      category: classifyBehanceCategory(title),
      year,
      publishedAt,
    })
  }

  return results
}

/**
 * Verifies the upgraded max_808 cover URL via HEAD and falls back to the RSS 404 cover if unavailable.
 */
export async function resolveBestCoverUrl(
  coverImageUrl: string,
  fallbackCoverImageUrl: string,
  fetchImpl: typeof fetch = fetch
): Promise<string> {
  if (coverImageUrl === fallbackCoverImageUrl) {
    return coverImageUrl
  }

  try {
    const res = await fetchImpl(coverImageUrl, {
      method: 'HEAD',
      signal: AbortSignal.timeout(4000),
    })
    return res.ok ? coverImageUrl : fallbackCoverImageUrl
  } catch {
    return fallbackCoverImageUrl
  }
}

/**
 * Filters fetched Behance RSS projects against existing DB rows and intra-batch duplicates.
 */
export function filterNewBehanceProjects(
  items: BehanceRssProject[],
  existing: ExistingProjectRef[]
): { toInsert: BehanceRssProject[]; skipped: number } {
  const seenBehanceIds = new Set<string>()
  const seenSlugs = new Set<string>()
  const seenTitles = new Set<string>()

  for (const row of existing) {
    if (row.behance_id) seenBehanceIds.add(row.behance_id.trim())
    if (row.slug) seenSlugs.add(row.slug.trim().toLowerCase())
    if (row.title) seenTitles.add(normalizeTitleForDedup(row.title))
  }

  const toInsert: BehanceRssProject[] = []
  let skipped = 0

  for (const item of items) {
    const idKey = item.behanceId.trim()
    const slugKey = item.slug.trim().toLowerCase()
    const titleKey = normalizeTitleForDedup(item.title)

    if (
      seenBehanceIds.has(idKey) ||
      seenSlugs.has(slugKey) ||
      seenTitles.has(titleKey)
    ) {
      skipped++
      continue
    }

    seenBehanceIds.add(idKey)
    seenSlugs.add(slugKey)
    seenTitles.add(titleKey)
    toInsert.push(item)
  }

  return { toInsert, skipped }
}
