-- ============================================================================
-- TELEGRAM SUPPORT GROUP PER COURSE
-- Run in Supabase Dashboard > SQL Editor. Safe to re-run (idempotent).
--
-- The links live outside public.courses because anyone can read that table.
-- The browser never queries this table: /api/course-groups checks course access
-- first and then uses the service role. Do not put real invite links in this file.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.course_telegram_groups (
  course_id UUID PRIMARY KEY REFERENCES public.courses(course_id) ON DELETE CASCADE,
  invite_url TEXT NOT NULL CHECK (invite_url LIKE 'https://t.me/%'),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.course_telegram_groups ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.course_telegram_groups FROM anon, authenticated;
GRANT ALL ON public.course_telegram_groups TO service_role;

NOTIFY pgrst, 'reload schema';
