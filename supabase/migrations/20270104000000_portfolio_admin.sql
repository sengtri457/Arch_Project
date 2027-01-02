-- ============================================================================
-- PORTFOLIO QUEST ADMIN
-- Run in Supabase Dashboard > SQL Editor. Safe to re-run (idempotent).
--
-- portfolio_hidden: portfolios and renders an admin took off the website.
--   target_id is a student_id (the whole portfolio) or an item_id (one render).
-- play_settings: small Play rules, such as how many renders the quest needs.
-- The browser never queries these tables: API routes check the role first and
-- then use the service role.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.portfolio_hidden (
  target_id UUID PRIMARY KEY,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_portfolio_hidden_student ON public.portfolio_hidden(student_id);

CREATE TABLE IF NOT EXISTS public.play_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.portfolio_hidden ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.play_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.portfolio_hidden, public.play_settings FROM anon, authenticated;
GRANT ALL ON public.portfolio_hidden, public.play_settings TO service_role;

NOTIFY pgrst, 'reload schema';
