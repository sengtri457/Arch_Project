import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getServiceClient } from '@/lib/gamification/server-access'
import { getStudentGamificationSummary } from '@/lib/gamification/xp-service'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const supabase = await createClient()
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser()

    if (authErr || !user) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }

    const serviceSupabase = getServiceClient()
    const summary = await getStudentGamificationSummary(serviceSupabase, user.id)

    return NextResponse.json(summary, {
      headers: { 'Cache-Control': 'no-store' },
    })
  } catch (err: any) {
    console.error('[Gamification Summary API] Exception:', err)
    return NextResponse.json(
      { error: err?.message || 'Failed to load gamification summary' },
      { status: 500 }
    )
  }
}
