"use client"

import { useState, useRef, useEffect } from "react"
import Link from "next/link"
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Flame,
  GraduationCap,
  Images,
  Zap,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { CourseShowcaseLightbox } from "@/components/course-showcase-lightbox"
import { getShowcaseAllImages, type CourseShowcaseProject } from "@/lib/courses/showcase"
import type { GamificationSummary } from "@/lib/gamification/types"
import type { DailyStageQuest } from "@/lib/gamification/learning-path"
import { getMediaUrl } from "@/lib/utils"

export interface SwitcherCourseItem {
  id: string
  slug: string
  title: string
}

export interface LearningPathRightRailProps {
  slug: string
  enrolledCourses: SwitcherCourseItem[]
  isAuthenticated: boolean
  hasAccess: boolean
  summary: GamificationSummary | undefined
  isLoadingSummary: boolean
  summaryError: Error | null
  onRetrySummary: () => void
  quests: DailyStageQuest[]
  showcaseProjects?: CourseShowcaseProject[]
}

const FOOTER_LINKS = [
  { label: "About", href: "/about" },
  { label: "Projects", href: "/projects" },
  { label: "Student work", href: "/student-work" },
  { label: "Pricing", href: "/pricing" },
  { label: "Privacy", href: "/privacy" },
  { label: "Terms", href: "/terms" },
]

