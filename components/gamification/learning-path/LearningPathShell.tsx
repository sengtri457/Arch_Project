"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { ArrowLeft, ArrowUp, Award, Lock, Target } from "lucide-react"
import { MotionPreferences } from "@/components/reveal"
import { useAuth } from "@/components/auth-provider"
import {
  useClassroomAccess,
  useClassroomProgress,
} from "@/lib/react-query/hooks/use-classroom"
import { useEnrolledCourses } from "@/lib/react-query/hooks/use-dashboard"
import {
  useCourseProgression,
  useGamificationSummary,
} from "@/lib/react-query/hooks/use-gamification"
import {
  buildDailyAndStageQuests,
  buildLearningPathUnits,
} from "@/lib/gamification/learning-path"
import { LootVault } from "@/components/play/skill-tree"
import type { CourseModule } from "@/lib/courses-data"
import type { CourseShowcaseProject } from "@/lib/courses/showcase"
import {
  LearningPathLeftRail,
  LearningPathMobileBottomNav,
} from "./LearningPathLeftRail"
import { LearningPathCanvas } from "./LearningPathCanvas"
import {
  LearningPathCompactStatsStrip,
  LearningPathRightRail,
  type SwitcherCourseItem,
} from "./LearningPathRightRail"

export interface LearningPathCourseSummary {
  course_id: string
  slug: string
  title: string
  description?: string | null
  category?: string | null
  difficulty?: string | null
  instructor?: string | null
  price?: number | null
  showcase_projects?: CourseShowcaseProject[]
}

export interface LearningPathShellProps {
  course: LearningPathCourseSummary
  modules: CourseModule[]
}

