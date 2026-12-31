import type { CourseSelection } from "@/lib/chatbot/course-service"
import type { PublicChapter, PublicCourse } from "@/lib/chatbot/types"

export function formatPrice(price: number | null): string | null {
  if (price === null) return null
  return `$${Number.isInteger(price) ? price : price.toFixed(2)}`
}

function describePrerequisite(course: PublicCourse, all: PublicCourse[]): string {
  if (!course.prerequisiteId) return "No required course is recorded"
  const required = all.find((c) => c.id === course.prerequisiteId)
  // Do not name a course that is not published.
  return required ? `Finish "${required.title}" first` : "Another course is required, but it is not published now"
}

interface ContextInput {
  courses: PublicCourse[]
  catalog: PublicCourse[]
  selection: CourseSelection
  chapters: Map<string, PublicChapter[] | null>
}

/** Turns database rows into the only facts the model may use. */
export function buildCourseContext({ courses, catalog, selection, chapters }: ContextInput): string {
  const detailed = courses.length <= 10
  return JSON.stringify({
    courses: courses.map((c) => ({
      title: c.title,
      description: detailed ? c.description : (c.description?.slice(0, 200) ?? null),
      price: formatPrice(c.price),
      level: c.level,
      duration: c.duration,
      lessonCount: c.lessonCount,
      category: c.category,
      software: c.software,
      instructor: c.instructor,
      prerequisite: describePrerequisite(c, catalog),
      ...(detailed && { learningOutcomes: c.features }),
      ...(chapters.has(c.id) && { chapters: chapters.get(c.id) }),
    })),
    notFound: selection.notFound,
    ambiguous: selection.ambiguous.map((a) => ({ name: a.name, options: a.options.map((o) => o.title) })),
    allCourseTitles: catalog.map((c) => c.title),
  })
}
