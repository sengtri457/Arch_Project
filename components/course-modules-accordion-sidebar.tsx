"use client"

import * as React from "react"
import { useState, useEffect, useRef } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Check, ChevronDown, Lock, Play, Search } from "lucide-react"
import { MotionPreferences, SMOOTH_EASE } from "@/components/reveal"
import type { CourseModule, Lesson } from "@/lib/courses-data"
import type { ModuleProgressionStatus } from "@/lib/gamification/types"
import { cn } from "@/lib/utils"

interface CourseModulesAccordionSidebarProps {
  modules: CourseModule[]
  currentLessonId?: string | null
  currentModuleId?: string | null
  onSelectLesson: (lesson: Lesson, module: CourseModule) => void
  progressList?: { lesson_id: string; is_completed?: boolean; watched_seconds?: number }[]
  slug: string
  courseTitle?: string
  moduleProgression?: ModuleProgressionStatus[]
  onLockedModuleClick?: (status: ModuleProgressionStatus) => void
}

export function CourseModulesAccordionSidebar({
  modules,
  currentLessonId,
  currentModuleId,
  onSelectLesson,
  progressList = [],
  moduleProgression,
  onLockedModuleClick
}: CourseModulesAccordionSidebarProps) {
  const [searchQuery, setSearchQuery] = useState("")
  const [expandedModules, setExpandedModules] = useState<Record<string, boolean>>({})

  // Find active module ID from currentLessonId or currentModuleId
  useEffect(() => {
    if (!modules || modules.length === 0) return

    let activeModId: string | null = null

    if (currentLessonId) {
      for (const mod of modules) {
        if (mod.lessons?.some((l) => l.lesson_id === currentLessonId || (l as any).id === currentLessonId)) {
          activeModId = mod.module_id || String(mod.order_index)
          break
        }
      }
    }

    if (!activeModId && currentModuleId) {
      const matchedMod = modules.find(
        (m, idx) =>
          m.module_id === currentModuleId ||
          m.lesson_id === currentModuleId ||
          String(m.order_index) === currentModuleId ||
          String(idx + 1) === currentModuleId
      )
      if (matchedMod) {
        activeModId = matchedMod.module_id || String(matchedMod.order_index)
      }
    }

    // Default to expanding active module, or first module if none expanded yet
    if (activeModId) {
      setExpandedModules((prev) => ({
        ...prev,
        [activeModId!]: true
      }))
    } else if (modules[0]) {
      const firstId = modules[0].module_id || String(modules[0].order_index)
      setExpandedModules((prev) => ({
        ...prev,
        [firstId]: true
      }))
    }
  }, [currentLessonId, currentModuleId, modules])

  // Keep the current lesson in view when the list has its own scrollbar
  const listRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const timer = setTimeout(() => {
      const list = listRef.current
      const row = list?.querySelector<HTMLElement>("[data-current]")
      if (!list || !row || list.scrollHeight <= list.clientHeight) return
      const offset = row.getBoundingClientRect().top - list.getBoundingClientRect().top
      if (offset < 0 || offset > list.clientHeight - row.offsetHeight) {
        list.scrollTo({ top: list.scrollTop + offset - list.clientHeight / 3, behavior: "smooth" })
      }
    }, 400)
    return () => clearTimeout(timer)
  }, [currentLessonId])

  const toggleModule = (modId: string) => {
    setExpandedModules((prev) => ({
      ...prev,
      [modId]: !prev[modId]
    }))
  }

  // Filter modules/lessons by searchQuery
  const filteredModules = modules.map((mod) => {
    if (!searchQuery.trim()) return mod
    const q = searchQuery.toLowerCase()

    const titleMatches = mod.title.toLowerCase().includes(q) || mod.module_number.toLowerCase().includes(q)
    const matchingLessons = (mod.lessons || []).filter((l) => l.title.toLowerCase().includes(q))

    if (titleMatches || matchingLessons.length > 0) {
      return {
        ...mod,
        lessons: titleMatches ? mod.lessons : matchingLessons
      }
    }
    return null
  }).filter(Boolean) as CourseModule[]

  const isLessonDone = (lesson: Lesson) =>
    progressList.some((p) => (p.lesson_id === lesson.lesson_id || (lesson as any).id === p.lesson_id) && p.is_completed)

  const allLessons = modules.flatMap((mod) => mod.lessons || [])
  const doneCount = allLessons.filter(isLessonDone).length

  return (
    <MotionPreferences>
      <section
        aria-labelledby="course-content-title"
        className="flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-zinc-950/70 lg:sticky lg:top-28 lg:max-h-[calc(100vh-8rem)]"
      >
        <header className="space-y-4 border-b border-white/10 p-5">
          <div>
            <div className="flex items-baseline justify-between gap-3">
              <h2 id="course-content-title" className="text-base font-semibold text-white">
                Course content
              </h2>
              <span className="text-xs tabular-nums text-zinc-400">
                {doneCount} of {allLessons.length} done
              </span>
            </div>
            <ProgressBar value={allLessons.length > 0 ? doneCount / allLessons.length : 0} className="mt-3" />
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-zinc-500" aria-hidden="true" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Search lessons"
              placeholder="Search lessons"
              className="h-11 w-full rounded-xl border border-transparent bg-white/5 pl-10 pr-4 text-sm text-white placeholder:text-zinc-500 transition-colors focus:border-primary/60 focus:outline-none"
            />
          </div>
        </header>

        <div ref={listRef} className="divide-y divide-white/10 lg:min-h-0 [scrollbar-color:rgb(255_255_255/0.2)_transparent] [scrollbar-width:thin] lg:overflow-y-auto lg:overscroll-contain">
          {filteredModules.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-zinc-400">No lessons match your search.</p>
          ) : (
            filteredModules.map((mod, idx) => {
              const modId = mod.module_id || String(mod.order_index || idx + 1)
              const isExpanded = Boolean(expandedModules[modId] || searchQuery.trim().length > 0)
              const lessons = mod.lessons || []
              // Count from the full module, so a search does not change the progress
              const moduleLessons = modules.find((m) => m === mod || (m.module_id && m.module_id === mod.module_id))?.lessons || lessons
              const completedCount = moduleLessons.filter(isLessonDone).length
              const isFullyCompleted = moduleLessons.length > 0 && completedCount === moduleLessons.length
              const progStatus = moduleProgression?.find((p) => p.moduleId === mod.module_id)
              const isModuleLocked = Boolean(progStatus && !progStatus.unlocked)
              const panelId = `module-panel-${modId}`

              return (
                <div key={modId}>
                  <button
                    type="button"
                    onClick={() => toggleModule(modId)}
                    aria-expanded={isExpanded}
                    aria-controls={panelId}
                    className="group flex w-full cursor-pointer items-center gap-3.5 px-5 py-4 text-left transition-colors hover:bg-white/[0.03] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
                  >
                    <span
                      className={cn(
                        "flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold transition-colors",
                        isFullyCompleted ? "bg-primary text-black" : "bg-white/[0.07] text-zinc-300"
                      )}
                    >
                      {isModuleLocked ? (
                        <Lock className="size-3.5" aria-hidden="true" />
                      ) : isFullyCompleted ? (
                        <Check className="size-4" aria-hidden="true" />
                      ) : (
                        mod.order_index || idx + 1
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={cn("block break-words text-sm font-semibold leading-snug", isModuleLocked ? "text-zinc-400" : "text-white")}>
                        {mod.title}
                      </span>
                      <span className="mt-0.5 block text-xs text-zinc-400">
                        {isModuleLocked ? "Locked" : `${completedCount} of ${moduleLessons.length} lessons`}
                      </span>
                    </span>
                    <ChevronDown
                      className={cn("size-4 shrink-0 text-zinc-500 transition-transform duration-300 group-hover:text-white motion-reduce:transition-none", isExpanded && "rotate-180")}
                      aria-hidden="true"
                    />
                  </button>

                  <AnimatePresence initial={false}>
                    {isExpanded && (
                      <motion.div
                        id={panelId}
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1, transition: { duration: 0.35, ease: SMOOTH_EASE } }}
                        exit={{ height: 0, opacity: 0, transition: { duration: 0.22, ease: SMOOTH_EASE } }}
                        className="overflow-hidden"
                      >
                        {isModuleLocked && progStatus && progStatus.missingRequirements.length > 0 && (
                          <div className="mx-5 mb-2 rounded-xl bg-white/5 p-3.5 text-xs leading-relaxed text-zinc-300">
                            <p className="font-semibold text-white">To unlock this chapter</p>
                            <ul className="mt-1 space-y-1">
                              {progStatus.missingRequirements.map((req, rIdx) => (
                                <li key={`${req.type}-${rIdx}`}>{req.label}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {lessons.length === 0 ? (
                          <p className="px-5 pb-5 text-sm text-zinc-400">No lessons in this module yet.</p>
                        ) : (
                          <ul className="pb-3">
                            {lessons.map((lesson, lIdx) => {
                              const isSelected =
                                currentLessonId === lesson.lesson_id ||
                                currentLessonId === (lesson as any).id ||
                                (lIdx === 0 && !currentLessonId && modId === currentModuleId)
                              const progress = progressList.find(
                                (p) => p.lesson_id === lesson.lesson_id || (lesson as any).id === p.lesson_id
                              )
                              const isCompleted = Boolean(progress?.is_completed)
                              const watchedSecs = progress?.watched_seconds || 0
                              const minutes =
                                lesson.duration_minutes || Math.floor(((lesson as any).duration || 0) / 60)
                              const isLessonLocked = isModuleLocked && !lesson.is_preview
                              const note = [
                                isSelected && "Now watching",
                                minutes > 0 && `${minutes} min`,
                                lesson.is_preview && "Free preview",
                              ].filter(Boolean)

                              return (
                                <motion.li
                                  key={lesson.lesson_id || lIdx}
                                  initial={{ opacity: 0, y: 8 }}
                                  animate={{ opacity: 1, y: 0 }}
                                  transition={{ duration: 0.3, delay: Math.min(lIdx, 8) * 0.035, ease: SMOOTH_EASE }}
                                >
                                  <button
                                    type="button"
                                    data-current={isSelected || undefined}
                                    aria-current={isSelected ? "true" : undefined}
                                    onClick={() => {
                                      if (isLessonLocked && progStatus) {
                                        onLockedModuleClick?.(progStatus)
                                        return
                                      }
                                      onSelectLesson(lesson, mod)
                                    }}
                                    title={
                                      isLessonLocked && progStatus?.missingRequirements[0]
                                        ? progStatus.missingRequirements[0].label
                                        : undefined
                                    }
                                    className={cn(
                                      "group/lesson relative flex w-full items-center gap-3.5 px-5 py-3 text-left transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary",
                                      isLessonLocked ? "cursor-not-allowed" : "cursor-pointer",
                                      isSelected ? "bg-primary/10" : !isLessonLocked && "hover:bg-white/[0.04]"
                                    )}
                                  >
                                    {isSelected && (
                                      <motion.span
                                        aria-hidden="true"
                                        initial={{ scaleY: 0 }}
                                        animate={{ scaleY: 1 }}
                                        transition={{ duration: 0.35, ease: SMOOTH_EASE }}
                                        className="absolute inset-y-0 left-0 w-[3px] bg-primary"
                                      />
                                    )}
                                    <span className="flex w-8 shrink-0 justify-center">
                                      {isLessonLocked ? (
                                        <Lock className="size-4 text-zinc-500" aria-label="Locked" />
                                      ) : isCompleted ? (
                                        <motion.span
                                          key="done"
                                          initial={{ scale: 0.5 }}
                                          animate={{ scale: 1 }}
                                          transition={{ type: "spring", stiffness: 380, damping: 18 }}
                                          className="flex size-5 items-center justify-center rounded-full bg-primary text-black"
                                        >
                                          <Check className="size-3.5" strokeWidth={3} aria-label="Completed" />
                                        </motion.span>
                                      ) : isSelected ? (
                                        <Play className="size-4 fill-current text-primary" aria-hidden="true" />
                                      ) : (
                                        <span
                                          aria-hidden="true"
                                          className={cn(
                                            "size-4 rounded-full border-2 transition-colors",
                                            watchedSecs > 0 ? "border-primary/70" : "border-zinc-600 group-hover/lesson:border-zinc-400"
                                          )}
                                        />
                                      )}
                                    </span>
                                    <span className="min-w-0 flex-1">
                                      <span
                                        className={cn(
                                          "block break-words text-sm leading-snug transition-colors",
                                          isLessonLocked
                                            ? "text-zinc-500"
                                            : isSelected
                                              ? "font-semibold text-white"
                                              : "text-zinc-300 group-hover/lesson:text-white"
                                        )}
                                      >
                                        {lesson.title}
                                      </span>
                                      {note.length > 0 && (
                                        <span className={cn("mt-0.5 block text-xs", isSelected ? "text-primary" : "text-zinc-400")}>
                                          {note.join(", ")}
                                        </span>
                                      )}
                                      {watchedSecs > 0 && !isCompleted && (
                                        <ProgressBar
                                          value={watchedSecs / Math.max(1, (minutes || 2) * 60)}
                                          className="mt-2 max-w-40"
                                        />
                                      )}
                                    </span>
                                  </button>
                                </motion.li>
                              )
                            })}
                          </ul>
                        )}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              )
            })
          )}
        </div>
      </section>
    </MotionPreferences>
  )
}

function ProgressBar({ value, className }: { value: number; className?: string }) {
  return (
    <span aria-hidden="true" className={cn("block h-1 overflow-hidden rounded-full bg-white/10", className)}>
      <motion.span
        className="block h-full origin-left rounded-full bg-primary"
        initial={{ scaleX: 0 }}
        animate={{ scaleX: Math.min(1, Math.max(0, value)) }}
        transition={{ duration: 0.7, ease: SMOOTH_EASE }}
      />
    </span>
  )
}
