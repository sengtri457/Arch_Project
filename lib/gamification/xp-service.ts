import type { SupabaseClient } from '@supabase/supabase-js'
import { resolveCourseUuid } from '@/lib/courses-data'
import { evaluateCourseProgression } from './progression'
import { computeDailyStreak, computeRankProgress } from './ranks'
import { isUuid } from './server-access'
import type {
  CourseProgressionResult,
  GamificationSummary,
  ModuleProgressionInput,
  PrerequisiteCourseState,
  XpEventRecord,
  XpEventType,
} from './types'

export interface AwardXpInput {
  studentId: string
  eventType: XpEventType
  sourceId: string
  xpAmount: number
  metadata?: Record<string, unknown>
}

export interface AwardXpResult {
  awarded: boolean
  xpAmount: number
}

export async function awardXpEvent(
  serviceSupabase: SupabaseClient,
  input: AwardXpInput
): Promise<AwardXpResult> {
  const safeAmount = Math.floor(input.xpAmount)
  if (!input.studentId || !input.sourceId || safeAmount <= 0) {
    return { awarded: false, xpAmount: 0 }
  }

  try {
    const { data, error } = await serviceSupabase
      .from('xp_events')
      .upsert(
        {
          student_id: input.studentId,
          event_type: input.eventType,
          source_id: input.sourceId,
          xp_amount: safeAmount,
          metadata_json: input.metadata ?? {},
        },
        { onConflict: 'student_id,event_type,source_id', ignoreDuplicates: true }
      )
      .select('event_id, xp_amount')

    if (error) {
      console.warn('[Gamification XP] Award skipped:', error.message)
      return { awarded: false, xpAmount: 0 }
    }

    const inserted = Array.isArray(data) ? data[0] : data
    if (!inserted) {
      return { awarded: false, xpAmount: 0 }
    }

    return { awarded: true, xpAmount: Number(inserted.xp_amount) || safeAmount }
  } catch (err: any) {
    console.warn('[Gamification XP] Award exception:', err?.message || err)
    return { awarded: false, xpAmount: 0 }
  }
}

export async function getStudentGamificationSummary(
  serviceSupabase: SupabaseClient,
  studentId: string
): Promise<GamificationSummary> {
  const { data, error } = await serviceSupabase
    .from('xp_events')
    .select('event_id, event_type, source_id, xp_amount, created_at')
    .eq('student_id', studentId)
    .order('created_at', { ascending: false })

  if (error) {
    console.warn('[Gamification Summary] Query error:', error.message)
    return {
      rank: computeRankProgress(0),
      streak: computeDailyStreak([]),
      recentEvents: [],
    }
  }

  const rows = (data || []) as XpEventRecord[]
  const totalXp = rows.reduce((sum, row) => sum + (Number(row.xp_amount) || 0), 0)
  const timestamps = rows.map((row) => row.created_at)

  return {
    rank: computeRankProgress(totalXp),
    streak: computeDailyStreak(timestamps),
    recentEvents: rows.slice(0, 10),
  }
}

export interface LoadCourseProgressionInput {
  studentId: string
  courseIdOrSlug: string
  isStaffOrBypass: boolean
  depth?: number
  visited?: Set<string>
}

