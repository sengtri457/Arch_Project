-- Course Outcome Showcase ("What You'll Build") JSONB column on courses.
-- Safe to re-run in Supabase Dashboard > SQL Editor.

ALTER TABLE public.courses
  ADD COLUMN IF NOT EXISTS showcase_projects JSONB NOT NULL DEFAULT '[]'::jsonb;

NOTIFY pgrst, 'reload schema';
