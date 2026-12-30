import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { evaluateCourseProgression } from '@/lib/gamification/progression'
import { signBunnyHlsUrl, type BunnyPlaybackConfig } from '@/lib/bunny'

const repoRoot = path.resolve(import.meta.dirname, '..', '..')

describe('Gamification v1 migration security invariants', () => {
  const migrationSql = readFileSync(
    path.join(repoRoot, 'supabase', 'migrations', '20261230000000_gamification_v1.sql'),
    'utf8'
  )

  it('enables RLS on all three new tables', () => {
    expect(migrationSql).toContain('ALTER TABLE public.module_quizzes ENABLE ROW LEVEL SECURITY;')
    expect(migrationSql).toContain('ALTER TABLE public.quiz_attempts ENABLE ROW LEVEL SECURITY;')
    expect(migrationSql).toContain('ALTER TABLE public.xp_events ENABLE ROW LEVEL SECURITY;')
  })

  it('locks module_quizzes strictly to admins and instructors and revokes anon', () => {
    expect(migrationSql).toContain('REVOKE ALL ON public.module_quizzes FROM anon;')
    expect(migrationSql).toContain('ON public.module_quizzes')
    expect(migrationSql).toContain('public.is_instructor_or_admin(auth.uid())')
  })

  it('enforces idempotent XP uniqueness, self-prerequisite guard, and schema reload', () => {
    expect(migrationSql).toContain('UNIQUE (student_id, event_type, source_id)')
    expect(migrationSql).toContain('courses_no_self_prerequisite')
    expect(migrationSql).toContain('CHECK (prerequisite_course_id IS NULL OR prerequisite_course_id <> course_id)')
    expect(migrationSql).toContain("NOTIFY pgrst, 'reload schema';")
  })
})

describe('Gamification v1 backwards compatibility and core regressions', () => {
  it('keeps existing students with completed lessons and submitted exercises unlocked', () => {
    const res = evaluateCourseProgression({
      courseId: 'legacy-course',
      modules: [
        { moduleId: 'm1', title: 'Ch 1', orderIndex: 1, lessonIds: ['l1'], exerciseIds: ['e1'], hasPublishedQuiz: false },
        { moduleId: 'm2', title: 'Ch 2', orderIndex: 2, lessonIds: ['l2'], exerciseIds: [], hasPublishedQuiz: false },
      ],
      completedLessonIds: new Set(['l1']),
      submittedExerciseIds: new Set(['e1']),
      passedQuizModuleIds: new Set(),
      isStaffOrBypass: false,
    })
    expect(res.modules[0].completed).toBe(true)
    expect(res.modules[1].unlocked).toBe(true)
  })

  it('auto-completes chapters with no quizzes or exercises to prevent deadlocks', () => {
    const res = evaluateCourseProgression({
      courseId: 'no-quiz-course',
      modules: [
        { moduleId: 'm1', title: 'Intro', orderIndex: 1, lessonIds: ['l1'], exerciseIds: [], hasPublishedQuiz: false },
        { moduleId: 'm2', title: 'Next', orderIndex: 2, lessonIds: ['l2'], exerciseIds: [], hasPublishedQuiz: false },
      ],
      completedLessonIds: new Set(['l1', 'l2']),
      submittedExerciseIds: new Set(),
      passedQuizModuleIds: new Set(),
      isStaffOrBypass: false,
    })
    expect(res.courseCompleted).toBe(true)
  })

  it('preserves Bunny Stream HLS URL signing unchanged', () => {
    const config: BunnyPlaybackConfig = {
      host: 'video.archtipsbox.com',
      tokenSecurityKey: 'regression-secret',
      quality: '720p',
      format: 'hls',
      bindTokenIp: false,
      ttlSeconds: 3600,
    }
    const url = signBunnyHlsUrl(config, 'abc-123')
    expect(url).toContain('https://video.archtipsbox.com/bcdn_token=HS256-')
    expect(url).toContain('/abc-123/playlist.m3u8')
  })
})

describe('Gamification v1 QA hardening migration and wiring regressions', () => {
  const hardeningSql = readFileSync(
    path.join(repoRoot, 'supabase', 'migrations', '20261230010000_gamification_qa_hardening.sql'),
    'utf8'
  )
  const moduleClassroomSource = readFileSync(
    path.join(repoRoot, 'app', 'courses', '[slug]', 'modules', '[moduleId]', 'page.tsx'),
    'utf8'
  )
  const adminPageSource = readFileSync(
    path.join(repoRoot, 'app', 'admin', 'page.tsx'),
    'utf8'
  )

  it('removes raw video_external_id and video_url from public get_course_modules RPC and adds cycle trigger', () => {
    expect(hardeningSql).not.toContain("'video_external_id'")
    expect(hardeningSql).not.toContain("'video_url'")
    expect(hardeningSql).toContain('prevent_course_prerequisite_cycle')
    expect(hardeningSql).toContain('trg_prevent_course_prerequisite_cycle')
    expect(hardeningSql).toContain("NOTIFY pgrst, 'reload schema';")
  })

  it('removes unsafe video fallback from /courses/[slug]/modules/[moduleId] and renders ChapterQuizCard', () => {
    expect(moduleClassroomSource).not.toContain('rawFallbackUrl')
    expect(moduleClassroomSource).toContain('<ChapterQuizCard')
    expect(moduleClassroomSource).toContain('<StageQuestBar')
    expect(moduleClassroomSource).toContain('<UnlockCelebrationBanner')
    expect(moduleClassroomSource).toContain('MODULE_LOCKED')
    expect(moduleClassroomSource).toContain('COURSE_PREREQUISITE_LOCKED')
  })

  it('routes inline admin grading in /admin through the server-side grade API', () => {
    expect(adminPageSource).toContain('/api/admin/submissions/${encodeURIComponent(submissionId)}/grade')
  })
})
