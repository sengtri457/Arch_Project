import { SupabaseClient } from '@supabase/supabase-js'
import { sendEmail, paymentReceiptEmail } from '@/lib/email'
import { sendTelegramInvoiceNotification } from '@/lib/telegram'

export interface KhqrSessionRecord {
  session_id: string
  user_id: string
  course_id?: string | null
  plan_id?: number | null
  bill_number: string
  amount: number | string
  currency?: string | null
  promo_code?: string | null
  khqr_payload: string
  khqr_md5: string
  status: 'awaiting_payment' | 'completed' | 'failed' | 'expired'
  expires_at: string
  created_at?: string
  completed_at?: string | null
}

export interface FulfillTransactionParams {
  transaction: {
    transaction_id: string
    user_id: string
    plan_id?: number | null
    course_id?: string | null
    bill_number: string
    amount: number | string
    payment_method?: string | null
    promo_code?: string | null
    payment_status?: string | null
  }
  billNumber: string
  externalTxHash?: string
  origin?: string
  paymentMethodLabel?: string
}

export interface PromoteKhqrSessionParams {
  session: KhqrSessionRecord
  externalTxHash?: string
  origin?: string
}

export interface FulfillmentResult {
  success: boolean
  alreadyCompleted?: boolean
  courseSlug?: string
  redirectUrl: string
  itemName: string
}

async function resolveFulfillmentDestination(
  supabaseAdmin: SupabaseClient,
  params: { courseId?: string | null; planId?: number | null; origin?: string }
): Promise<{ courseSlug: string; redirectUrl: string; itemName: string }> {
  const siteOrigin =
    params.origin ||
    process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, '') ||
    'https://www.archtipsbox.com'

  let courseSlug = ''
  let itemName = 'Your purchase'
  let redirectUrl = `${siteOrigin}/dashboard`

  if (params.courseId) {
    const { data: course } = await supabaseAdmin
      .from('courses')
      .select('title, slug')
      .eq('course_id', params.courseId)
      .single()

    if (course) {
      courseSlug = course.slug || ''
      itemName = course.title || 'Course enrollment'
      redirectUrl = courseSlug ? `${siteOrigin}/courses/${courseSlug}/modules` : redirectUrl
    }
  } else if (params.planId) {
    const { data: plan } = await supabaseAdmin
      .from('subscription_plans')
      .select('name')
      .eq('plan_id', params.planId)
      .single()

    itemName = `${plan?.name || 'Subscription'} plan`
  }

  return { courseSlug, redirectUrl, itemName }
}

