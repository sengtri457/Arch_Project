export interface CoursePrerequisiteNode {
  course_id: string
  prerequisite_course_id?: string | null
}

export function wouldCreatePrerequisiteCycle(
  courseId: string,
  candidatePrerequisiteId: string | null | undefined,
  allCourses: CoursePrerequisiteNode[]
): boolean {
  if (!candidatePrerequisiteId) return false
  if (candidatePrerequisiteId === courseId) return true

  const parentByCourse = new Map<string, string | null>()
  for (const course of allCourses) {
    parentByCourse.set(course.course_id, course.prerequisite_course_id ?? null)
  }

  const visited = new Set<string>([courseId])
  let cursor: string | null | undefined = candidatePrerequisiteId

  while (cursor) {
    if (cursor === courseId) return true
    if (visited.has(cursor)) {
      // Stop on pre-existing unrelated cycles outside courseId.
      return false
    }
    visited.add(cursor)
    cursor = parentByCourse.get(cursor) ?? null
  }

  return false
}
