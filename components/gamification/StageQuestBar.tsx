"use client"

import { Check } from "lucide-react"
import { cn } from "@/lib/utils"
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

  const items = [
    { label: `Lessons ${moduleStatus.completedLessonCount}/${moduleStatus.lessonCount}`, done: lessonsDone },
    ...(moduleStatus.exerciseCount > 0
      ? [{ label: `Exercises ${moduleStatus.submittedExerciseCount}/${moduleStatus.exerciseCount}`, done: exercisesDone }]
      : []),
    ...(moduleStatus.hasPublishedQuiz
      ? [{ label: moduleStatus.quizPassed ? "Quiz passed" : "Quiz to do", done: moduleStatus.quizPassed }]
      : []),
  ]

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-1 text-sm">
      <p className="font-semibold text-white">{moduleStatus.completed ? "Chapter complete" : "Chapter progress"}</p>
      <ul className="flex flex-wrap items-center gap-x-5 gap-y-2">
        {items.map((item) => (
          <li key={item.label} className={cn("flex items-center gap-2 transition-colors", item.done ? "text-primary" : "text-zinc-300")}>
            {item.done ? (
              <Check className="size-4" aria-hidden="true" />
            ) : (
              <span aria-hidden="true" className="size-3.5 rounded-full border-2 border-zinc-600" />
            )}
            {item.label}
            <span className="sr-only">{item.done ? "(done)" : "(not done)"}</span>
          </li>
        ))}
      </ul>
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
