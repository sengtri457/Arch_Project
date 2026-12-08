-- ============================================================================
-- Migration: 20261208000000_khqr_checkout_sessions.sql
-- Description:
--   Separate temporary KHQR payment intents (khqr_checkout_sessions) from
--   the audited payment_transactions ledger so payment_transactions only ever
--   records completed transactions (Option A).
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.khqr_checkout_sessions (
    session_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    course_id UUID REFERENCES public.courses(course_id) ON DELETE SET NULL,
    plan_id INT REFERENCES public.subscription_plans(plan_id) ON DELETE SET NULL,
    bill_number TEXT UNIQUE NOT NULL,
    amount NUMERIC(12,2) NOT NULL,
    currency TEXT NOT NULL DEFAULT 'USD',
    promo_code TEXT REFERENCES public.promo_codes(code) ON DELETE SET NULL,
    khqr_payload TEXT NOT NULL,
    khqr_md5 TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'awaiting_payment'
        CHECK (status IN ('awaiting_payment', 'completed', 'failed', 'expired')),
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    completed_at TIMESTAMPTZ,
    CONSTRAINT khqr_session_target_check CHECK (
        (course_id IS NOT NULL AND plan_id IS NULL) OR
        (course_id IS NULL AND plan_id IS NOT NULL)
    )
);

CREATE INDEX IF NOT EXISTS idx_khqr_sessions_user_status
    ON public.khqr_checkout_sessions(user_id, status);

CREATE INDEX IF NOT EXISTS idx_khqr_sessions_md5
    ON public.khqr_checkout_sessions(khqr_md5);

CREATE INDEX IF NOT EXISTS idx_khqr_sessions_expires_at
    ON public.khqr_checkout_sessions(expires_at);

ALTER TABLE public.khqr_checkout_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage khqr checkout sessions" ON public.khqr_checkout_sessions;
CREATE POLICY "Admins manage khqr checkout sessions"
    ON public.khqr_checkout_sessions
    FOR ALL
    USING (public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "Users view own khqr checkout sessions" ON public.khqr_checkout_sessions;
CREATE POLICY "Users view own khqr checkout sessions"
    ON public.khqr_checkout_sessions
    FOR SELECT
    USING (auth.uid() = user_id);

NOTIFY pgrst, 'reload schema';
