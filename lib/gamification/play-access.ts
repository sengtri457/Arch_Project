import { hasPlanAccessToCourse, type ActiveSubscriptionSummary } from "./server-access"

export interface ChapterRow {
  module_id: string
  course_id: string
  order_index: number
}

export interface ChapterLessonRow {
  lesson_id: string
  course_id: string
  module_id: string | null
}

export interface PlayAccessCourseRow {
  course_id: string
  slug: string
  required_plan_id: number | null
}

export interface PlayAccess {
  unlocked: boolean
  /** True when the student has at least one active enrolled or subscribed course. */
  hasCourseAccess: boolean
  /** Where a locked student should go to enroll or finish a chapter. */
  continueHref: string
}

export function filterAccessibleCourseIds(
  courses: PlayAccessCourseRow[],
  enrolledCourseIds: Set<string>,
  subscription: ActiveSubscriptionSummary | null | undefined,
  now = new Date()
): Set<string> {
  const accessible = new Set<string>(enrolledCourseIds)
  for (const course of courses) {
    if (hasPlanAccessToCourse(course, subscription, now)) {
      accessible.add(course.course_id)
    }
  }
  return accessible
}

/**
 * True once every lesson in at least one chapter is done. Quizzes and exercises do not count here.
 * Lessons are grouped the same way as in loadCourseProgression.
 */
export function hasFinishedChapter(
  chapters: ChapterRow[],
  lessons: ChapterLessonRow[],
  completedLessonIds: Set<string>
): boolean {
  const published = new Set(chapters.map((c) => c.module_id))
  const firstByCourse = new Map<string, ChapterRow>()
  for (const chapter of chapters) {
    const first = firstByCourse.get(chapter.course_id)
    if (!first || chapter.order_index < first.order_index) firstByCourse.set(chapter.course_id, chapter)
  }

  const finished = new Map<string, boolean>()
  for (const lesson of lessons) {
    const first = firstByCourse.get(lesson.course_id)
    // A course without chapters counts as one chapter. Lessons in draft chapters are skipped.
    if (first && lesson.module_id !== null && !published.has(lesson.module_id)) continue
    const key = first ? (lesson.module_id ?? first.module_id) : lesson.course_id
    finished.set(key, (finished.get(key) ?? true) && completedLessonIds.has(lesson.lesson_id))
  }
  return [...finished.values()].some(Boolean)
}
