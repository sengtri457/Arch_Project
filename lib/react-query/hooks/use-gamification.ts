import { useQueries, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { queryKeys } from "@/lib/react-query/query-keys"
import type {
  CourseProgressionResult,
  GamificationSummary,
  PrerequisiteCourseState,
  PublicModuleQuiz,
  QuizAttemptSummary,
  QuizSubmitResult,
} from "@/lib/gamification/types"

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export interface ModuleQuizResponse {
  quiz: PublicModuleQuiz | null
  summary: QuizAttemptSummary
}

export function useGamificationSummary(userId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.gamification.summary(userId ?? "none"),
    queryFn: async (): Promise<GamificationSummary> => {
      const res = await fetch("/api/gamification/summary", { cache: "no-store" })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || "Failed to load XP summary")
      }
      return res.json()
    },
    enabled: Boolean(userId),
    staleTime: 30 * 1000,
  })
}

export function useCourseProgression(
  userId: string | undefined,
  courseId: string | undefined,
  enabled = true
) {
  const validCourseId = courseId?.trim() || ""
  return useQuery({
    queryKey: queryKeys.gamification.progression(userId ?? "none", validCourseId || "none"),
    queryFn: async (): Promise<CourseProgressionResult> => {
      const res = await fetch(`/api/courses/${encodeURIComponent(validCourseId)}/progression`, {
        cache: "no-store",
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || "Failed to load course progression")
      }
      return res.json()
    },
    enabled: Boolean(userId && validCourseId && enabled),
    staleTime: 15 * 1000,
  })
}

export function useModuleQuiz(
  userId: string | undefined,
  moduleId: string | undefined,
  enabled = true
) {
  const isValidModule = Boolean(moduleId && UUID_REGEX.test(moduleId))
  return useQuery({
    queryKey: queryKeys.gamification.quiz(userId ?? "none", moduleId ?? "none"),
    queryFn: async (): Promise<ModuleQuizResponse> => {
      const res = await fetch(`/api/quizzes/${encodeURIComponent(moduleId!)}`, {
        cache: "no-store",
      })
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}))
        const err: any = new Error(errData.error || "Failed to load chapter quiz")
        if (errData.code) err.code = errData.code
        throw err
      }
      return res.json()
    },
    enabled: Boolean(userId && isValidModule && enabled),
    staleTime: 30 * 1000,
    retry: (count, err: any) =>
      err?.code === "MODULE_LOCKED" || err?.code === "COURSE_PREREQUISITE_LOCKED"
        ? false
        : count < 1,
  })
}

export function useSubmitQuiz() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (payload: {
      moduleId: string
      answers: number[]
    }): Promise<QuizSubmitResult> => {
      const res = await fetch(`/api/quizzes/${encodeURIComponent(payload.moduleId)}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers: payload.answers }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(json.error || "Failed to submit quiz")
      }
      return json
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["gamification"] })
      queryClient.invalidateQueries({ queryKey: ["classroom"] })
    },
  })
}

export interface PrerequisiteCourseInput {
  courseId: string
  prerequisiteCourseId: string | null | undefined
}

export function useCoursePrerequisiteLocks(
  userId: string | undefined,
  courses: PrerequisiteCourseInput[]
): Record<string, PrerequisiteCourseState> {
  const gatedCourses = courses.filter((c) => Boolean(c.courseId && c.prerequisiteCourseId))

  const results = useQueries({
    queries: gatedCourses.map((c) => ({
      queryKey: queryKeys.gamification.progression(userId ?? "none", c.courseId),
      queryFn: async (): Promise<CourseProgressionResult> => {
        const res = await fetch(`/api/courses/${encodeURIComponent(c.courseId)}/progression`, {
          cache: "no-store",
        })
        if (!res.ok) {
          throw new Error("Failed to check prerequisite status")
        }
        return res.json()
      },
      enabled: Boolean(userId),
      staleTime: 30 * 1000,
    })),
  })

  const locks: Record<string, PrerequisiteCourseState> = {}
  gatedCourses.forEach((course, idx) => {
    const data = results[idx]?.data
    if (data?.prerequisiteLocked && data.prerequisiteCourse) {
      locks[course.courseId] = data.prerequisiteCourse
    }
  })

  return locks
}
