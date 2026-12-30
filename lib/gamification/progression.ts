import {
  CourseProgressionResult,
  MissingRequirement,
  ModuleProgressionInput,
  ModuleProgressionStatus,
  PrerequisiteCourseState,
} from './types'

export interface EvaluateProgressionInput {
  courseId: string
  modules: ModuleProgressionInput[]
  completedLessonIds: Set<string>
  submittedExerciseIds: Set<string>
  passedQuizModuleIds: Set<string>
  isStaffOrBypass: boolean
  prerequisiteCourse?: PrerequisiteCourseState | null
}

export function getModuleMissingRequirements(
  mod: ModuleProgressionInput,
  completedLessonIds: Set<string>,
  submittedExerciseIds: Set<string>,
  passedQuizModuleIds: Set<string>
): MissingRequirement[] {
  const missing: MissingRequirement[] = []

  const uncompletedLessons = mod.lessonIds.filter((id) => !completedLessonIds.has(id))
  if (uncompletedLessons.length > 0) {
    missing.push({
      type: 'lesson',
      label: `Finish ${uncompletedLessons.length} remaining lesson${uncompletedLessons.length === 1 ? '' : 's'} in ${mod.title}`,
      targetId: uncompletedLessons[0],
    })
  }

  const unsubmittedExercises = mod.exerciseIds.filter((id) => !submittedExerciseIds.has(id))
  if (unsubmittedExercises.length > 0) {
    missing.push({
      type: 'exercise',
      label: `Submit ${unsubmittedExercises.length} exercise task${unsubmittedExercises.length === 1 ? '' : 's'} in ${mod.title}`,
      targetId: unsubmittedExercises[0],
    })
  }

  if (mod.hasPublishedQuiz && !passedQuizModuleIds.has(mod.moduleId)) {
    missing.push({
      type: 'quiz',
      label: `Pass the ${mod.title} quiz`,
      targetId: mod.moduleId,
    })
  }

  return missing
}

export function evaluateCourseProgression(input: EvaluateProgressionInput): CourseProgressionResult {
  const sorted = [...input.modules].sort((a, b) => a.orderIndex - b.orderIndex)
  const prereq = input.prerequisiteCourse ?? null
  const prerequisiteLocked = Boolean(prereq && !prereq.completed && !input.isStaffOrBypass)

  const statuses: ModuleProgressionStatus[] = []
  // Track cumulative completion so an empty middle chapter never lets students bypass an earlier lock.
  let chainComplete = true
  let firstBlockingMissing: MissingRequirement[] = []

  for (let i = 0; i < sorted.length; i++) {
    const mod = sorted[i]
    const ownMissing = getModuleMissingRequirements(
      mod,
      input.completedLessonIds,
      input.submittedExerciseIds,
      input.passedQuizModuleIds
    )
    const completed = ownMissing.length === 0

    let unlocked: boolean
    let missingToUnlock: MissingRequirement[] = []

    if (input.isStaffOrBypass) {
      unlocked = true
    } else if (prerequisiteLocked && prereq) {
      unlocked = false
      missingToUnlock = [
        {
          type: 'prerequisite_course',
          label: `Complete ${prereq.title} to unlock this course`,
          targetId: prereq.slug,
        },
      ]
    } else if (i === 0) {
      unlocked = true
    } else {
      unlocked = chainComplete
      missingToUnlock = unlocked ? [] : firstBlockingMissing
    }

    statuses.push({
      moduleId: mod.moduleId,
      title: mod.title,
      orderIndex: mod.orderIndex,
      unlocked,
      completed,
      missingRequirements: missingToUnlock,
      ownMissingRequirements: ownMissing,
      lessonCount: mod.lessonIds.length,
      completedLessonCount: mod.lessonIds.filter((id) => input.completedLessonIds.has(id)).length,
      exerciseCount: mod.exerciseIds.length,
      submittedExerciseCount: mod.exerciseIds.filter((id) => input.submittedExerciseIds.has(id)).length,
      hasPublishedQuiz: mod.hasPublishedQuiz,
      quizPassed: !mod.hasPublishedQuiz || input.passedQuizModuleIds.has(mod.moduleId),
    })

    if (chainComplete && !completed) {
      chainComplete = false
      firstBlockingMissing = ownMissing
    }
  }

  const courseCompleted = sorted.length > 0 && statuses.every((s) => s.completed)

  return {
    courseId: input.courseId,
    prerequisiteLocked,
    prerequisiteCourse: prereq,
    courseCompleted,
    modules: statuses,
  }
}

export function isModuleUnlocked(result: CourseProgressionResult, moduleId: string): boolean {
  if (result.prerequisiteLocked) return false
  const found = result.modules.find((m) => m.moduleId === moduleId)
  if (found) return found.unlocked
  // Reject unknown or unpublished module IDs once a course has published modules.
  return result.modules.length === 0
}

export function findModuleForLesson(
  modules: ModuleProgressionInput[],
  lessonId: string
): ModuleProgressionInput | null {
  const sorted = [...modules].sort((a, b) => a.orderIndex - b.orderIndex)
  // Unassigned legacy lessons fall back to the first chapter to avoid accidental lockouts.
  return sorted.find((m) => m.lessonIds.includes(lessonId)) ?? sorted[0] ?? null
}