async function activateAccessAndNotify(
  supabaseAdmin: SupabaseClient,
  params: {
    transaction: FulfillTransactionParams['transaction']
    billNumber: string
    origin?: string
    paymentMethodLabel?: string
  }
): Promise<FulfillmentResult> {
  const { transaction, billNumber, origin, paymentMethodLabel } = params

  // 1. Activate Course Enrollment
  if (transaction.course_id) {
    const { error: enrollError } = await supabaseAdmin
      .from('course_enrollments')
      .upsert(
        {
          student_id: transaction.user_id,
          course_id: transaction.course_id,
          status: 'active',
          enrolled_at: new Date().toISOString(),
        },
        { onConflict: 'student_id,course_id' }
      )

    if (enrollError) {
      console.error('Failed to activate course enrollment:', enrollError)
      throw enrollError
    }
  }

  // 2. Activate Plan Subscription (respecting monthly vs yearly billing interval)
  if (transaction.plan_id) {
    const { data: planRow } = await supabaseAdmin
      .from('subscription_plans')
      .select('billing_interval')
      .eq('plan_id', transaction.plan_id)
      .maybeSingle()

    const startDate = new Date()
    const endDate = new Date(startDate)
    if (planRow?.billing_interval === 'yearly') {
      endDate.setFullYear(startDate.getFullYear() + 1)
    } else {
      endDate.setMonth(startDate.getMonth() + 1)
    }

    const { error: subError } = await supabaseAdmin
      .from('user_subscriptions')
      .upsert(
        {
          user_id: transaction.user_id,
          plan_id: transaction.plan_id,
          status: 'active',
          current_period_start: startDate.toISOString(),
          current_period_end: endDate.toISOString(),
          last_transaction_id: transaction.transaction_id,
        },
        { onConflict: 'user_id' }
      )

    if (subError) {
      console.error('Failed to activate subscription plan:', subError)
      throw subError
    }
  }

  // 3. Upgrade profile role to student (preserve admin and instructor roles)
  const { data: currentProfile } = await supabaseAdmin
    .from('profiles')
    .select('role')
    .eq('id', transaction.user_id)
    .maybeSingle()

  if (currentProfile && currentProfile.role !== 'admin' && currentProfile.role !== 'instructor') {
    await supabaseAdmin
      .from('profiles')
      .update({ role: 'student' })
      .eq('id', transaction.user_id)
  }

  // 4. Increment promo code redemptions count if used
  if (transaction.promo_code) {
    const { data: promoData } = await supabaseAdmin
      .from('promo_codes')
      .select('redemptions_count')
      .eq('code', transaction.promo_code)
      .single()

    if (promoData) {
      await supabaseAdmin
        .from('promo_codes')
        .update({ redemptions_count: (promoData.redemptions_count || 0) + 1 })
        .eq('code', transaction.promo_code)
    }
  }

  // 5. Resolve destination & send notifications + clear stale pending_enrollments
  const { courseSlug, redirectUrl, itemName } = await resolveFulfillmentDestination(supabaseAdmin, {
    courseId: transaction.course_id,
    planId: transaction.plan_id,
    origin,
  })
  const ctaLabel = transaction.course_id ? 'Start learning now' : 'Go to my dashboard'

  try {
    const { data: userData } = await supabaseAdmin.auth.admin.getUserById(transaction.user_id)
    const userEmail = userData?.user?.email ?? null

    if (userEmail && transaction.course_id) {
      await supabaseAdmin
        .from('pending_enrollments')
        .update({
          status: 'completed',
          transaction_reference: billNumber,
          updated_at: new Date().toISOString(),
        })
        .eq('email', userEmail.toLowerCase())
        .eq('course_id', transaction.course_id)
        .eq('status', 'pending')
    }

    if (userEmail) {
      await sendEmail({
        to: userEmail,
        subject: `Payment confirmed - ${itemName}`,
        html: paymentReceiptEmail({
          itemName,
          amount: Number(transaction.amount),
          billNumber,
          ctaUrl: redirectUrl,
          ctaLabel,
        }),
      })
    }

    const { data: profile } = await supabaseAdmin
      .from('profiles')
      .select('full_name')
      .eq('id', transaction.user_id)
      .single()

    const customerName = profile?.full_name || 'Student'

    await sendTelegramInvoiceNotification({
      itemName,
      amount: Number(transaction.amount),
      billNumber: transaction.bill_number,
      paymentMethod: paymentMethodLabel || transaction.payment_method || 'bakong_khqr',
      completedAt: new Date().toISOString(),
      userEmail: userEmail || '',
      userId: transaction.user_id,
      transactionId: transaction.transaction_id,
      promoCode: transaction.promo_code ?? null,
      customerName,
    }).catch((tgErr) => {
      console.error('Telegram invoice notification failed:', tgErr)
    })
  } catch (notifyErr) {
    console.error('Fulfillment notifications failed (non-blocking):', notifyErr)
  }

  return {
    success: true,
    alreadyCompleted: false,
    courseSlug,
    redirectUrl,
    itemName,
  }
}

/**
 * Option A fulfillment: atomically claims an awaiting KHQR checkout session, inserts a
 * completed row into payment_transactions, activates access, and notifies once.
 */
