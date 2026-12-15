-- Migration to add optional Behance provenance columns to public.projects
ALTER TABLE public.projects
ADD COLUMN IF NOT EXISTS behance_id TEXT,
ADD COLUMN IF NOT EXISTS behance_url TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_projects_behance_id_unique
ON public.projects (behance_id)
WHERE behance_id IS NOT NULL;

NOTIFY pgrst, 'reload schema';
