"use client"

import type {
  CourseProgressionResult,
  MissingRequirement,
  ModuleProgressionStatus,
} from "@/lib/gamification/types"

interface StageQuestBarProps {
  moduleStatus: ModuleProgressionStatus
}

export function StageQuestBar({ moduleStatus }: StageQuestBarProps) {
  const lessonsDone =
    moduleStatus.lessonCount === 0 ||
    moduleStatus.completedLessonCount >= moduleStatus.lessonCount
  const exercisesDone =
    moduleStatus.exerciseCount === 0 ||
    moduleStatus.submittedExerciseCount >= moduleStatus.exerciseCount

  return (
    <div className="bg-zinc-900/30 border border-zinc-850 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
      <div className="flex items-center gap-2 text-zinc-200 font-semibold min-w-0">
        <span>Stage Quest:</span>
        <span className="text-[#9ACD32] truncate">{moduleStatus.title}</span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={`px-2.5 py-1 rounded-full border ${
            lessonsDone
              ? "bg-[#9ACD32]/15 text-[#9ACD32] border-[#9ACD32]/40"
              : "bg-zinc-950 text-zinc-300 border-zinc-800"
          }`}
        >
          Lessons {moduleStatus.completedLessonCount}/{moduleStatus.lessonCount}
        </span>
        {moduleStatus.exerciseCount > 0 && (
          <span
            className={`px-2.5 py-1 rounded-full border ${
              exercisesDone
                ? "bg-[#9ACD32]/15 text-[#9ACD32] border-[#9ACD32]/40"
                : "bg-zinc-950 text-zinc-300 border-zinc-800"
            }`}
          >
            Exercises {moduleStatus.submittedExerciseCount}/{moduleStatus.exerciseCount}
          </span>
        )}
        {moduleStatus.hasPublishedQuiz && (
          <span
            className={`px-2.5 py-1 rounded-full border ${
              moduleStatus.quizPassed
                ? "bg-[#9ACD32]/15 text-[#9ACD32] border-[#9ACD32]/40"
                : "bg-zinc-950 text-zinc-300 border-zinc-800"
            }`}
          >
            Quiz {moduleStatus.quizPassed ? "passed" : "pending"}
          </span>
        )}
        <span
          className={`px-2.5 py-1 rounded-full border ${
            moduleStatus.completed
              ? "bg-[#9ACD32]/15 text-[#9ACD32] border-[#9ACD32]/40"
              : "bg-zinc-950 text-zinc-300 border-zinc-800"
          }`}
        >
          {moduleStatus.completed ? "Stage complete" : "In progress"}
        </span>
      </div>
    </div>
  )
}

export function resolveRequiredChapterHref(
  slug: string,
  missing: MissingRequirement[],
  progression: CourseProgressionResult | null | undefined,
  modules: any[],
  mode: "lesson" | "module"
): string {
  const firstLessonReq = missing.find((m) => m.type === "lesson" && m.targetId)
  if (firstLessonReq?.targetId) {
    if (mode === "lesson") return `/courses/${slug}/${firstLessonReq.targetId}`
    const ownerMod = modules.find((m: any) =>
      (m.lessons || []).some((l: any) => l.lesson_id === firstLessonReq.targetId)
    )
    if (ownerMod?.module_id) {
      return `/courses/${slug}/modules/${ownerMod.module_id}?lesson=${firstLessonReq.targetId}`
    }
  }

  const blockingMod =
    progression?.modules.find((m) => m.unlocked && !m.completed) ??
    progression?.modules[0] ??
    null

  if (blockingMod) {
    if (mode === "module") return `/courses/${slug}/modules/${blockingMod.moduleId}`
    const sidebarMod = modules.find((m: any) => m.module_id === blockingMod.moduleId)
    const firstLessonId = sidebarMod?.lessons?.[0]?.lesson_id
    if (firstLessonId) return `/courses/${slug}/${firstLessonId}`
  }

  const quizReq = missing.find((m) => m.type === "quiz" && m.targetId)
  if (quizReq?.targetId) {
    if (mode === "module") return `/courses/${slug}/modules/${quizReq.targetId}`
    const sidebarMod = modules.find((m: any) => m.module_id === quizReq.targetId)
    const firstLessonId = sidebarMod?.lessons?.[0]?.lesson_id
    if (firstLessonId) return `/courses/${slug}/${firstLessonId}`
  }

  return mode === "module" ? `/courses/${slug}/modules` : `/courses/${slug}/start`
}