function StatusStrip({
  slug,
  enrolledCourses,
  summary,
  isAuthenticated,
}: {
  slug: string
  enrolledCourses: SwitcherCourseItem[]
  summary: GamificationSummary | undefined
  isAuthenticated: boolean
}) {
  const [switcherOpen, setSwitcherOpen] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!switcherOpen) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSwitcherOpen(false)
    }
    const handlePointerDown = (event: PointerEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setSwitcherOpen(false)
      }
    }
    document.addEventListener("keydown", handleKeyDown)
    document.addEventListener("pointerdown", handlePointerDown)
    return () => {
      document.removeEventListener("keydown", handleKeyDown)
      document.removeEventListener("pointerdown", handlePointerDown)
    }
  }, [switcherOpen])

  const streakCount = summary?.streak.currentStreak ?? 0
  const activeToday = Boolean(summary?.streak.activeToday)
  const totalXp = summary?.rank.totalXp ?? 0

  return (
    <div className="flex min-w-0 grow items-center justify-between gap-4 xl:grow-0">
      <div className="relative min-w-0" ref={dropdownRef}>
        <button
          type="button"
          onClick={() => setSwitcherOpen((prev) => !prev)}
          aria-expanded={switcherOpen}
          aria-haspopup="menu"
          className="inline-flex items-center max-w-full gap-2 min-h-11 px-3 rounded-xl border border-white/15 text-sm font-medium text-white hover:border-white/30 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9ACD32]"
        >
          <span className="truncate">Courses</span>
          <ChevronDown className="size-4 text-zinc-400 shrink-0" aria-hidden="true" />
        </button>

        {switcherOpen && (
          <div
            role="menu"
            className="absolute left-0 top-[calc(100%+8px)] w-64 rounded-2xl border border-white/15 bg-[#151021] p-2 shadow-2xl z-40 space-y-1"
          >
            {isAuthenticated && enrolledCourses.length > 0 && (
              <>
                <p className="px-3 py-1 text-sm text-zinc-400">
                  Your courses
                </p>
                {enrolledCourses.map((course) => {
                  const isCurrent = course.slug === slug
                  return (
                    <Link
                      key={course.id}
                      href={`/courses/${course.slug}/modules`}
                      role="menuitem"
                      onClick={() => setSwitcherOpen(false)}
                      className={`flex items-center justify-between gap-2 min-h-11 px-3 py-2 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                        isCurrent
                          ? "bg-[#9ACD32]/15 text-[#9ACD32]"
                          : "text-zinc-200 hover:bg-zinc-900"
                      }`}
                    >
                      <span className="truncate">{course.title}</span>
                      {isCurrent && (
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      )}
                    </Link>
                  )
                })}
                <div className="my-1 border-t border-zinc-800/80" />
              </>
            )}
            <Link
              href="/courses"
              role="menuitem"
              onClick={() => setSwitcherOpen(false)}
              className="flex items-center gap-2 min-h-11 px-3 py-2 rounded-xl text-sm font-medium text-zinc-300 hover:bg-zinc-900 hover:text-white transition-colors cursor-pointer"
            >
              <GraduationCap className="w-4 h-4 text-[#9ACD32]" aria-hidden="true" />
              <span>Browse all courses</span>
            </Link>
          </div>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-4 text-sm font-medium tabular-nums text-white">
        <span title="Days in a row you have studied" className="inline-flex items-center gap-1.5">
          <Flame className={`size-4 ${activeToday ? "text-amber-400" : "text-zinc-500"}`} aria-hidden="true" />
          {streakCount} {streakCount === 1 ? "day" : "days"}
        </span>
        <span title="Total experience points" className="inline-flex items-center gap-1.5">
          <Zap className="size-4 text-[#9ACD32]" aria-hidden="true" />
          {totalXp} XP
        </span>
      </div>
    </div>
  )
}

function CareerRankWidget({
  slug,
  isAuthenticated,
  hasAccess,
  summary,
  isLoadingSummary,
  summaryError,
  onRetrySummary,
}: Pick<
  LearningPathRightRailProps,
  | "slug"
  | "isAuthenticated"
  | "hasAccess"
  | "summary"
  | "isLoadingSummary"
  | "summaryError"
  | "onRetrySummary"
>) {
  if (!isAuthenticated) {
    return (
      <section>
        <h3 className="text-lg font-semibold text-white">Save your progress</h3>
        <p className="mt-1 text-sm leading-relaxed text-zinc-400">
          Sign in to keep your XP, study streak and finished lessons.
        </p>
        <Link
          href={`/login?next=/courses/${slug}/modules`}
          className="mt-4 flex min-h-11 w-full items-center justify-center rounded-xl bg-[#9ACD32] px-4 text-sm font-semibold text-[#0A0E04] transition-colors hover:bg-[#aede46] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          Sign in
        </Link>
      </section>
    )
  }

  if (isLoadingSummary) {
    return (
      <section role="status" aria-label="Loading your rank" className="animate-pulse space-y-4 motion-reduce:animate-none">
        <div className="h-4 w-20 bg-white/5" />
        <div className="h-7 w-36 bg-white/10" />
        <div className="h-1.5 w-full rounded-full bg-white/10" />
      </section>
    )
  }

  if (summaryError) {
    return (
      <section className="space-y-3">
        <p className="text-sm text-red-200">Your rank did not load.</p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onRetrySummary}
          className="border-zinc-700 text-zinc-200 hover:bg-zinc-800 cursor-pointer min-h-11"
        >
          Try again
        </Button>
      </section>
    )
  }

  const rank = summary?.rank
  const progressPct = rank?.progressPct ?? 0

  return (
    <section aria-label="Career rank">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm text-zinc-400">Your rank</h3>
        <Link
          href="/dashboard"
          className="text-sm font-medium text-zinc-200 underline-offset-4 transition-colors hover:text-[#9ACD32] hover:underline"
        >
          View stats
        </Link>
      </div>

      <p className="mt-1 text-2xl font-semibold tracking-tight text-white">{rank?.current.title || "Apprentice"}</p>

      <ProgressBar label="Progress to next rank" value={progressPct} className="mt-4" />
      <p className="mt-2 text-sm tabular-nums text-zinc-400">
        {rank?.next ? `${rank.xpToNext} XP to ${rank.next.title}` : "You reached the top rank"}
      </p>

      {!hasAccess && (
        <Link
          href={`/courses/${slug}`}
          className="mt-5 flex min-h-11 w-full items-center justify-center rounded-xl border border-[#9ACD32]/50 px-4 text-sm font-semibold text-[#9ACD32] transition-colors hover:bg-[#9ACD32] hover:text-[#0A0E04]"
        >
          Enroll to unlock every stage
        </Link>
      )}
    </section>
  )
}

function ProgressBar({ label, value, className = "" }: { label: string; value: number; className?: string }) {
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={100}
      className={`h-1.5 w-full overflow-hidden rounded-full bg-white/10 ${className}`}
    >
      <div
        className="h-full origin-left rounded-full bg-[#9ACD32] transition-transform duration-700 ease-out motion-reduce:transition-none"
        style={{ transform: `scaleX(${value / 100})` }}
      />
    </div>
  )
}

function QuestsCard({ quests }: { quests: DailyStageQuest[] }) {
  return (
    <section aria-label="Goals">
      <h3 className="text-lg font-semibold text-white">Goals</h3>
      <ul className="mt-4 space-y-5">
        {quests.map((quest) => (
          <li key={quest.id}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <p className="text-zinc-200">{quest.title}</p>
              {quest.completed ? (
                <span className="inline-flex shrink-0 items-center gap-1 self-center text-[#9ACD32]">
                  <CheckCircle2 className="size-4" aria-hidden="true" />
                  Done
                </span>
              ) : (
                <span className="shrink-0 tabular-nums text-zinc-400">{quest.unitLabel}</span>
              )}
            </div>
            <ProgressBar label={quest.title} value={quest.progressPct} className="mt-2" />
          </li>
        ))}
      </ul>
    </section>
  )
}