export function LearningPathShell({ course, modules }: LearningPathShellProps) {
  const { user, profile } = useAuth()
  const userId = user?.id
  const isAuthenticated = Boolean(userId)
  const isAdmin = profile?.role === "admin"
  const isStaffOrAdmin = profile?.role === "admin" || profile?.role === "instructor"

  const { data: hasAccessRaw } = useClassroomAccess(userId, course.course_id)
  const hasAccess = Boolean(hasAccessRaw || isStaffOrAdmin)

  const { data: progression } = useCourseProgression(
    userId,
    course.course_id,
    Boolean(userId && course.course_id)
  )
  const { data: progressRows = [] } = useClassroomProgress(userId, course.course_id)
  const {
    data: gamificationSummary,
    isLoading: loadingGamification,
    error: gamificationError,
    refetch: refetchGamification,
  } = useGamificationSummary(userId)
  const { data: enrolledRaw = [] } = useEnrolledCourses(userId)

  const [showScrollTop, setShowScrollTop] = useState(false)

  useEffect(() => {
    const handleScroll = () => {
      setShowScrollTop(window.scrollY > 360)
    }
    window.addEventListener("scroll", handleScroll, { passive: true })
    handleScroll()
    return () => window.removeEventListener("scroll", handleScroll)
  }, [])

  const completedLessonIds = useMemo(() => {
    const ids = new Set<string>()
    for (const row of progressRows) {
      if (row.is_completed && row.lesson_id) ids.add(row.lesson_id)
    }
    return ids
  }, [progressRows])

  const pathModel = useMemo(
    () =>
      buildLearningPathUnits({
        slug: course.slug,
        modules,
        progression,
        completedLessonIds,
        hasAccess,
        isAuthenticated,
        isStaffOrAdmin,
      }),
    [
      course.slug,
      modules,
      progression,
      completedLessonIds,
      hasAccess,
      isAuthenticated,
      isStaffOrAdmin,
    ]
  )

  const quests = useMemo(
    () => buildDailyAndStageQuests(gamificationSummary, progression, pathModel),
    [gamificationSummary, progression, pathModel]
  )

  const enrolledCourses = useMemo<SwitcherCourseItem[]>(
    () =>
      enrolledRaw
        .map((c: any) => ({
          id: String(c.course_id || c.id || ""),
          slug: String(c.slug || c.id || ""),
          title: String(c.title || "Course"),
        }))
        .filter((c) => Boolean(c.slug)),
    [enrolledRaw]
  )

  const scrollToActiveNode = () => {
    const el = document.getElementById("active-path-node")
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" })
    }
  }

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: "smooth" })
  }

  const displayName = isAuthenticated
    ? profile?.full_name || user?.email?.split("@")[0] || "Student"
    : "Guest"

  return (
    <div id="learning-path-top" className="min-h-screen w-full flex bg-[#060010]">
      <LearningPathLeftRail
        slug={course.slug}
        isAuthenticated={isAuthenticated}
        isAdmin={isAdmin}
        displayName={displayName}
        avatarUrl={profile?.avatar_url}
      />

      <div className="flex-1 min-w-0 flex flex-col relative">
        <header className="sticky top-0 z-20 border-b border-white/10 bg-[#060010]/90 backdrop-blur-md">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 h-[72px] flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <Link
                href={`/courses/${course.slug}`}
                aria-label="Back to course details"
                className="inline-flex items-center justify-center size-11 -ml-2 rounded-full text-zinc-300 hover:bg-white/5 hover:text-white transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9ACD32]"
              >
                <ArrowLeft className="size-5" aria-hidden="true" />
              </Link>
              <div className="min-w-0">
                <h1 className="text-base sm:text-lg font-semibold text-white truncate">
                  {course.title}
                </h1>
                <p className="text-sm tabular-nums text-zinc-400 truncate">
                  {pathModel.completedStagesCount} of {pathModel.totalStagesCount} stages done
                </p>
              </div>
            </div>

            {pathModel.activeNodeId && (
              <button
                type="button"
                onClick={scrollToActiveNode}
                className="inline-flex items-center gap-2 min-h-11 px-4 rounded-xl bg-[#9ACD32] text-[#0A0E04] text-sm font-semibold hover:bg-[#aede46] transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9ACD32]"
              >
                <Target className="size-4" aria-hidden="true" />
                <span className="hidden sm:inline">Find my lesson</span>
                <span className="sm:hidden">My lesson</span>
              </button>
            )}
          </div>
          <div
            role="progressbar"
            aria-label="Course progress"
            aria-valuenow={pathModel.overallProgressPct}
            aria-valuemin={0}
            aria-valuemax={100}
            className="absolute inset-x-0 -bottom-px h-0.5"
          >
            <div
              className="h-full origin-left bg-[#9ACD32] transition-transform duration-700 ease-out motion-reduce:transition-none"
              style={{ transform: `scaleX(${pathModel.overallProgressPct / 100})` }}
            />
          </div>
        </header>

        <div className="relative z-10 flex-1 max-w-3xl w-full mx-auto px-4 sm:px-6 pt-6 xl:pt-8 space-y-6">
          <LearningPathCompactStatsStrip
            slug={course.slug}
            enrolledCourses={enrolledCourses}
            isAuthenticated={isAuthenticated}
            hasAccess={hasAccess}
            summary={gamificationSummary}
            isLoadingSummary={loadingGamification}
            summaryError={gamificationError as Error | null}
            onRetrySummary={() => {
              void refetchGamification()
            }}
            quests={quests}
            showcaseProjects={course.showcase_projects}
          />

          {progression?.prerequisiteLocked && progression.prerequisiteCourse && !isStaffOrAdmin && (
            <div
              role="status"
              className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-2.5 text-sm text-amber-100 leading-relaxed">
                <Lock className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" aria-hidden="true" />
                <span>
                  Complete <strong>{progression.prerequisiteCourse.title}</strong> to unlock this course.
                </span>
              </div>
              <Link
                href={`/courses/${progression.prerequisiteCourse.slug}`}
                className="inline-flex items-center justify-center min-h-11 px-4 py-2 rounded-xl text-sm font-semibold bg-amber-400 text-black hover:bg-amber-300 transition-colors shrink-0 cursor-pointer"
              >
                Go to that course
              </Link>
            </div>
          )}

          {progression?.courseCompleted && (
            <div className="rounded-2xl border border-[#9ACD32]/45 bg-[#9ACD32]/12 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 text-sm text-[#e7f8c3] leading-relaxed">
                <Award className="w-4 h-4 shrink-0 mt-0.5 text-[#9ACD32]" aria-hidden="true" />
                <span>
                  Course completed. You finished every stage in <strong>{course.title}</strong>.
                </span>
              </div>
              <Link
                href="/dashboard"
                className="inline-flex items-center justify-center min-h-11 px-4 py-2 rounded-xl text-sm font-semibold bg-[#9ACD32] text-[#0A0E04] hover:bg-[#a6d93f] transition-colors shrink-0 cursor-pointer"
              >
                View certificate
              </Link>
            </div>
          )}

          <MotionPreferences>
          <LearningPathCanvas
            slug={course.slug}
            units={pathModel.units}
            hasAccess={hasAccess}
            studentProfile={{
              isAuthenticated,
              displayName,
              avatarUrl: profile?.avatar_url,
            }}
            courseCompleted={Boolean(progression?.courseCompleted)}
          />
          </MotionPreferences>
          <LootVault courseId={course.course_id} enabled={hasAccess} />
        </div>
      </div>

      <LearningPathRightRail
        slug={course.slug}
        enrolledCourses={enrolledCourses}
        isAuthenticated={isAuthenticated}
        hasAccess={hasAccess}
        summary={gamificationSummary}
        isLoadingSummary={loadingGamification}
        summaryError={gamificationError as Error | null}
        onRetrySummary={() => {
          void refetchGamification()
        }}
        quests={quests}
        showcaseProjects={course.showcase_projects}
      />

      <LearningPathMobileBottomNav
        slug={course.slug}
        isAuthenticated={isAuthenticated}
        isAdmin={isAdmin}
      />

      {showScrollTop && (
        <button
          type="button"
          onClick={scrollToTop}
          aria-label="Scroll to top"
          className="fixed bottom-20 lg:bottom-6 right-5 xl:right-[364px] z-30 inline-flex items-center justify-center size-11 rounded-full border border-white/15 bg-[#151021] text-white shadow-lg hover:border-white/40 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9ACD32]"
        >
          <ArrowUp className="w-5 h-5" aria-hidden="true" />
        </button>
      )}
    </div>
  )
}
