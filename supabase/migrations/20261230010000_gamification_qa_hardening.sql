-- Gamified learning v1 QA hardening migration.
-- Safe to re-run after 20261230000000_gamification_v1.sql in Supabase Dashboard > SQL Editor.

-- Remove paid video identifiers from the public curriculum RPC so locked videos cannot bypass API gates.
CREATE OR REPLACE FUNCTION public.get_course_modules(p_slug text)
RETURNS TABLE (
    module_id uuid,
    course_id uuid,
    module_title text,
    module_description text,
    module_cover_image text,
    module_order_index int,
    lessons jsonb
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    m.module_id,
    m.course_id,
    m.title AS module_title,
    m.description AS module_description,
    m.cover_image_url AS module_cover_image,
    m.order_index AS module_order_index,
    COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'lesson_id', l.lesson_id,
          'title', l.title,
          'duration_minutes', l.duration_minutes,
          'order_index', l.order_index,
          'is_preview', COALESCE(l.is_preview, false),
          'downloadable_asset_url', l.downloadable_asset_url,
          'video_source_type', l.video_source_type,
          'thumbnail_url', l.thumbnail_url,
          'cover_image', l.thumbnail_url
        ) ORDER BY l.order_index ASC
      ) FILTER (WHERE l.lesson_id IS NOT NULL),
      '[]'::jsonb
    ) AS lessons
  FROM public.course_modules m
  JOIN public.courses c ON c.course_id = m.course_id
  LEFT JOIN public.lessons l ON (
    l.module_id = m.module_id
    OR (
      l.module_id IS NULL
      AND l.course_id = m.course_id
      AND m.order_index = (
        SELECT MIN(cm.order_index)
        FROM public.course_modules cm
        WHERE cm.course_id = m.course_id AND cm.is_published = true
      )
    )
  )
  WHERE (c.slug = p_slug OR c.course_id::text = p_slug) AND c.is_published = true AND m.is_published = true
  GROUP BY m.module_id, m.course_id, m.title, m.description, m.cover_image_url, m.order_index
  ORDER BY m.order_index ASC;
$$;

REVOKE EXECUTE ON FUNCTION public.get_course_modules(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_course_modules(text) TO anon, authenticated;

-- Reject multi-hop circular prerequisite_course_id chains at the database layer.
CREATE OR REPLACE FUNCTION public.prevent_course_prerequisite_cycle()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  has_cycle BOOLEAN;
BEGIN
  IF NEW.prerequisite_course_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.prerequisite_course_id = NEW.course_id THEN
    RAISE EXCEPTION 'Course cannot reference itself as a prerequisite';
  END IF;

  WITH RECURSIVE chain AS (
    SELECT c.course_id, c.prerequisite_course_id, ARRAY[NEW.course_id, c.course_id] AS visited
    FROM public.courses c
    WHERE c.course_id = NEW.prerequisite_course_id
    UNION ALL
    SELECT parent.course_id, parent.prerequisite_course_id, chain.visited || parent.course_id
    FROM public.courses parent
    JOIN chain ON parent.course_id = chain.prerequisite_course_id
    WHERE NOT (parent.course_id = ANY(chain.visited))
  )
  SELECT EXISTS (
    SELECT 1 FROM chain WHERE prerequisite_course_id = NEW.course_id
  ) INTO has_cycle;

  IF has_cycle THEN
    RAISE EXCEPTION 'Circular prerequisite_course_id relationship detected';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_course_prerequisite_cycle ON public.courses;
CREATE TRIGGER trg_prevent_course_prerequisite_cycle
  BEFORE INSERT OR UPDATE OF prerequisite_course_id ON public.courses
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_course_prerequisite_cycle();

NOTIFY pgrst, 'reload schema';
