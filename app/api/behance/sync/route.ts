import { NextResponse } from 'next/server'
import { revalidatePath, revalidateTag } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import {
  buildBehanceFeedUrl,
  filterNewBehanceProjects,
  parseBehanceRss,
  resolveBestCoverUrl,
  type BehanceRssProject,
} from '@/lib/behance'

export async function POST() {
  // 1. Authorize Admin user (matching /api/youtube/sync)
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

  // 2. Fetch and parse public Behance RSS feed
  const feedUrl = buildBehanceFeedUrl(process.env.BEHANCE_USERNAME)
  let xmlText = ''

  try {
    const feedRes = await fetch(feedUrl, {
      cache: 'no-store',
      signal: AbortSignal.timeout(10000),
      headers: {
        Accept: 'application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
      },
    })

    if (!feedRes.ok) {
      return NextResponse.json(
        {
          error: `Behance RSS feed returned HTTP ${feedRes.status}. Please try again later.`,
        },
        { status: 502 }
      )
    }

    xmlText = await feedRes.text()
  } catch (err: any) {
    return NextResponse.json(
      {
        error: `Could not reach Behance RSS feed: ${err?.message || 'Network timeout'}`,
      },
      { status: 502 }
    )
  }

  let parsedItems: BehanceRssProject[] = []
  try {
    parsedItems = parseBehanceRss(xmlText)
  } catch (err: any) {
    return NextResponse.json(
      {
        error: err?.message || 'Received an invalid RSS feed from Behance.',
      },
      { status: 502 }
    )
  }

  if (parsedItems.length === 0) {
    return NextResponse.json({
      success: true,
      inserted: 0,
      skipped: 0,
      total: 0,
      message: 'No projects found in the Behance RSS feed.',
    })
  }

  try {
    // 3. Query existing projects for insert-only deduplication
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

    const { toInsert, skipped } = filterNewBehanceProjects(
      parsedItems,
      existingProjects || []
    )

    if (toInsert.length === 0) {
      return NextResponse.json({
        success: true,
        inserted: 0,
        skipped,
        total: parsedItems.length,
        message: `All ${parsedItems.length} Behance projects are already synced. No existing projects were overwritten.`,
      })
    }

    // 4. Verify upgraded max_808 cover URLs and insert new projects
    const resolvedCovers = await Promise.all(
      toInsert.map((item) =>
        resolveBestCoverUrl(item.coverImageUrl, item.fallbackCoverImageUrl)
      )
    )

    const rowsToInsert = toInsert.map((item, idx) => ({
      title: item.title,
      slug: item.slug,
      description: item.description,
      category: item.category,
      cover_image_url: resolvedCovers[idx],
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

    // 5. Revalidate public portfolio caches
    try {
      revalidateTag('projects', { expire: 0 })
      revalidateTag('featured-projects', { expire: 0 })
      revalidatePath('/projects')
      revalidatePath('/')
    } catch {
      // Ignore revalidation errors outside active Next.js cache contexts
    }

    return NextResponse.json({
      success: true,
      inserted: rowsToInsert.length,
      skipped,
      total: parsedItems.length,
      message: `Synced ${rowsToInsert.length} new Behance project${rowsToInsert.length === 1 ? '' : 's'} (${skipped} already present skipped).`,
    })
  } catch (err: any) {
    return NextResponse.json(
      {
        error: err?.message || 'An error occurred while syncing Behance projects.',
      },
      { status: 500 }
    )
  }
}
