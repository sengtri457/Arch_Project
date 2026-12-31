-- ============================================================================
-- GAMIFIED LEARNING v2 + SITE TRAFFIC
-- Asset loot, Hotkey Arcade, Render Jams, badges, Portfolio Quest, page views and clicks.
-- Run in Supabase Dashboard > SQL Editor AFTER the 20261230 migrations.
-- Safe to re-run (idempotent).
--
-- The browser never reads or writes these tables. Every request goes through a
-- Next.js API route that checks the session first and then uses the service role.
-- ============================================================================

-- 1. Asset loot: files a student can download after finishing a chapter
CREATE TABLE IF NOT EXISTS public.module_loot (
  loot_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  module_id UUID NOT NULL REFERENCES public.course_modules(module_id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  file_type TEXT NOT NULL DEFAULT 'generic',
  asset_url TEXT NOT NULL,
  is_published BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_module_loot_module ON public.module_loot(module_id);

-- 2. Hotkey Arcade runs. The server creates the run, so it also measures the time.
CREATE TABLE IF NOT EXISTS public.hotkey_runs (
  run_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  software TEXT NOT NULL,
  shortcut_ids JSONB NOT NULL,
  correct INT,
  score INT,
  duration_ms INT,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_hotkey_runs_leaderboard
  ON public.hotkey_runs(software, score DESC) WHERE finished_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_hotkey_runs_student ON public.hotkey_runs(student_id, software);

-- 3. Render Jams
CREATE TABLE IF NOT EXISTS public.render_jams (
  jam_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  brief TEXT NOT NULL,
  reference_image_url TEXT,
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  is_published BOOLEAN NOT NULL DEFAULT false,
  winner_entry_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at)
);

CREATE TABLE IF NOT EXISTS public.jam_entries (
  entry_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  jam_id UUID NOT NULL REFERENCES public.render_jams(jam_id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  image_url TEXT NOT NULL,
  software_used TEXT,
  is_hidden BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (jam_id, student_id)
);

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'render_jams_winner_fk') THEN
    ALTER TABLE public.render_jams ADD CONSTRAINT render_jams_winner_fk
      FOREIGN KEY (winner_entry_id) REFERENCES public.jam_entries(entry_id) ON DELETE SET NULL;
  END IF;
END $$;

-- One vote per student per jam
CREATE TABLE IF NOT EXISTS public.jam_votes (
  jam_id UUID NOT NULL REFERENCES public.render_jams(jam_id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  entry_id UUID NOT NULL REFERENCES public.jam_entries(entry_id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (jam_id, student_id)
);

-- 4. Badges. share_id is the public link.
CREATE TABLE IF NOT EXISTS public.student_badges (
  share_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  badge_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  earned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (student_id, badge_id)
);

-- 5. Portfolio Quest
CREATE TABLE IF NOT EXISTS public.portfolios (
  student_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  handle TEXT UNIQUE NOT NULL CHECK (handle ~ '^[a-z0-9][a-z0-9-]{2,29}$'),
  headline TEXT NOT NULL DEFAULT '',
  bio TEXT NOT NULL DEFAULT '',
  is_public BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.portfolio_items (
  item_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  image_url TEXT NOT NULL,
  software_used TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_portfolio_items_student ON public.portfolio_items(student_id, created_at);

-- 6. Page views and clicks. visitor_id is a random browser id, never an account id.
CREATE TABLE IF NOT EXISTS public.site_events (
  event_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_type TEXT NOT NULL CHECK (event_type IN ('page_view', 'click')),
  path TEXT NOT NULL,
  label TEXT,
  visitor_id TEXT NOT NULL,
  referrer_host TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_site_events_created ON public.site_events(created_at);

-- 7. Server-only access
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['module_loot', 'hotkey_runs', 'render_jams', 'jam_entries', 'jam_votes',
                           'student_badges', 'portfolios', 'portfolio_items', 'site_events'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
  END LOOP;
END $$;

-- 8. Traffic report, counted in Phnom Penh days
CREATE OR REPLACE FUNCTION public.get_site_traffic(p_days INT)
RETURNS JSONB
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  WITH first_day AS (
    SELECT (now() AT TIME ZONE 'Asia/Phnom_Penh')::date - (LEAST(GREATEST(p_days, 1), 90) - 1) AS d
  ),
  ev AS MATERIALIZED (
    SELECT e.*, (e.created_at AT TIME ZONE 'Asia/Phnom_Penh')::date AS day
    FROM public.site_events e, first_day f
    WHERE e.created_at >= (f.d::timestamp AT TIME ZONE 'Asia/Phnom_Penh')
  )
  SELECT jsonb_build_object(
    'views', (SELECT count(*) FROM ev WHERE event_type = 'page_view'),
    'clicks', (SELECT count(*) FROM ev WHERE event_type = 'click'),
    'reach', (SELECT count(DISTINCT visitor_id) FROM ev),
    'daily', (
      SELECT jsonb_agg(row_to_json(x) ORDER BY x.day) FROM (
        SELECT s.day::date AS day,
          count(ev.event_id) FILTER (WHERE ev.event_type = 'page_view') AS views,
          count(ev.event_id) FILTER (WHERE ev.event_type = 'click') AS clicks,
          count(DISTINCT ev.visitor_id) AS reach
        FROM first_day f
        CROSS JOIN LATERAL generate_series(f.d::timestamp, (now() AT TIME ZONE 'Asia/Phnom_Penh')::date::timestamp, interval '1 day') AS s(day)
        LEFT JOIN ev ON ev.day = s.day::date
        GROUP BY s.day
      ) x
    ),
    'topPages', COALESCE((
      SELECT jsonb_agg(row_to_json(x)) FROM (
        SELECT path, count(*) AS views, count(DISTINCT visitor_id) AS reach
        FROM ev WHERE event_type = 'page_view' GROUP BY path ORDER BY count(*) DESC, path LIMIT 10
      ) x), '[]'::jsonb),
    'topClicks', COALESCE((
      SELECT jsonb_agg(row_to_json(x)) FROM (
        SELECT label, path, count(*) AS clicks
        FROM ev WHERE event_type = 'click' GROUP BY label, path ORDER BY count(*) DESC, label LIMIT 10
      ) x), '[]'::jsonb),
    'referrers', COALESCE((
      SELECT jsonb_agg(row_to_json(x)) FROM (
        SELECT referrer_host AS host, count(DISTINCT visitor_id) AS reach
        FROM ev WHERE referrer_host IS NOT NULL GROUP BY referrer_host ORDER BY count(DISTINCT visitor_id) DESC, referrer_host LIMIT 10
      ) x), '[]'::jsonb)
  );
$$;
REVOKE EXECUTE ON FUNCTION public.get_site_traffic(INT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_site_traffic(INT) TO service_role;

-- Delete raw events after 180 days, when pg_cron is available
DO $$ BEGIN
  IF to_regclass('cron.job') IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'prune-site-events-daily') THEN
      PERFORM cron.schedule('prune-site-events-daily', '30 18 * * *',
        $cron$DELETE FROM public.site_events WHERE created_at < now() - interval '180 days'$cron$);
    END IF;
  END IF;
END $$;

-- 9. Image uploads for jams and portfolios. Each student writes only to a folder named after their id.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('student-uploads', 'student-uploads', true, 8388608, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Students upload own images" ON storage.objects;
CREATE POLICY "Students upload own images" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'student-uploads' AND (storage.foldername(name))[1] = auth.uid()::text);

NOTIFY pgrst, 'reload schema';
