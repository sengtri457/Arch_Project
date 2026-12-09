import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { createServerClient } from '@supabase/ssr'
import { createClient } from '@supabase/supabase-js'
import {
  computeKhqrMd5,
  getBakongEndpointHost,
  inspectBakongToken,
  verifyBakongTransactionByMd5,
} from '@/lib/payments/bakong'
import {
  fulfillPaymentTransaction,
  promoteKhqrSessionToCompletedTransaction,
} from '@/lib/payments/fulfillment'

export const dynamic = 'force-dynamic'

async function requireAdmin() {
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
  if (authErr || !user) return null

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single()

  if (!profile || profile.role !== 'admin') return null
  return user
}

function serviceClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
  )
}

export async function GET() {
  try {
    const admin = await requireAdmin()
    if (!admin) {
      return NextResponse.json({ error: 'Admin access required' }, { status: 403 })
    }

    const tokenHealth = inspectBakongToken(process.env.BAKONG_ACCESS_TOKEN)
    const endpointHost = getBakongEndpointHost()
    const supabaseAdmin = serviceClient()

    const { data: awaitingSessions, error: sessErr } = await supabaseAdmin
      .from('khqr_checkout_sessions')
      .select(
        `
        *,
        profiles:user_id(full_name, email, avatar_url),
        courses:course_id(title),
        subscription_plans:plan_id(name)
      `
      )
      .eq('status', 'awaiting_payment')
      .order('created_at', { ascending: false })
      .limit(50)

    if (sessErr && (sessErr.code === '42P01' || sessErr.code === 'PGRST205')) {
      return NextResponse.json({
        success: true,
        tokenHealth,
        endpointHost,
        awaitingSessions: [],
        sessionsTableReady: false,
      })
    }

    if (sessErr) {
      throw sessErr
    }

    return NextResponse.json({
      success: true,
      tokenHealth,
      endpointHost,
      awaitingSessions: awaitingSessions || [],
      sessionsTableReady: true,
    })
  } catch (err: unknown) {
    console.error('Admin payments GET error:', err)
    const message = err instanceof Error ? err.message : 'Internal Server Error'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

export async function POST(request: Request) {
  try {
    const admin = await requireAdmin()
    if (!admin) {
      return NextResponse.json({ error: 'Admin access required' }, { status: 403 })
    }

    let body: Record<string, unknown>
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ error: 'Invalid request payload' }, { status: 400 })
    }

    const action = String(body.action || 'manual_approve').trim()
    const supabaseAdmin = serviceClient()
    const canonicalOrigin =
      process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, '') || new URL(request.url).origin

    // Action 1: Manual Admin Approval on a legacy pending payment_transactions row
    if (action === 'manual_approve') {
      const transactionId = String(body.transactionId ?? '').trim()
      if (
        !transactionId ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(transactionId)
      ) {
        return NextResponse.json(
          { error: 'Invalid or missing transactionId parameter' },
          { status: 400 }
        )
      }

      const { data: transaction, error: fetchErr } = await supabaseAdmin
        .from('payment_transactions')
        .select('*')
        .eq('transaction_id', transactionId)
        .single()

      if (fetchErr || !transaction) {
        return NextResponse.json({ error: 'Transaction record not found' }, { status: 404 })
      }

      if (transaction.payment_status === 'completed') {
        return NextResponse.json({ error: 'Transaction is already completed' }, { status: 400 })
      }

      const result = await fulfillPaymentTransaction(supabaseAdmin, {
        transaction,
        billNumber: transaction.bill_number,
        externalTxHash: 'MANUAL-ADMIN-' + admin.id.substring(0, 8),
        origin: canonicalOrigin,
        paymentMethodLabel:
          (transaction.payment_method || 'bakong_khqr') + ' (Manual Admin Approval)',
      })

      if (result.alreadyCompleted) {
        return NextResponse.json({ error: 'Transaction is already completed' }, { status: 400 })
      }

      return NextResponse.json({
        success: true,
        message: 'Transaction manually completed and enrollment activated',
      })
    }

    // Action 2: Verify a specific KHQR session or legacy transaction against Bakong OpenAPI
    if (action === 'verify_bakong') {
      const billNumber = String(body.billNumber ?? '').trim()
      const sessionId = String(body.sessionId ?? '').trim()
      const transactionId = String(body.transactionId ?? '').trim()
      const endpointHost = getBakongEndpointHost()

      if (!billNumber && !sessionId && !transactionId) {
        return NextResponse.json(
          { error: 'Provide billNumber, sessionId, or transactionId' },
          { status: 400 }
        )
      }

      // Check khqr_checkout_sessions first
      if (billNumber || sessionId) {
        let sessionQuery = supabaseAdmin.from('khqr_checkout_sessions').select('*')
        sessionQuery = sessionId
          ? sessionQuery.eq('session_id', sessionId)
          : sessionQuery.eq('bill_number', billNumber)

        const { data: session, error: sessErr } = await sessionQuery.maybeSingle()
        if (sessErr && sessErr.code !== '42P01' && sessErr.code !== 'PGRST205') {
          throw sessErr
        }

        if (session) {
          if (session.status === 'completed') {
            return NextResponse.json({
              success: true,
              outcome: 'completed',
              status: 'completed',
              message: 'Session is already completed.',
            })
          }

          const verifyResult = await verifyBakongTransactionByMd5({
            md5: session.khqr_md5,
            expectedAmount: Number(session.amount),
            expectedCurrency: session.currency || 'USD',
            expectedAccountId: process.env.BAKONG_ACCOUNT_ID?.trim(),
          })

          if (verifyResult.outcome === 'completed') {
            await promoteKhqrSessionToCompletedTransaction(supabaseAdmin, {
              session,
              externalTxHash: verifyResult.externalTxHash,
              origin: canonicalOrigin,
            })
            return NextResponse.json({
              success: true,
              outcome: 'completed',
              status: 'completed',
              message: 'Verified with Bakong and promoted to completed transaction.',
            })
          }

          if (verifyResult.outcome === 'failed') {
            await supabaseAdmin
              .from('khqr_checkout_sessions')
              .update({ status: 'failed' })
              .eq('bill_number', session.bill_number)
              .eq('status', 'awaiting_payment')

            return NextResponse.json({
              success: true,
              outcome: 'failed',
              status: 'failed',
              bakongErrorCode: verifyResult.errorCode ?? null,
              bakongMessage: verifyResult.message ?? null,
              endpointHost,
              message: verifyResult.message || 'Transaction failed on Bakong.',
            })
          }

          if (verifyResult.outcome === 'mismatch') {
            return NextResponse.json(
              {
                success: false,
                outcome: 'mismatch',
                status: session.status,
                endpointHost,
                message: verifyResult.reason,
              },
              { status: 409 }
            )
          }

          if (verifyResult.outcome === 'gateway_error') {
            return NextResponse.json(
              {
                success: false,
                outcome: 'gateway_error',
                gatewayError: verifyResult.code,
                bakongMessage: verifyResult.message,
                endpointHost,
                message: verifyResult.message,
              },
              { status: 503 }
            )
          }

          // unpaid
          if (Date.now() > new Date(session.expires_at).getTime()) {
            await supabaseAdmin
              .from('khqr_checkout_sessions')
              .update({ status: 'expired' })
              .eq('bill_number', session.bill_number)
              .eq('status', 'awaiting_payment')

            return NextResponse.json({
              success: true,
              outcome: 'unpaid',
              status: 'expired',
              bakongErrorCode: verifyResult.errorCode ?? null,
              bakongMessage: verifyResult.message ?? null,
              endpointHost,
              message: 'QR session expired without payment.',
            })
          }

          return NextResponse.json({
            success: true,
            outcome: 'unpaid',
            status: 'awaiting_payment',
            bakongErrorCode: verifyResult.errorCode ?? null,
            bakongMessage: verifyResult.message ?? null,
            endpointHost,
            message: verifyResult.message || 'Not paid yet according to Bakong OpenAPI.',
          })
        }
      }

      // Fallback: check legacy payment_transactions row
      let txQuery = supabaseAdmin.from('payment_transactions').select('*')
      txQuery = transactionId
        ? txQuery.eq('transaction_id', transactionId)
        : txQuery.eq('bill_number', billNumber)

      const { data: tx } = await txQuery.maybeSingle()
      if (!tx) {
        return NextResponse.json({ error: 'Checkout session or transaction not found' }, { status: 404 })
      }

      if (tx.payment_status === 'completed') {
        return NextResponse.json({
          success: true,
          outcome: 'completed',
          status: 'completed',
          message: 'Transaction is already completed.',
        })
      }

      if (!tx.khqr_payload) {
        return NextResponse.json(
          { error: 'Transaction has no KHQR payload to verify with Bakong.' },
          { status: 400 }
        )
      }

      const verifyResult = await verifyBakongTransactionByMd5({
        md5: computeKhqrMd5(tx.khqr_payload),
        expectedAmount: Number(tx.amount),
        expectedCurrency: tx.currency || 'USD',
        expectedAccountId: process.env.BAKONG_ACCOUNT_ID?.trim(),
      })

      if (verifyResult.outcome === 'completed') {
        await fulfillPaymentTransaction(supabaseAdmin, {
          transaction: tx,
          billNumber: tx.bill_number,
          externalTxHash: verifyResult.externalTxHash,
          origin: canonicalOrigin,
        })
        return NextResponse.json({
          success: true,
          outcome: 'completed',
          status: 'completed',
          message: 'Verified with Bakong and marked completed.',
        })
      }

      if (verifyResult.outcome === 'failed') {
        await supabaseAdmin
          .from('payment_transactions')
          .update({ payment_status: 'failed' })
          .eq('bill_number', tx.bill_number)
          .eq('payment_status', 'pending')

        return NextResponse.json({
          success: true,
          outcome: 'failed',
          status: 'failed',
          bakongErrorCode: verifyResult.errorCode ?? null,
          bakongMessage: verifyResult.message ?? null,
          endpointHost,
          message: verifyResult.message || 'Transaction failed on Bakong.',
        })
      }

      if (verifyResult.outcome === 'mismatch') {
        return NextResponse.json(
          {
            success: false,
            outcome: 'mismatch',
            status: tx.payment_status,
            endpointHost,
            message: verifyResult.reason,
          },
          { status: 409 }
        )
      }

      if (verifyResult.outcome === 'gateway_error') {
        return NextResponse.json(
          {
            success: false,
            outcome: 'gateway_error',
            gatewayError: verifyResult.code,
            bakongMessage: verifyResult.message,
            endpointHost,
            message: verifyResult.message,
          },
          { status: 503 }
        )
      }

      return NextResponse.json({
        success: true,
        outcome: 'unpaid',
        status: tx.payment_status,
        bakongErrorCode: verifyResult.errorCode ?? null,
        bakongMessage: verifyResult.message ?? null,
        endpointHost,
        message: verifyResult.message || 'Not paid yet according to Bakong OpenAPI.',
      })
    }

    // Action 3: Batch reconcile awaiting KHQR sessions and legacy pending KHQR rows
    if (action === 'reconcile_pending') {
      const summary = {
        checked: 0,
        completed: 0,
        expired: 0,
        stillWaiting: 0,
        failed: 0,
        gatewayError: null as string | null,
      }

      const { data: awaitingSessions, error: sessErr } = await supabaseAdmin
        .from('khqr_checkout_sessions')
        .select('*')
        .eq('status', 'awaiting_payment')
        .order('created_at', { ascending: false })
        .limit(20)

      if (sessErr && sessErr.code !== '42P01' && sessErr.code !== 'PGRST205') {
        throw sessErr
      }

      for (const session of awaitingSessions || []) {
        summary.checked += 1
        const verifyResult = await verifyBakongTransactionByMd5({
          md5: session.khqr_md5,
          expectedAmount: Number(session.amount),
          expectedCurrency: session.currency || 'USD',
          expectedAccountId: process.env.BAKONG_ACCOUNT_ID?.trim(),
        })

        if (verifyResult.outcome === 'gateway_error' && !verifyResult.retryable) {
          summary.gatewayError = verifyResult.message
          return NextResponse.json(
            {
              success: false,
              gatewayError: verifyResult.code,
              message: verifyResult.message,
              summary,
            },
            { status: 503 }
          )
        }

        if (verifyResult.outcome === 'completed') {
          await promoteKhqrSessionToCompletedTransaction(supabaseAdmin, {
            session,
            externalTxHash: verifyResult.externalTxHash,
            origin: canonicalOrigin,
          })
          summary.completed += 1
        } else if (verifyResult.outcome === 'failed') {
          await supabaseAdmin
            .from('khqr_checkout_sessions')
            .update({ status: 'failed' })
            .eq('bill_number', session.bill_number)
            .eq('status', 'awaiting_payment')
          summary.failed += 1
        } else if (verifyResult.outcome === 'unpaid') {
          if (Date.now() > new Date(session.expires_at).getTime()) {
            await supabaseAdmin
              .from('khqr_checkout_sessions')
              .update({ status: 'expired' })
              .eq('bill_number', session.bill_number)
              .eq('status', 'awaiting_payment')
            summary.expired += 1
          } else {
            summary.stillWaiting += 1
          }
        }
      }

      const { data: legacyPending } = await supabaseAdmin
        .from('payment_transactions')
        .select('*')
        .eq('payment_status', 'pending')
        .eq('payment_method', 'bakong_khqr')
        .order('created_at', { ascending: false })
        .limit(20)

      for (const tx of legacyPending || []) {
        if (!tx.khqr_payload) continue
        summary.checked += 1
        const verifyResult = await verifyBakongTransactionByMd5({
          md5: computeKhqrMd5(tx.khqr_payload),
          expectedAmount: Number(tx.amount),
          expectedCurrency: tx.currency || 'USD',
          expectedAccountId: process.env.BAKONG_ACCOUNT_ID?.trim(),
        })

        if (verifyResult.outcome === 'gateway_error' && !verifyResult.retryable) {
          summary.gatewayError = verifyResult.message
          return NextResponse.json(
            {
              success: false,
              gatewayError: verifyResult.code,
              message: verifyResult.message,
              summary,
            },
            { status: 503 }
          )
        }

        if (verifyResult.outcome === 'completed') {
          await fulfillPaymentTransaction(supabaseAdmin, {
            transaction: tx,
            billNumber: tx.bill_number,
            externalTxHash: verifyResult.externalTxHash,
            origin: canonicalOrigin,
          })
          summary.completed += 1
        } else if (verifyResult.outcome === 'failed') {
          await supabaseAdmin
            .from('payment_transactions')
            .update({ payment_status: 'failed' })
            .eq('bill_number', tx.bill_number)
            .eq('payment_status', 'pending')
          summary.failed += 1
        } else if (verifyResult.outcome === 'unpaid') {
          const ageMs = tx.created_at ? Date.now() - new Date(tx.created_at).getTime() : 0
          if (ageMs > 2 * 60 * 60 * 1000) {
            await supabaseAdmin
              .from('payment_transactions')
              .update({ payment_status: 'expired' })
              .eq('bill_number', tx.bill_number)
              .eq('payment_status', 'pending')
            summary.expired += 1
          } else {
            summary.stillWaiting += 1
          }
        }
      }

      return NextResponse.json({
        success: true,
        summary,
      })
    }

    return NextResponse.json({ error: `Unsupported action: ${action}` }, { status: 400 })
  } catch (err: unknown) {
    console.error('Admin payments POST error:', err)
    const message = err instanceof Error ? err.message : 'Internal Server Error'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
