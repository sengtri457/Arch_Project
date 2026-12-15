import { NextResponse } from 'next/server'
import { revalidatePath, revalidateTag } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import {
  MAX_BEHANCE_IMPORT_URLS,
  buildBehanceEmbedUrl,
  classifyBehanceCategory,
  filterNewBehanceProjects,
  normalizeImportYear,
  parseBehanceEmbedMeta,
  parseBehanceUrlList,
  slugifyBehanceTitle,
  type BehanceRssProject,
  type InvalidBehanceUrlLine,
} from '@/lib/behance'

const FETCH_CONCURRENCY = 5

export async function POST(request: Request) {
  // 1. Authorize Admin user
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return NextResponse.json(
      { error: 'Unauthorized: Sign in required.' },
      { status: 401 }
    )
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single()

  if (!profile || profile.role !== 'admin') {
    return NextResponse.json(
      { error: 'Unauthorized: Admin access required.' },
      { status: 401 }
    )
  }

  // 2. Parse request payload
  let body: { urlsText?: string; urls?: string[]; defaultYear?: string } = {}
  try {
    body = await request.json()
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON request body.' },
      { status: 400 }
    )
  }

  const rawText =
    typeof body.urlsText === 'string'
      ? body.urlsText
      : Array.isArray(body.urls)
        ? body.urls.join('\n')
        : ''

  const parsedList = parseBehanceUrlList(rawText, MAX_BEHANCE_IMPORT_URLS)

  if (parsedList.valid.length === 0 && parsedList.invalid.length === 0) {
    return NextResponse.json(
      { error: 'Please paste at least one Behance project URL.' },
      { status: 400 }
    )
  }

  if (parsedList.valid.length === 0) {
    return NextResponse.json(
      {
        error: 'No valid Behance gallery URLs found.',
        failed: parsedList.invalid,
      },
      { status: 400 }
    )
  }

  const year = normalizeImportYear(body.defaultYear)
  const failed: InvalidBehanceUrlLine[] = [...parsedList.invalid]

  try {
    // 3. Query existing projects to pre-skip known behance_ids before fetching Behance
    const { data: existingProjects, error: existingError } = await supabase
      .from('projects')
      .select('behance_id, slug, title')

    if (existingError) {
      const msg = existingError.message || ''
      if (existingError.code === '42703' || msg.includes('behance_id')) {
        return NextResponse.json(
          {
            error:
              'Database schema is missing Behance columns. Please run migration 20261215000000_add_behance_project_fields.sql in Supabase SQL Editor.',
          },
          { status: 500 }
        )
      }
      throw existingError
    }

    const existingBehanceIds = new Set(
      (existingProjects || [])
        .map((row) => row.behance_id?.trim())
        .filter((id): id is string => Boolean(id))
    )

    const pendingItems = []
    let preSkipped = 0

    for (const item of parsedList.valid) {
      if (existingBehanceIds.has(item.behanceId)) {
        preSkipped++
      } else {
        pendingItems.push(item)
      }
    }

    // 4. Fetch Behance public embed metadata in bounded concurrent batches
    const fetchedProjects: BehanceRssProject[] = []

    for (let i = 0; i < pendingItems.length; i += FETCH_CONCURRENCY) {
      const chunk = pendingItems.slice(i, i + FETCH_CONCURRENCY)
      const chunkResults = await Promise.all(
        chunk.map(async (item) => {
          try {
            const res = await fetch(buildBehanceEmbedUrl(item.behanceId), {
              cache: 'no-store',
              signal: AbortSignal.timeout(8000),
              headers: {
                Accept: 'text/html;q=0.9,*/*;q=0.8',
              },
            })

            if (!res.ok) {
              failed.push({
                line: item.behanceUrl,
                reason: `Behance embed returned HTTP ${res.status}`,
              })
              return null
            }

            const html = await res.text()
            const meta = parseBehanceEmbedMeta(html)
            if (!meta) {
              failed.push({
                line: item.behanceUrl,
                reason: 'Could not extract project title or cover from Behance embed',
              })
              return null
            }

            const project: BehanceRssProject = {
              behanceId: item.behanceId,
              behanceUrl: item.behanceUrl,
              title: meta.title,
              slug: slugifyBehanceTitle(meta.title, item.behanceId),
              description: '',
              coverImageUrl: meta.coverImageUrl,
              fallbackCoverImageUrl: meta.coverImageUrl,
              category: classifyBehanceCategory(meta.title),
              year,
              publishedAt: new Date().toISOString(),
            }
            return project
          } catch (err: any) {
            failed.push({
              line: item.behanceUrl,
              reason: err?.message || 'Failed to reach Behance embed',
            })
            return null
          }
        })
      )

      for (const proj of chunkResults) {
        if (proj) {
          fetchedProjects.push(proj)
        }
      }
    }

    // 5. Final insert-only deduplication against existing slugs/titles
    const { toInsert, skipped: dedupSkipped } = filterNewBehanceProjects(
      fetchedProjects,
      existingProjects || []
    )
    const totalSkipped = preSkipped + dedupSkipped + parsedList.duplicateCount

    if (toInsert.length > 0) {
      const rowsToInsert = toInsert.map((item) => ({
        title: item.title,
        slug: item.slug,
        description: item.description,
        category: item.category,
        cover_image_url: item.coverImageUrl,
        behance_id: item.behanceId,
        behance_url: item.behanceUrl,
        year: item.year,
        is_published: true,
        is_featured: false,
        created_by: user.id,
        created_at: item.publishedAt,
      }))

      const { error: insertError } = await supabase
        .from('projects')
        .insert(rowsToInsert)

      if (insertError) {
        throw insertError
      }

      try {
        revalidateTag('projects', { expire: 0 })
        revalidateTag('featured-projects', { expire: 0 })
        revalidatePath('/projects')
        revalidatePath('/')
      } catch {
        // Ignore revalidation errors outside active Next.js cache contexts
      }
    }

    const total = parsedList.valid.length + parsedList.invalid.length
    const messageParts = [
      `Imported ${toInsert.length} project${toInsert.length === 1 ? '' : 's'}`,
      `${totalSkipped} already present skipped`,
    ]
    if (failed.length > 0) {
      messageParts.push(`${failed.length} failed`)
    }
    if (parsedList.truncatedCount > 0) {
      messageParts.push(
        `${parsedList.truncatedCount} over ${MAX_BEHANCE_IMPORT_URLS}-URL limit ignored`
      )
    }

    return NextResponse.json({
      success: true,
      inserted: toInsert.length,
      skipped: totalSkipped,
      failed,
      truncated: parsedList.truncatedCount,
      total,
      message: `${messageParts.join(' · ')}.`,
    })
  } catch (err: any) {
    return NextResponse.json(
      {
        error: err?.message || 'An error occurred while importing Behance URLs.',
      },
      { status: 500 }
    )
  }
}
