-- Gamified learning v1 migration. Run in Supabase Dashboard > SQL Editor.
-- Idempotent and safe to re-run; finishes with a PostgREST schema reload.

-- Optional course-to-course prerequisite (NULL keeps standalone courses open).
ALTER TABLE public.courses
  ADD COLUMN IF NOT EXISTS prerequisite_course_id UUID REFERENCES public.courses(course_id) ON DELETE SET NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'courses_no_self_prerequisite'
  ) THEN
    ALTER TABLE public.courses
      ADD CONSTRAINT courses_no_self_prerequisite
      CHECK (prerequisite_course_id IS NULL OR prerequisite_course_id <> course_id);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_courses_prerequisite
  ON public.courses(prerequisite_course_id);

-- Chapter quizzes (one optional quiz per module; answer keys stay server-only).
CREATE TABLE IF NOT EXISTS public.module_quizzes (
  quiz_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  module_id UUID UNIQUE NOT NULL REFERENCES public.course_modules(module_id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  pass_score_pct INT NOT NULL DEFAULT 80 CHECK (pass_score_pct BETWEEN 1 AND 100),
  xp_reward INT NOT NULL DEFAULT 50 CHECK (xp_reward BETWEEN 0 AND 500),
  is_published BOOLEAN NOT NULL DEFAULT true,
  questions_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.quiz_attempts (
  attempt_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id UUID NOT NULL REFERENCES public.module_quizzes(quiz_id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  answers_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  score_pct INT NOT NULL CHECK (score_pct BETWEEN 0 AND 100),
  passed BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_quiz_attempts_student_quiz
  ON public.quiz_attempts(student_id, quiz_id, passed);

-- Append-only XP ledger; unique key enforces idempotent server-side awards.
CREATE TABLE IF NOT EXISTS public.xp_events (
  event_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  source_id TEXT NOT NULL,
  xp_amount INT NOT NULL CHECK (xp_amount > 0),
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (student_id, event_type, source_id)
);

CREATE INDEX IF NOT EXISTS idx_xp_events_student_created
  ON public.xp_events(student_id, created_at DESC);

ALTER TABLE public.module_quizzes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.xp_events ENABLE ROW LEVEL SECURITY;

-- Block direct student and anon reads so correctIndex answer keys never leak via PostgREST.
REVOKE ALL ON public.module_quizzes FROM anon;

DROP POLICY IF EXISTS "Admins and instructors manage module quizzes" ON public.module_quizzes;
CREATE POLICY "Admins and instructors manage module quizzes"
  ON public.module_quizzes
  FOR ALL
  USING (public.is_instructor_or_admin(auth.uid()))
  WITH CHECK (public.is_instructor_or_admin(auth.uid()));

-- Attempts and XP rows are read by the owning student or staff; inserts run server-side.
DROP POLICY IF EXISTS "Students view own quiz attempts" ON public.quiz_attempts;
CREATE POLICY "Students view own quiz attempts"
  ON public.quiz_attempts
  FOR SELECT
  USING (student_id = auth.uid() OR public.is_instructor_or_admin(auth.uid()));

DROP POLICY IF EXISTS "Students view own xp events" ON public.xp_events;
CREATE POLICY "Students view own xp events"
  ON public.xp_events
  FOR SELECT
  USING (student_id = auth.uid() OR public.is_instructor_or_admin(auth.uid()));

NOTIFY pgrst, 'reload schema';
