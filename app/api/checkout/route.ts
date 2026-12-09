import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { createServerClient } from '@supabase/ssr'
import { createClient } from '@supabase/supabase-js'
import { BakongKHQR, IndividualInfo, khqrData } from 'bakong-khqr'
import { getClientIp, rateLimit } from '@/lib/rate-limit'
import { computeKhqrMd5 } from '@/lib/payments/bakong'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  try {
    const limiter = rateLimit(`checkout:${getClientIp(request)}`, 10, 60_000)
    if (!limiter.ok) {
      return NextResponse.json(
        { error: 'Too many checkout attempts. Please wait a moment.' },
        { status: 429, headers: { 'Retry-After': String(limiter.retryAfter) } }
      )
    }

    const cookieStore = await cookies()

    // 1. Initialize Supabase Server Client
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll() {
            return cookieStore.getAll()
          },
          setAll(cookiesToSet: { name: string; value: string; options?: Record<string, unknown> }[]) {
            try {
              cookiesToSet.forEach(({ name, value, options }) =>
                cookieStore.set(name, value, options)
              )
            } catch {
              // The `setAll` method was called from a Server Component.
            }
          },
        },
      }
    )

    // 2. Authenticate the active user session
    const { data: { user }, error: authErr } = await supabase.auth.getUser()
    if (authErr || !user) {
      return NextResponse.json({ error: 'Unauthorized user session' }, { status: 401 })
    }

    // 3. Extract request parameters
    const body = await request.json()
    const { courseId, planId, promoCode, forceNew } = body as {
      courseId?: string
      planId?: string | number
      promoCode?: string
      forceNew?: boolean
    }

    if ((!courseId && !planId) || (courseId && planId)) {
      return NextResponse.json({ error: 'Provide exactly one of courseId or planId' }, { status: 400 })
    }
    if (courseId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(courseId))) {
      return NextResponse.json({ error: 'Invalid course ID format' }, { status: 400 })
    }

    let checkoutAmount = 49.99
    let targetPlanId: number | null = null
    let targetCourseId: string | null = null
    let planBillingInterval = 'monthly'
    let courseSlug = ''

    // 4. Determine cost and type
    if (planId) {
      targetPlanId = parseInt(String(planId), 10)
      if (!Number.isInteger(targetPlanId) || targetPlanId < 1 || targetPlanId > 100) {
        return NextResponse.json({ error: 'Invalid subscription plan ID' }, { status: 400 })
      }
      const { data: plan, error: planErr } = await supabase
        .from('subscription_plans')
        .select('price_usd, billing_interval')
        .eq('plan_id', targetPlanId)
        .single()

      if (planErr || !plan) {
        return NextResponse.json({ error: 'Invalid subscription plan ID' }, { status: 400 })
      }
      checkoutAmount = parseFloat(plan.price_usd)
      planBillingInterval = plan.billing_interval || 'monthly'
    } else if (courseId) {
      targetCourseId = courseId
      const { data: course, error: courseErr } = await supabase
        .from('courses')
        .select('title, slug, price')
        .eq('course_id', targetCourseId)
        .single()

      if (courseErr || !course) {
        return NextResponse.json({ error: 'Invalid course ID' }, { status: 400 })
      }
      courseSlug = course.slug
      checkoutAmount = course.price ? parseFloat(course.price) : 49.99
    }

    const originalAmount = checkoutAmount

    // Apply Promo Code discount if provided
    let appliedPromoCode: string | null = null
    if (promoCode) {
      if (typeof promoCode !== 'string' || promoCode.trim().length > 50) {
        return NextResponse.json({ error: 'Invalid promo code' }, { status: 400 })
      }
      const { data: promo, error: promoErr } = await supabase
        .from('promo_codes')
        .select('*')
        .eq('code', promoCode.toUpperCase().trim())
        .single()

      if (!promoErr && promo) {
        const isExpired = promo.expires_at && new Date(promo.expires_at) < new Date()
        const isLimitReached =
          promo.max_redemptions !== null && promo.redemptions_count >= promo.max_redemptions

        if (promo.is_active && !isExpired && !isLimitReached) {
          appliedPromoCode = promo.code
          if (promo.discount_type === 'percentage') {
            checkoutAmount = checkoutAmount * (1 - parseFloat(promo.discount_value) / 100)
          } else {
            checkoutAmount = Math.max(0, checkoutAmount - parseFloat(promo.discount_value))
          }
        }
      }
    }

    // Clamp to whole cents so KHQR never encodes >2-decimal amounts
    checkoutAmount = Math.round(checkoutAmount * 100) / 100

    const supabaseAdmin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      }
    )

    // Ensure profile exists for user to prevent foreign key violation on checkout/payment tables
    const { data: existingProfile } = await supabaseAdmin
      .from('profiles')
      .select('id')
      .eq('id', user.id)
      .maybeSingle()

    if (!existingProfile) {
      await supabaseAdmin.from('profiles').insert({
        id: user.id,
        email: user.email,
        full_name: user.user_metadata?.full_name || user.email?.split('@')[0] || 'Student',
        role: 'student',
        is_active: true,
      })
    }

    const billNumber = `BILL-${Date.now()}-${Math.floor(Math.random() * 1000)}`

    // If promo code covers 100% of price (or free checkout), bypass QR generation and fulfill immediately
    if (checkoutAmount <= 0) {
      const { data: transaction, error: txError } = await supabaseAdmin
        .from('payment_transactions')
        .insert({
          user_id: user.id,
          plan_id: targetPlanId,
          course_id: targetCourseId,
          payment_method: 'promo_free',
          bill_number: billNumber,
          amount: 0,
          currency: 'USD',
          khqr_payload: null,
          payment_status: 'completed',
          completed_at: new Date().toISOString(),
          promo_code: appliedPromoCode,
        })
        .select()
        .single()

      if (txError || !transaction) {
        console.error('Database free transaction insertion failed:', txError)
        return NextResponse.json(
          {
            error: `Database transaction insertion failed: ${txError?.message || 'Unknown database error'}`,
            details: txError,
          },
          { status: 500 }
        )
      }

      if (targetCourseId) {
        await supabaseAdmin
          .from('course_enrollments')
          .upsert(
            {
              student_id: user.id,
              course_id: targetCourseId,
              status: 'active',
              enrolled_at: new Date().toISOString(),
            },
            { onConflict: 'student_id,course_id' }
          )

        if (user.email) {
          await supabaseAdmin
            .from('pending_enrollments')
            .update({
              status: 'completed',
              transaction_reference: billNumber,
              updated_at: new Date().toISOString(),
            })
            .eq('email', user.email.toLowerCase())
            .eq('course_id', targetCourseId)
            .eq('status', 'pending')
        }
      }

      if (targetPlanId) {
        const startDate = new Date()
        const endDate = new Date(startDate)
        if (planBillingInterval === 'yearly') {
          endDate.setFullYear(startDate.getFullYear() + 1)
        } else {
          endDate.setMonth(startDate.getMonth() + 1)
        }

        await supabaseAdmin
          .from('user_subscriptions')
          .upsert(
            {
              user_id: user.id,
              plan_id: targetPlanId,
              status: 'active',
              current_period_start: startDate.toISOString(),
              current_period_end: endDate.toISOString(),
              last_transaction_id: transaction.transaction_id,
            },
            { onConflict: 'user_id' }
          )
      }

      const { data: currentProfile } = await supabaseAdmin
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .maybeSingle()

      if (currentProfile && currentProfile.role !== 'admin' && currentProfile.role !== 'instructor') {
        await supabaseAdmin
          .from('profiles')
          .update({ role: 'student' })
          .eq('id', user.id)
      }

      if (appliedPromoCode) {
        const { data: promoData } = await supabaseAdmin
          .from('promo_codes')
          .select('redemptions_count')
          .eq('code', appliedPromoCode)
          .single()

        if (promoData) {
          await supabaseAdmin
            .from('promo_codes')
            .update({ redemptions_count: (promoData.redemptions_count || 0) + 1 })
            .eq('code', appliedPromoCode)
        }
      }

      return NextResponse.json({
        success: true,
        completed: true,
        transactionId: transaction.transaction_id,
        billNumber: transaction.bill_number,
        amount: 0,
        originalAmount,
        courseSlug,
      })
    }

    // 5. Paid KHQR Checkout (Option A): manage temporary intent in khqr_checkout_sessions
    const accountID = process.env.BAKONG_ACCOUNT_ID?.trim()
    const merchantName = process.env.BAKONG_MERCHANT_NAME?.replace(/"/g, '').trim()
    const merchantCity = (process.env.BAKONG_MERCHANT_CITY || 'Phnom Penh').replace(/"/g, '').trim()

    if (!accountID || !merchantName) {
      console.error('Missing BAKONG_ACCOUNT_ID or BAKONG_MERCHANT_NAME environment variables')
      return NextResponse.json({ error: 'Payment gateway is not configured' }, { status: 500 })
    }

    // Reuse active unexpired KHQR session if matching user, target, amount, and promo
    if (!forceNew) {
      const minExpiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString()
      let reuseQuery = supabaseAdmin
        .from('khqr_checkout_sessions')
        .select('*')
        .eq('user_id', user.id)
        .eq('status', 'awaiting_payment')
        .eq('amount', checkoutAmount)
        .gt('expires_at', minExpiresAt)
        .order('created_at', { ascending: false })
        .limit(1)

      if (targetCourseId) {
        reuseQuery = reuseQuery.eq('course_id', targetCourseId).is('plan_id', null)
      } else if (targetPlanId !== null) {
        reuseQuery = reuseQuery.eq('plan_id', targetPlanId).is('course_id', null)
      }

      if (appliedPromoCode) {
        reuseQuery = reuseQuery.eq('promo_code', appliedPromoCode)
      } else {
        reuseQuery = reuseQuery.is('promo_code', null)
      }

      const { data: existingSession, error: reuseErr } = await reuseQuery.maybeSingle()

      if (reuseErr && (reuseErr.code === '42P01' || reuseErr.code === 'PGRST205')) {
        console.error('Missing khqr_checkout_sessions table:', reuseErr)
        return NextResponse.json(
          {
            error:
              'Database migration required: run supabase/migrations/20261208000000_khqr_checkout_sessions.sql in Supabase SQL Editor.',
          },
          { status: 500 }
        )
      }

      if (existingSession) {
        return NextResponse.json({
          success: true,
          reused: true,
          sessionId: existingSession.session_id,
          billNumber: existingSession.bill_number,
          amount: Number(existingSession.amount),
          originalAmount,
          khqrPayload: existingSession.khqr_payload,
          khqrMd5: existingSession.khqr_md5,
          expiresAt: existingSession.expires_at,
          merchantName,
          courseSlug,
        })
      }
    }

    // Expire any superseded awaiting_payment sessions for this user + target
    let expireQuery = supabaseAdmin
      .from('khqr_checkout_sessions')
      .update({ status: 'expired' })
      .eq('user_id', user.id)
      .eq('status', 'awaiting_payment')

    if (targetCourseId) {
      expireQuery = expireQuery.eq('course_id', targetCourseId)
    } else if (targetPlanId !== null) {
      expireQuery = expireQuery.eq('plan_id', targetPlanId)
    }
    await expireQuery

    // 6. Generate Bakong KHQR Payload
    const expirationTimestamp = Date.now() + 2 * 60 * 60 * 1000
    const khqrHelper = new BakongKHQR()
    const merchantInfo = new IndividualInfo(
      accountID,
      merchantName,
      merchantCity,
      {
        amount: checkoutAmount,
        currency: khqrData.currency.usd,
        billNumber,
        storeLabel: 'ArchViz Academy',
        terminalLabel: 'Web Checkout',
        expirationTimestamp,
      }
    )

    const khqrResult = khqrHelper.generateIndividual(merchantInfo)

    if (khqrResult?.status?.code !== undefined && khqrResult?.status?.code !== 0) {
      console.error('Bakong KHQR compilation error status:', khqrResult.status)
      return NextResponse.json(
        {
          error: `Failed to compile KHQR: ${khqrResult.status.message || 'Unknown Error'}`,
        },
        { status: 400 }
      )
    }

    const qrPayload = khqrResult?.data?.qr || ''
    if (!qrPayload) {
      return NextResponse.json(
        { error: 'Failed to compile KHQR payload string (empty response)' },
        { status: 500 }
      )
    }

    const khqrMd5 = khqrResult?.data?.md5 || computeKhqrMd5(qrPayload)
    const expiresAtIso = new Date(expirationTimestamp).toISOString()

    // 7. Insert awaiting_payment session (payment_transactions is only written once completed)
    const { data: session, error: sessionErr } = await supabaseAdmin
      .from('khqr_checkout_sessions')
      .insert({
        user_id: user.id,
        plan_id: targetPlanId,
        course_id: targetCourseId,
        bill_number: billNumber,
        amount: checkoutAmount,
        currency: 'USD',
        khqr_payload: qrPayload,
        khqr_md5: khqrMd5,
        status: 'awaiting_payment',
        expires_at: expiresAtIso,
        promo_code: appliedPromoCode,
      })
      .select()
      .single()

    if (sessionErr || !session) {
      if (sessionErr?.code === '42P01' || sessionErr?.code === 'PGRST205') {
        return NextResponse.json(
          {
            error:
              'Database migration required: run supabase/migrations/20261208000000_khqr_checkout_sessions.sql in Supabase SQL Editor.',
          },
          { status: 500 }
        )
      }
      console.error('Database KHQR session insertion failed:', sessionErr)
      return NextResponse.json(
        {
          error: `Database checkout session insertion failed: ${sessionErr?.message || 'Unknown database error'}`,
          details: sessionErr,
        },
        { status: 500 }
      )
    }

    // 8. Return payment details to client
    return NextResponse.json({
      success: true,
      reused: false,
      sessionId: session.session_id,
      billNumber: session.bill_number,
      amount: Number(session.amount),
      originalAmount,
      khqrPayload: session.khqr_payload,
      khqrMd5: session.khqr_md5,
      expiresAt: session.expires_at,
      merchantName,
      courseSlug,
    })
  } catch (err: unknown) {
    console.error('Checkout session compilation error:', err)
    const message = err instanceof Error ? err.message : 'Internal Server Error'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
