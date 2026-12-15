-- Optimize newest-first server-side pagination on public.projects
CREATE INDEX IF NOT EXISTS idx_projects_created_at
ON public.projects (created_at DESC);

NOTIFY pgrst, 'reload schema';
