"use client"

import Link from "next/link"
import { CheckCircle2, Lock, PlayCircle } from "lucide-react"
import { useAuth } from "@/components/auth-provider"
import { useCourseProgression } from "@/lib/react-query/hooks/use-gamification"
import { getLessonCoverImage, type CourseModule } from "@/lib/courses-data"
import { getMediaUrl } from "@/lib/utils"

interface CourseModulesOverviewGridProps {
  slug: string
  courseId: string
  modules: CourseModule[]
}

export function CourseModulesOverviewGrid({
  slug,
  courseId,
  modules,
}: CourseModulesOverviewGridProps) {
  const { user } = useAuth()
  const { data: progression } = useCourseProgression(user?.id, courseId, Boolean(user?.id && courseId))

  if (modules.length === 0) {
    return (
      <div className="text-center py-16 bg-zinc-900/30 border border-zinc-800 rounded-2xl text-zinc-500 text-sm">
        No modules published for this course yet.
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {progression?.prerequisiteLocked && progression.prerequisiteCourse && (
        <div
          role="status"
          className="bg-amber-500/10 border border-amber-500/40 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 text-xs text-amber-200">
            <Lock className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" aria-hidden="true" />
            <span>
              Complete <strong>{progression.prerequisiteCourse.title}</strong> to unlock this course.
            </span>
          </div>
          <Link
            href={`/courses/${progression.prerequisiteCourse.slug}`}
            className="text-xs font-bold px-4 py-2 rounded-xl bg-amber-400 text-black hover:bg-amber-300 transition-colors shrink-0 self-start sm:self-center"
          >
            Go to Prerequisite
          </Link>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {modules.map((mod, idx) => {
          const coverUrl = getLessonCoverImage(slug, mod, idx)
          const moduleNum = mod.module_number || `Module ${String(mod.order_index || idx + 1).padStart(2, "0")}`
          const status = progression?.modules.find((m) => m.moduleId === mod.module_id) ?? null
          const isLocked = Boolean(status && !status.unlocked)
          const isCompleted = Boolean(status?.completed)

          return (
            <div
              key={mod.module_id || idx}
              className={`border rounded-2xl overflow-hidden transition-all duration-300 flex flex-col group ${
                isLocked
                  ? "bg-zinc-950/50 border-zinc-850/70 opacity-85"
                  : "bg-zinc-900/40 border-zinc-800/80 hover:border-zinc-700/90"
              }`}
            >
              <div className="aspect-video w-full bg-black/60 relative overflow-hidden">
                <img
                  src={getMediaUrl(coverUrl)}
                  alt={mod.title}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent pointer-events-none" />

                <span className="absolute top-3 left-3 text-xs uppercase font-bold tracking-wider px-2.5 py-1 rounded bg-[#9ACD32] text-black shadow-md font-mono">
                  {moduleNum}
                </span>

                {isLocked ? (
                  <span className="absolute top-3 right-3 inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full bg-zinc-950/90 border border-zinc-700 text-zinc-200">
                    <Lock className="w-3 h-3" aria-hidden="true" />
                    Locked
                  </span>
                ) : isCompleted ? (
                  <span className="absolute top-3 right-3 inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full bg-[#9ACD32]/20 border border-[#9ACD32]/50 text-[#9ACD32]">
                    <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                    Stage Cleared
                  </span>
                ) : null}

                <span className="absolute bottom-3 right-3 text-xs font-bold font-mono text-zinc-200 bg-black/70 px-2.5 py-1 rounded backdrop-blur-sm">
                  {mod.duration_minutes || 0}m Total
                </span>
              </div>

              <div className="p-6 flex-grow flex flex-col justify-between space-y-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-zinc-400 font-mono">
                    <span>{mod.lessons?.length || 0} Lessons Included</span>
                    {mod.is_preview && (
                      <span className="text-blue-400 font-semibold">Includes Free Preview</span>
                    )}
                  </div>
                  <h3 className="text-xl font-bold text-white group-hover:text-[#9ACD32] transition-colors">
                    {mod.title}
                  </h3>
                  {mod.description && (
                    <p className="text-xs text-zinc-400 line-clamp-2 leading-relaxed">
                      {mod.description}
                    </p>
                  )}
                  {isLocked && status?.missingRequirements[0] && (
                    <p className="text-[11px] text-amber-300 pt-1">
                      {status.missingRequirements[0].label}
                    </p>
                  )}
                </div>

                <div className="pt-2">
                  <Link
                    href={`/courses/${slug}/modules/${mod.module_id}`}
                    className={`w-full text-xs font-bold py-3 px-4 rounded-xl border transition-all duration-300 flex items-center justify-center gap-2 shadow-sm ${
                      isLocked
                        ? "border-zinc-700 bg-zinc-900 text-zinc-300 hover:bg-zinc-800"
                        : "border-[#9ACD32]/40 bg-[#9ACD32]/10 text-[#9ACD32] hover:bg-[#9ACD32] hover:text-black"
                    }`}
                  >
                    {isLocked ? (
                      <>
                        <Lock className="w-4 h-4" aria-hidden="true" />
                        <span>View Unlock Requirements</span>
                      </>
                    ) : (
                      <>
                        <span>Explore Module & Lessons</span>
                        <PlayCircle className="w-4 h-4" aria-hidden="true" />
                      </>
                    )}
                  </Link>
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