export async function loadCourseProgression(
  serviceSupabase: SupabaseClient,
  input: LoadCourseProgressionInput
): Promise<CourseProgressionResult> {
  const depth = input.depth ?? 0
  const visited = input.visited ?? new Set<string>()

  const mappedUuid = resolveCourseUuid(input.courseIdOrSlug)
  const lookupColumn = isUuid(mappedUuid) ? 'course_id' : 'slug'
  const lookupValue = isUuid(mappedUuid) ? mappedUuid : input.courseIdOrSlug.trim()

  let { data: course, error: courseErr } = await serviceSupabase
    .from('courses')
    .select('course_id, slug, title, prerequisite_course_id')
    .eq(lookupColumn, lookupValue)
    .maybeSingle()

  if (courseErr && courseErr.message?.includes('prerequisite_course_id')) {
    const fallback = await serviceSupabase
      .from('courses')
      .select('course_id, slug, title')
      .eq(lookupColumn, lookupValue)
      .maybeSingle()
    course = fallback.data ? { ...fallback.data, prerequisite_course_id: null } : null
    courseErr = fallback.error
  }

  if (courseErr || !course) {
    return evaluateCourseProgression({
      courseId: input.courseIdOrSlug,
      modules: [],
      completedLessonIds: new Set(),
      submittedExerciseIds: new Set(),
      passedQuizModuleIds: new Set(),
      isStaffOrBypass: input.isStaffOrBypass,
    })
  }

  const courseId: string = course.course_id
  visited.add(courseId)

  const [modulesRes, lessonsRes, progressRes] = await Promise.all([
    serviceSupabase
      .from('course_modules')
      .select('module_id, title, order_index')
      .eq('course_id', courseId)
      .eq('is_published', true)
      .order('order_index', { ascending: true }),
    serviceSupabase
      .from('lessons')
      .select('lesson_id, module_id, order_index')
      .eq('course_id', courseId)
      .order('order_index', { ascending: true }),
    serviceSupabase
      .from('lesson_progress')
      .select('lesson_id')
      .eq('student_id', input.studentId)
      .eq('course_id', courseId)
      .eq('is_completed', true),
  ])

  const dbModules = (modulesRes.data || []) as Array<{
    module_id: string
    title: string
    order_index: number
  }>
  const dbLessons = (lessonsRes.data || []) as Array<{
    lesson_id: string
    module_id: string | null
    order_index: number
  }>
  const completedLessonIds = new Set<string>(
    (progressRes.data || []).map((row: any) => String(row.lesson_id))
  )

  const hasPublishedModules = dbModules.length > 0
  const effectiveModules = hasPublishedModules
    ? dbModules
    : dbLessons.length > 0
    ? [{ module_id: `virtual-mod-${courseId}`, title: course.title, order_index: 1 }]
    : []

  const moduleIds = effectiveModules.map((m) => m.module_id)
  const publishedModuleSet = new Set(moduleIds)
  const firstModuleId = effectiveModules[0]?.module_id ?? null

  const lessonIdsByModule = new Map<string, string[]>()
  for (const modId of moduleIds) {
    lessonIdsByModule.set(modId, [])
  }

  const allLessonIds: string[] = []
  for (const lesson of dbLessons) {
    allLessonIds.push(lesson.lesson_id)
    // Legacy lessons without a published module are grouped into the first chapter.
    const assignedModuleId =
      lesson.module_id && publishedModuleSet.has(lesson.module_id)
        ? lesson.module_id
        : firstModuleId
    if (assignedModuleId) {
      lessonIdsByModule.get(assignedModuleId)?.push(lesson.lesson_id)
    }
  }

  // Exercises link to lessons via lesson_id rather than directly to courses.
  const exercisesRes =
    allLessonIds.length > 0
      ? await serviceSupabase
          .from('exercises')
          .select('exercise_id, lesson_id')
          .in('lesson_id', allLessonIds)
      : { data: [], error: null }

  const dbExercises = (exercisesRes.data || []) as Array<{
    exercise_id: string
    lesson_id: string
  }>
  const allExerciseIds = dbExercises.map((e) => e.exercise_id)

  const realModuleIds = hasPublishedModules ? moduleIds : []
  // Never select questions_json here so answer keys stay isolated to quiz grading.
  const quizzesRes =
    realModuleIds.length > 0
      ? await serviceSupabase
          .from('module_quizzes')
          .select('quiz_id, module_id')
          .in('module_id', realModuleIds)
          .eq('is_published', true)
      : { data: [], error: null }

  const dbQuizzes = quizzesRes.error
    ? []
    : ((quizzesRes.data || []) as Array<{ quiz_id: string; module_id: string }>)
  const publishedQuizIds = dbQuizzes.map((q) => q.quiz_id)
  const quizModuleByQuizId = new Map<string, string>()
  const publishedQuizModuleIds = new Set<string>()
  for (const quiz of dbQuizzes) {
    quizModuleByQuizId.set(quiz.quiz_id, quiz.module_id)
    publishedQuizModuleIds.add(quiz.module_id)
  }

  const [submissionsRes, attemptsRes] = await Promise.all([
    allExerciseIds.length > 0
      ? serviceSupabase
          .from('exercise_submissions')
          .select('exercise_id')
          .eq('student_id', input.studentId)
          .in('exercise_id', allExerciseIds)
      : Promise.resolve({ data: [], error: null }),
    publishedQuizIds.length > 0
      ? serviceSupabase
          .from('quiz_attempts')
          .select('quiz_id')
          .eq('student_id', input.studentId)
          .in('quiz_id', publishedQuizIds)
          .eq('passed', true)
      : Promise.resolve({ data: [], error: null }),
  ])

  const submittedExerciseIds = new Set<string>(
    (submissionsRes.data || []).map((row: any) => String(row.exercise_id))
  )
  const passedQuizModuleIds = new Set<string>()
  if (!attemptsRes.error) {
    for (const row of attemptsRes.data || []) {
      const modId = quizModuleByQuizId.get(String((row as any).quiz_id))
      if (modId) passedQuizModuleIds.add(modId)
    }
  }

  const lessonModuleLookup = new Map<string, string>()
  for (const [modId, lIds] of lessonIdsByModule.entries()) {
    for (const lId of lIds) {
      lessonModuleLookup.set(lId, modId)
    }
  }

  const exerciseIdsByModule = new Map<string, string[]>()
  for (const ex of dbExercises) {
    const modId = lessonModuleLookup.get(ex.lesson_id)
    if (!modId) continue
    const list = exerciseIdsByModule.get(modId) ?? []
    list.push(ex.exercise_id)
    exerciseIdsByModule.set(modId, list)
  }

  const moduleInputs: ModuleProgressionInput[] = effectiveModules.map((mod) => ({
    moduleId: mod.module_id,
    title: mod.title,
    orderIndex: mod.order_index,
    lessonIds: lessonIdsByModule.get(mod.module_id) ?? [],
    exerciseIds: exerciseIdsByModule.get(mod.module_id) ?? [],
    hasPublishedQuiz: publishedQuizModuleIds.has(mod.module_id),
  }))

  let prerequisiteCourse: PrerequisiteCourseState | null = null
  const prereqId = course.prerequisite_course_id as string | null | undefined
  if (prereqId && depth < 1 && !visited.has(prereqId)) {
    const { data: prereqRow } = await serviceSupabase
      .from('courses')
      .select('course_id, title, slug')
      .eq('course_id', prereqId)
      .maybeSingle()

    if (prereqRow) {
      const prereqProg = await loadCourseProgression(serviceSupabase, {
        studentId: input.studentId,
        courseIdOrSlug: prereqRow.course_id,
        isStaffOrBypass: false,
        depth: depth + 1,
        visited: new Set(visited),
      })
      prerequisiteCourse = {
        courseId: prereqRow.course_id,
        title: prereqRow.title,
        slug: prereqRow.slug,
        completed: prereqProg.courseCompleted,
      }
    }
  }

  return evaluateCourseProgression({
    courseId,
    modules: moduleInputs,
    completedLessonIds,
    submittedExerciseIds,
    passedQuizModuleIds,
    isStaffOrBypass: input.isStaffOrBypass,
    prerequisiteCourse,
  })
}

export function detectNewlyUnlockedModuleId(
  before: CourseProgressionResult | null,
  after: CourseProgressionResult | null,
  activeModuleId?: string | null
): string | null {
  if (!before || !after) return null
  const beforeUnlocked = new Map(before.modules.map((m) => [m.moduleId, m.unlocked]))

  if (activeModuleId) {
    const idx = after.modules.findIndex((m) => m.moduleId === activeModuleId)
    if (idx !== -1 && idx + 1 < after.modules.length) {
      const nextMod = after.modules[idx + 1]
      if (nextMod.unlocked && !beforeUnlocked.get(nextMod.moduleId)) {
        return nextMod.moduleId
      }
    }
  }

  const newlyUnlocked = after.modules.find(
    (m) => m.unlocked && beforeUnlocked.get(m.moduleId) === false
  )
  return newlyUnlocked?.moduleId ?? null
}
