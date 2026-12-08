import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { createServerClient } from '@supabase/ssr'
import { createClient } from '@supabase/supabase-js'
import { rateLimit } from '@/lib/rate-limit'
import { computeKhqrMd5, verifyBakongTransactionByMd5 } from '@/lib/payments/bakong'
import {
  fulfillPaymentTransaction,
  promoteKhqrSessionToCompletedTransaction,
} from '@/lib/payments/fulfillment'

export const preferredRegion = ['sin1']

export async function GET(request: Request) {
  try {
    const cookieStore = await cookies()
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
            } catch {}
          },
        },
      }
    )

    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser()

    if (authErr || !user) {
      return NextResponse.json({ error: 'Unauthorized user session' }, { status: 401 })
    }

    const limiter = rateLimit(`checkout-status:${user.id}`, 60, 60_000)
    if (!limiter.ok) {
      return NextResponse.json(
        { error: 'Too many status checks. Please wait a moment.' },
        { status: 429, headers: { 'Retry-After': String(limiter.retryAfter) } }
      )
    }

    const { searchParams } = new URL(request.url)
    const billNumber = searchParams.get('billNumber')?.trim()

    if (!billNumber) {
      return NextResponse.json({ error: 'Missing billNumber parameter' }, { status: 400 })
    }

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

    const { data: callerProfile } = await supabaseAdmin
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .maybeSingle()

    const isAdmin = callerProfile?.role === 'admin'
    const canonicalOrigin =
      process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, '') || new URL(request.url).origin

    // 1. Fast path: check payment_transactions first
    const { data: transaction } = await supabaseAdmin
      .from('payment_transactions')
      .select('*')
      .eq('bill_number', billNumber)
      .maybeSingle()

    if (transaction) {
      if (transaction.user_id !== user.id && !isAdmin) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
      }

      if (transaction.payment_status === 'completed') {
        let courseSlug = ''
        if (transaction.course_id) {
          const { data: course } = await supabaseAdmin
            .from('courses')
            .select('slug')
            .eq('course_id', transaction.course_id)
            .maybeSingle()
          courseSlug = course?.slug || ''
        }

        return NextResponse.json({
          success: true,
          status: 'completed',
          billNumber,
          courseSlug,
          redirectUrl: courseSlug ? `${canonicalOrigin}/courses/${courseSlug}` : `${canonicalOrigin}/dashboard`,
        })
      }
    }

    // 2. Primary Option A path: check khqr_checkout_sessions
    const { data: session, error: sessionErr } = await supabaseAdmin
      .from('khqr_checkout_sessions')
      .select('*')
      .eq('bill_number', billNumber)
      .maybeSingle()

    if (sessionErr && sessionErr.code !== '42P01' && sessionErr.code !== 'PGRST205') {
      console.error('Error querying khqr_checkout_sessions:', sessionErr)
      return NextResponse.json({ error: 'Failed to inspect checkout session' }, { status: 500 })
    }

    if (session) {
      if (session.user_id !== user.id && !isAdmin) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
      }

      if (session.status === 'completed') {
        return NextResponse.json({ success: true, status: 'completed', billNumber })
      }

      if (session.status === 'failed') {
        return NextResponse.json({ success: true, status: 'failed', billNumber })
      }

      const verifyResult = await verifyBakongTransactionByMd5({
        md5: session.khqr_md5,
        expectedAmount: Number(session.amount),
        expectedCurrency: session.currency || 'USD',
        expectedAccountId: process.env.BAKONG_ACCOUNT_ID?.trim(),
      })

      if (verifyResult.outcome === 'completed') {
        const fulfilled = await promoteKhqrSessionToCompletedTransaction(supabaseAdmin, {
          session,
          externalTxHash: verifyResult.externalTxHash,
          origin: canonicalOrigin,
        })

        return NextResponse.json({
          success: true,
          status: 'completed',
          billNumber,
          courseSlug: fulfilled.courseSlug,
          redirectUrl: fulfilled.redirectUrl,
        })
      }

      if (verifyResult.outcome === 'failed') {
        await supabaseAdmin
          .from('khqr_checkout_sessions')
          .update({ status: 'failed' })
          .eq('bill_number', billNumber)
          .eq('status', 'awaiting_payment')

        return NextResponse.json({
          success: true,
          status: 'failed',
          billNumber,
          message: verifyResult.message,
        })
      }

      if (verifyResult.outcome === 'mismatch') {
        console.error(`Bakong verification mismatch for bill ${billNumber}:`, verifyResult.reason)
        return NextResponse.json(
          {
            success: false,
            status: 'mismatch',
            billNumber,
            message: verifyResult.reason,
          },
          { status: 409 }
        )
      }

      if (verifyResult.outcome === 'gateway_error') {
        console.error(
          `Bakong OpenAPI error for bill ${billNumber}: [${verifyResult.code}] ${verifyResult.message}`
        )
        return NextResponse.json(
          {
            success: false,
            status: 'gateway_error',
            billNumber,
            gatewayError: verifyResult.code,
            retryable: verifyResult.retryable,
            message: verifyResult.message,
          },
          { status: 503 }
        )
      }

      // outcome === 'unpaid'
      if (Date.now() > new Date(session.expires_at).getTime()) {
        await supabaseAdmin
          .from('khqr_checkout_sessions')
          .update({ status: 'expired' })
          .eq('bill_number', billNumber)
          .eq('status', 'awaiting_payment')

        return NextResponse.json({
          success: true,
          status: 'expired',
          billNumber,
        })
      }

      return NextResponse.json({
        success: true,
        status: 'awaiting_payment',
        billNumber,
        expiresAt: session.expires_at,
      })
    }

    // 3. Legacy fallback path for pre-Option-A pending payment_transactions rows
    if (transaction) {
      if (transaction.payment_status === 'pending' && transaction.khqr_payload) {
        const md5Hash = computeKhqrMd5(transaction.khqr_payload)
        const verifyResult = await verifyBakongTransactionByMd5({
          md5: md5Hash,
          expectedAmount: Number(transaction.amount),
          expectedCurrency: transaction.currency || 'USD',
          expectedAccountId: process.env.BAKONG_ACCOUNT_ID?.trim(),
        })

        if (verifyResult.outcome === 'completed') {
          const fulfilled = await fulfillPaymentTransaction(supabaseAdmin, {
            transaction,
            billNumber,
            externalTxHash: verifyResult.externalTxHash,
            origin: canonicalOrigin,
          })

          return NextResponse.json({
            success: true,
            status: 'completed',
            billNumber,
            courseSlug: fulfilled.courseSlug,
            redirectUrl: fulfilled.redirectUrl,
          })
        }

        if (verifyResult.outcome === 'failed') {
          await supabaseAdmin
            .from('payment_transactions')
            .update({ payment_status: 'failed' })
            .eq('bill_number', billNumber)
            .eq('payment_status', 'pending')

          return NextResponse.json({
            success: true,
            status: 'failed',
            billNumber,
            message: verifyResult.message,
          })
        }

        if (verifyResult.outcome === 'mismatch') {
          console.error(`Legacy Bakong verification mismatch for bill ${billNumber}:`, verifyResult.reason)
          return NextResponse.json(
            {
              success: false,
              status: 'mismatch',
              billNumber,
              message: verifyResult.reason,
            },
            { status: 409 }
          )
        }

        if (verifyResult.outcome === 'gateway_error') {
          console.error(
            `Legacy Bakong OpenAPI error for bill ${billNumber}: [${verifyResult.code}] ${verifyResult.message}`
          )
          return NextResponse.json(
            {
              success: false,
              status: 'gateway_error',
              billNumber,
              gatewayError: verifyResult.code,
              retryable: verifyResult.retryable,
              message: verifyResult.message,
            },
            { status: 503 }
          )
        }
      }

      return NextResponse.json({
        success: true,
        status: transaction.payment_status,
        billNumber,
      })
    }

    return NextResponse.json({ error: 'Checkout session not found' }, { status: 404 })
  } catch (err: unknown) {
    console.error('Status polling handler error:', err)
    const message = err instanceof Error ? err.message : 'Internal Server Error'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