function FinalGoalCard({
  projects,
}: {
  projects: CourseShowcaseProject[]
}) {
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null)
  if (!projects.length) return null

  const lead = projects[0]
  const imageCount = getShowcaseAllImages(lead).length

  return (
    <section aria-label="What you will make">
      <h3 className="text-lg font-semibold text-white">What you will make</h3>
      <button
        type="button"
        onClick={() => setLightboxIndex(0)}
        className="group mt-4 w-full cursor-pointer text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#9ACD32]"
      >
        <span className="block aspect-video overflow-hidden rounded-2xl bg-[#171223]">
          <img
            src={getMediaUrl(lead.cover_image)}
            alt=""
            loading="lazy"
            className="size-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04] motion-reduce:transition-none"
          />
        </span>
        <span className="mt-3 line-clamp-2 text-sm font-medium leading-snug text-white transition-colors group-hover:text-[#9ACD32]">
          {lead.title}
        </span>
        <span className="mt-1 flex items-center gap-1.5 text-sm text-zinc-400">
          {(imageCount > 1 || projects.length > 1) && <Images className="size-4" aria-hidden="true" />}
          {projects.length > 1
            ? `See all ${projects.length} projects`
            : imageCount > 1
            ? `See ${imageCount} images`
            : lead.category}
        </span>
      </button>

      <CourseShowcaseLightbox
        projects={projects}
        initialProjectIndex={lightboxIndex}
        onClose={() => setLightboxIndex(null)}
      />
    </section>
  )
}

export function LearningPathRightRail(props: LearningPathRightRailProps) {
  return (
    <aside
      aria-label="Progress and quests"
      className="hidden xl:flex flex-col gap-8 w-[340px] shrink-0 sticky top-0 h-screen overflow-y-auto px-6 py-6 border-l border-white/10 bg-[#090612] z-20"
    >
      <StatusStrip
        slug={props.slug}
        enrolledCourses={props.enrolledCourses}
        summary={props.summary}
        isAuthenticated={props.isAuthenticated}
      />

      <CareerRankWidget
        slug={props.slug}
        isAuthenticated={props.isAuthenticated}
        hasAccess={props.hasAccess}
        summary={props.summary}
        isLoadingSummary={props.isLoadingSummary}
        summaryError={props.summaryError}
        onRetrySummary={props.onRetrySummary}
      />

      <QuestsCard quests={props.quests} />

      {props.showcaseProjects && props.showcaseProjects.length > 0 && (
        <FinalGoalCard projects={props.showcaseProjects} />
      )}

      <footer className="mt-auto pt-5 border-t border-white/10">
        <ul className="flex flex-wrap gap-x-4 gap-y-2 text-sm text-zinc-400">
          {FOOTER_LINKS.map((link) => (
            <li key={link.href}>
              <Link
                href={link.href}
                className="hover:text-white transition-colors"
              >
                {link.label}
              </Link>
            </li>
          ))}
        </ul>
      </footer>
    </aside>
  )
}

export function LearningPathCompactStatsStrip(props: LearningPathRightRailProps) {
  const [expanded, setExpanded] = useState(false)

  return (
    <div className="xl:hidden rounded-2xl border border-white/10 bg-[#0e0a18] p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <StatusStrip
          slug={props.slug}
          enrolledCourses={props.enrolledCourses}
          summary={props.summary}
          isAuthenticated={props.isAuthenticated}
        />

        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          className="inline-flex items-center gap-1.5 min-h-11 px-2 text-sm font-medium text-zinc-200 hover:text-white transition-colors cursor-pointer"
        >
          <span>{expanded ? "Hide goals" : "Rank and goals"}</span>
          {expanded ? (
            <ChevronUp className="w-4 h-4" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-4 h-4" aria-hidden="true" />
          )}
        </button>
      </div>

      {expanded && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 pt-5 border-t border-white/10">
          <CareerRankWidget
            slug={props.slug}
            isAuthenticated={props.isAuthenticated}
            hasAccess={props.hasAccess}
            summary={props.summary}
            isLoadingSummary={props.isLoadingSummary}
            summaryError={props.summaryError}
            onRetrySummary={props.onRetrySummary}
          />
          <QuestsCard quests={props.quests} />
          {props.showcaseProjects && props.showcaseProjects.length > 0 && (
            <div className="md:col-span-2">
              <FinalGoalCard projects={props.showcaseProjects} />
            </div>
          )}
        </div>
      )}
    </div>
  )
}
