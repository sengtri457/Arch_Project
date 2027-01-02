-- ============================================================================
-- HOTKEY ARCADE SETTINGS
-- Run in Supabase Dashboard > SQL Editor. Safe to re-run (idempotent).
--
-- One row holds the software, shortcuts, game length and pass score that admins
-- edit in Admin > Hotkey Arcade. While the table is empty, the app uses the
-- starting list in lib/gamification/hotkeys.ts.
-- The browser never queries this table: API routes check the role first and
-- then use the service role.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.arcade_config (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  config JSONB NOT NULL,
  version INT NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.arcade_config ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.arcade_config FROM anon, authenticated;
GRANT ALL ON public.arcade_config TO service_role;

NOTIFY pgrst, 'reload schema';