export async function promoteKhqrSessionToCompletedTransaction(
  supabaseAdmin: SupabaseClient,
  params: PromoteKhqrSessionParams
): Promise<FulfillmentResult> {
  const { session, externalTxHash, origin } = params
  const completedAt = new Date().toISOString()

  const { data: claimedSession, error: claimError } = await supabaseAdmin
    .from('khqr_checkout_sessions')
    .update({
      status: 'completed',
      completed_at: completedAt,
    })
    .eq('bill_number', session.bill_number)
    .eq('status', 'awaiting_payment')
    .select('*')
    .maybeSingle()

  if (claimError) {
    console.error('Failed to atomically claim KHQR checkout session:', claimError)
    throw claimError
  }

  if (!claimedSession) {
    const dest = await resolveFulfillmentDestination(supabaseAdmin, {
      courseId: session.course_id,
      planId: session.plan_id,
      origin,
    })
    return {
      success: true,
      alreadyCompleted: true,
      ...dest,
    }
  }

  const { data: insertedTx, error: insertError } = await supabaseAdmin
    .from('payment_transactions')
    .insert({
      user_id: claimedSession.user_id,
      plan_id: claimedSession.plan_id ?? null,
      course_id: claimedSession.course_id ?? null,
      payment_method: 'bakong_khqr',
      bill_number: claimedSession.bill_number,
      amount: claimedSession.amount,
      currency: claimedSession.currency || 'USD',
      khqr_payload: claimedSession.khqr_payload,
      external_tx_hash: externalTxHash || null,
      payment_status: 'completed',
      completed_at: completedAt,
      promo_code: claimedSession.promo_code ?? null,
    })
    .select('*')
    .single()

  if (insertError) {
    if (insertError.code === '23505') {
      const dest = await resolveFulfillmentDestination(supabaseAdmin, {
        courseId: claimedSession.course_id,
        planId: claimedSession.plan_id,
        origin,
      })
      return {
        success: true,
        alreadyCompleted: true,
        ...dest,
      }
    }

    // Best-effort revert so a transient DB error does not strand the session as completed without a ledger row
    await supabaseAdmin
      .from('khqr_checkout_sessions')
      .update({ status: 'awaiting_payment', completed_at: null })
      .eq('bill_number', claimedSession.bill_number)
      .eq('status', 'completed')

    console.error('Failed to insert completed payment_transactions row:', insertError)
    throw insertError
  }

  return activateAccessAndNotify(supabaseAdmin, {
    transaction: insertedTx,
    billNumber: claimedSession.bill_number,
    origin,
  })
}

/**
 * Shared atomic fulfillment pipeline for legacy pending payment_transactions and manual admin approvals.
 */
export async function fulfillPaymentTransaction(
  supabaseAdmin: SupabaseClient,
  params: FulfillTransactionParams
): Promise<FulfillmentResult> {
  const { transaction, billNumber, externalTxHash, origin, paymentMethodLabel } = params

  const { data: claimedTx, error: updateError } = await supabaseAdmin
    .from('payment_transactions')
    .update({
      payment_status: 'completed',
      external_tx_hash: externalTxHash || null,
      completed_at: new Date().toISOString(),
    })
    .eq('bill_number', billNumber)
    .eq('payment_status', 'pending')
    .select('transaction_id')
    .maybeSingle()

  if (updateError) {
    console.error('Failed to update transaction status to completed:', updateError)
    throw updateError
  }

  if (!claimedTx) {
    const dest = await resolveFulfillmentDestination(supabaseAdmin, {
      courseId: transaction.course_id,
      planId: transaction.plan_id,
      origin,
    })
    return {
      success: true,
      alreadyCompleted: true,
      ...dest,
    }
  }

  return activateAccessAndNotify(supabaseAdmin, {
    transaction,
    billNumber,
    origin,
    paymentMethodLabel,
  })
}
