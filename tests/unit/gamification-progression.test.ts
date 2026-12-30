import { describe, it, expect } from 'vitest'
import {
  evaluateCourseProgression,
  findModuleForLesson,
  isModuleUnlocked,
} from '@/lib/gamification/progression'

const baseModules = [
  { moduleId: 'm1', title: 'Chapter 1', orderIndex: 1, lessonIds: ['l1'], exerciseIds: ['e1'], hasPublishedQuiz: true },
  { moduleId: 'm2', title: 'Chapter 2', orderIndex: 2, lessonIds: ['l2'], exerciseIds: [], hasPublishedQuiz: false },
  { moduleId: 'm3', title: 'Chapter 3', orderIndex: 3, lessonIds: ['l3'], exerciseIds: [], hasPublishedQuiz: false },
]

describe('evaluateCourseProgression (lib/gamification/progression.ts)', () => {
  it('unlocks only Chapter 1 initially and lists missing tasks for locked chapters', () => {
    const res = evaluateCourseProgression({
      courseId: 'c1',
      modules: baseModules,
      completedLessonIds: new Set(),
      submittedExerciseIds: new Set(),
      passedQuizModuleIds: new Set(),
      isStaffOrBypass: false,
    })

    expect(res.modules[0].unlocked).toBe(true)
    expect(res.modules[1].unlocked).toBe(false)
    expect(res.modules[2].unlocked).toBe(false)
    expect(res.modules[1].missingRequirements.map((r) => r.type)).toEqual(['lesson', 'exercise', 'quiz'])
    expect(res.courseCompleted).toBe(false)
  })

  it('unlocks Chapter 2 immediately after lesson completion, exercise submit, and quiz pass', () => {
    const res = evaluateCourseProgression({
      courseId: 'c1',
      modules: baseModules,
      completedLessonIds: new Set(['l1']),
      submittedExerciseIds: new Set(['e1']),
      passedQuizModuleIds: new Set(['m1']),
      isStaffOrBypass: false,
    })

    expect(res.modules[0].completed).toBe(true)
    expect(res.modules[1].unlocked).toBe(true)
    expect(res.modules[2].unlocked).toBe(false)
    expect(isModuleUnlocked(res, 'm2')).toBe(true)
    expect(isModuleUnlocked(res, 'm3')).toBe(false)
  })

  it('auto-completes chapters without exercises or quizzes so students never deadlock', () => {
    const res = evaluateCourseProgression({
      courseId: 'c1',
      modules: baseModules,
      completedLessonIds: new Set(['l1', 'l2']),
      submittedExerciseIds: new Set(['e1']),
      passedQuizModuleIds: new Set(['m1']),
      isStaffOrBypass: false,
    })

    expect(res.modules[1].completed).toBe(true)
    expect(res.modules[2].unlocked).toBe(true)

    const allDone = evaluateCourseProgression({
      courseId: 'c1',
      modules: baseModules,
      completedLessonIds: new Set(['l1', 'l2', 'l3']),
      submittedExerciseIds: new Set(['e1']),
      passedQuizModuleIds: new Set(['m1']),
      isStaffOrBypass: false,
    })
    expect(allDone.courseCompleted).toBe(true)
  })

  it('prevents an empty middle chapter from unlocking Chapter 3 while Chapter 1 is incomplete', () => {
    const modulesWithEmptyMiddle = [
      { moduleId: 'm1', title: 'Chapter 1', orderIndex: 1, lessonIds: ['l1'], exerciseIds: [], hasPublishedQuiz: false },
      { moduleId: 'm2', title: 'Empty Chapter', orderIndex: 2, lessonIds: [], exerciseIds: [], hasPublishedQuiz: false },
      { moduleId: 'm3', title: 'Chapter 3', orderIndex: 3, lessonIds: ['l3'], exerciseIds: [], hasPublishedQuiz: false },
    ]
    const res = evaluateCourseProgression({
      courseId: 'c1',
      modules: modulesWithEmptyMiddle,
      completedLessonIds: new Set(),
      submittedExerciseIds: new Set(),
      passedQuizModuleIds: new Set(),
      isStaffOrBypass: false,
    })

    expect(res.modules[0].unlocked).toBe(true)
    expect(res.modules[1].unlocked).toBe(false)
    expect(res.modules[2].unlocked).toBe(false)
    expect(res.modules[2].missingRequirements[0]?.targetId).toBe('l1')
  })

  it('locks the entire course when prerequisiteCourse is incomplete unless staff/bypass', () => {
    const locked = evaluateCourseProgression({
      courseId: 'c2',
      modules: baseModules,
      completedLessonIds: new Set(),
      submittedExerciseIds: new Set(),
      passedQuizModuleIds: new Set(),
      isStaffOrBypass: false,
      prerequisiteCourse: { courseId: 'c1', title: 'D5 Level 1', slug: 'd5-level-1', completed: false },
    })
    expect(locked.prerequisiteLocked).toBe(true)
    expect(locked.modules.every((m) => !m.unlocked)).toBe(true)
    expect(locked.modules[0].missingRequirements[0]?.type).toBe('prerequisite_course')
    expect(isModuleUnlocked(locked, 'unknown-mod')).toBe(false)

    const staff = evaluateCourseProgression({
      courseId: 'c2',
      modules: baseModules,
      completedLessonIds: new Set(),
      submittedExerciseIds: new Set(),
      passedQuizModuleIds: new Set(),
      isStaffOrBypass: true,
      prerequisiteCourse: { courseId: 'c1', title: 'D5 Level 1', slug: 'd5-level-1', completed: false },
    })
    expect(staff.prerequisiteLocked).toBe(false)
    expect(staff.modules.every((m) => m.unlocked)).toBe(true)
  })

  it('maps unassigned lessons to the first chapter sorted by orderIndex', () => {
    const unsorted = [baseModules[2], baseModules[0], baseModules[1]]
    expect(findModuleForLesson(unsorted, 'l2')?.moduleId).toBe('m2')
    expect(findModuleForLesson(unsorted, 'legacy-unassigned')?.moduleId).toBe('m1')
    expect(findModuleForLesson([], 'legacy-unassigned')).toBeNull()
  })

  it('rejects unknown or unpublished module IDs once published modules exist and reports active-chapter status', () => {
    const res = evaluateCourseProgression({
      courseId: 'c1',
      modules: baseModules,
      completedLessonIds: new Set(['l1']),
      submittedExerciseIds: new Set(),
      passedQuizModuleIds: new Set(),
      isStaffOrBypass: false,
    })

    expect(isModuleUnlocked(res, 'draft-or-unknown-id')).toBe(false)
    expect(res.modules[0]).toMatchObject({
      lessonCount: 1,
      completedLessonCount: 1,
      exerciseCount: 1,
      submittedExerciseCount: 0,
      hasPublishedQuiz: true,
      quizPassed: false,
    })
    expect(res.modules[0].ownMissingRequirements.map((r) => r.type)).toEqual(['exercise', 'quiz'])
  })
})
