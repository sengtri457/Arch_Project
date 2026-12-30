"use client"

import { useState, useRef, useEffect } from "react"
import Link from "next/link"
import {
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Flame,
  GraduationCap,
  Images,
  Target,
  Trophy,
  Zap,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { CourseShowcaseLightbox } from "@/components/course-showcase-lightbox"
import { getShowcaseAllImages, type CourseShowcaseProject } from "@/lib/courses/showcase"
import { CAREER_RANKS } from "@/lib/gamification/ranks"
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
  courseTitle: string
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
  { label: "Student Work", href: "/student-work" },
  { label: "Pricing", href: "/pricing" },
  { label: "Privacy", href: "/privacy" },
  { label: "Terms", href: "/terms" },
]

function getRankTierNumber(rankId: string | undefined): number {
  if (!rankId) return 1
  const idx = CAREER_RANKS.findIndex((r) => r.id === rankId)
  return idx >= 0 ? idx + 1 : 1
}

function getQuestIcon(icon: DailyStageQuest["icon"]) {
  if (icon === "xp") return Zap
  if (icon === "lessons") return Target
  return Trophy
}

function StatusStrip({
  slug,
  courseTitle,
  enrolledCourses,
  summary,
  isAuthenticated,
}: {
  slug: string
  courseTitle: string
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
  const rankTier = getRankTierNumber(summary?.rank.current.id)
  const shortCourseLabel = courseTitle.split(" ")[0] || "Course"

  return (
    <div className="flex items-center justify-between gap-2">
      <div className="relative" ref={dropdownRef}>
        <button
          type="button"
          onClick={() => setSwitcherOpen((prev) => !prev)}
          aria-expanded={switcherOpen}
          aria-haspopup="menu"
          aria-label="Switch course"
          className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-1.5 rounded-xl border border-zinc-800 bg-zinc-900/80 text-xs font-bold text-white hover:border-zinc-700 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9ACD32]"
        >
          <GraduationCap className="w-4 h-4 text-[#9ACD32] shrink-0" aria-hidden="true" />
          <span className="max-w-[78px] truncate">{shortCourseLabel}</span>
          <ChevronDown className="w-3.5 h-3.5 text-zinc-400 shrink-0" aria-hidden="true" />
        </button>

        {switcherOpen && (
          <div
            role="menu"
            className="absolute left-0 top-[calc(100%+8px)] w-64 rounded-2xl border border-zinc-800 bg-[#100D1B] p-2 shadow-2xl z-40 space-y-1"
          >
            {isAuthenticated && enrolledCourses.length > 0 && (
              <>
                <p className="px-2.5 pt-1 pb-1 text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                  Enrolled Courses
                </p>
                {enrolledCourses.map((course) => {
                  const isCurrent = course.slug === slug
                  return (
                    <Link
                      key={course.id}
                      href={`/courses/${course.slug}/modules`}
                      role="menuitem"
                      onClick={() => setSwitcherOpen(false)}
                      className={`flex items-center justify-between gap-2 min-h-[40px] px-3 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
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
              className="flex items-center gap-2 min-h-[40px] px-3 py-2 rounded-xl text-xs font-semibold text-zinc-300 hover:bg-zinc-900 hover:text-white transition-colors cursor-pointer"
            >
              <GraduationCap className="w-4 h-4 text-[#9ACD32]" aria-hidden="true" />
              <span>Browse All Courses</span>
            </Link>
          </div>
        )}
      </div>

      <div className="flex items-center gap-2">
        <div
          title="Daily Streak (UTC+7)"
          className="inline-flex items-center gap-1 min-h-[40px] px-2.5 rounded-xl bg-zinc-900/80 border border-zinc-800 text-xs font-bold"
        >
          <Flame
            className={`w-4 h-4 ${activeToday ? "text-amber-400" : "text-zinc-500"}`}
            aria-hidden="true"
          />
          <span className={activeToday ? "text-amber-300" : "text-zinc-300"}>{streakCount}</span>
        </div>

        <div
          title="Total Experience Points"
          className="inline-flex items-center gap-1 min-h-[40px] px-2.5 rounded-xl bg-zinc-900/80 border border-zinc-800 text-xs font-bold"
        >
          <Zap className="w-4 h-4 text-[#9ACD32]" aria-hidden="true" />
          <span className="text-white">{totalXp}</span>
        </div>

        <div
          title={`Career Rank Tier ${rankTier} of ${CAREER_RANKS.length}`}
          className="inline-flex items-center gap-1 min-h-[40px] px-2.5 rounded-xl bg-zinc-900/80 border border-zinc-800 text-xs font-bold"
        >
          <Award className="w-4 h-4 text-[#9ACD32]" aria-hidden="true" />
          <span className="text-white">T{rankTier}</span>
        </div>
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
      <section className="rounded-2xl border border-zinc-800 bg-[#0E0B18] p-5 space-y-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-zinc-900 border border-zinc-800 flex items-center justify-center text-[#9ACD32] shrink-0">
            <Award className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">Track Your ArchViz Career</h3>
            <p className="text-xs text-zinc-400">Save XP, streaks, and stage progress.</p>
          </div>
        </div>
        <Link
          href={`/login?next=/courses/${slug}/modules`}
          className="flex items-center justify-center w-full min-h-[44px] px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider bg-[#9ACD32] text-[#0A0E04] shadow-[0_4px_0_#6B921E] hover:bg-[#a6d93f] transition-colors cursor-pointer"
        >
          Sign In to Save Progress
        </Link>
      </section>
    )
  }

  if (isLoadingSummary) {
    return (
      <section className="rounded-2xl border border-zinc-800 bg-[#0E0B18] p-5 space-y-3 animate-pulse">
        <div className="h-4 bg-zinc-800 rounded w-32" />
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-zinc-800 shrink-0" />
          <div className="space-y-2 flex-1">
            <div className="h-4 bg-zinc-800 rounded w-36" />
            <div className="h-3 bg-zinc-800 rounded w-24" />
          </div>
        </div>
        <div className="h-2.5 bg-zinc-800 rounded-full w-full" />
      </section>
    )
  }

  if (summaryError) {
    return (
      <section className="rounded-2xl border border-red-900/50 bg-[#140B10] p-5 space-y-3">
        <p className="text-xs text-red-200">Could not load your career rank right now.</p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onRetrySummary}
          className="border-zinc-700 text-zinc-200 hover:bg-zinc-800 cursor-pointer min-h-[40px]"
        >
          Retry
        </Button>
      </section>
    )
  }

  const rank = summary?.rank
  const progressPct = rank?.progressPct ?? 0

  return (
    <section
      aria-label="Architecture Career Rank"
      className="rounded-2xl border border-zinc-800 bg-[#0E0B18] p-5 space-y-4"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
          Career Rank
        </h3>
        <Link
          href="/dashboard"
          className="text-[11px] font-bold uppercase tracking-wider text-[#9ACD32] hover:underline cursor-pointer"
        >
          View Stats
        </Link>
      </div>

      <div className="flex items-center gap-3.5">
        <div className="w-12 h-12 rounded-xl bg-[#9ACD32]/12 border border-[#9ACD32]/40 flex items-center justify-center text-[#9ACD32] shrink-0">
          <Award className="w-6 h-6" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-bold text-white truncate">
            {rank?.current.title || "Apprentice"}
          </p>
          <p className="text-xs text-zinc-400 mt-0.5">
            <span className="font-semibold text-[#9ACD32]">{rank?.totalXp ?? 0} XP</span>
            {rank?.next
              ? ` · ${rank.xpToNext} to ${rank.next.title}`
              : " · Max Rank Achieved"}
          </p>
        </div>
      </div>

      <div className="space-y-1.5">
        <div
          role="progressbar"
          aria-valuenow={progressPct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Progress to next career rank"
          className="h-2.5 w-full rounded-full bg-zinc-850 overflow-hidden"
        >
          <div
            className="h-full rounded-full bg-[#9ACD32] transition-all duration-300 motion-reduce:transition-none"
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <div className="flex items-center justify-between text-[11px] text-zinc-400">
          <span>{rank?.next ? `Next: ${rank.next.title}` : "Top studio tier"}</span>
          <span className="font-mono">{progressPct}%</span>
        </div>
      </div>

      {!hasAccess && (
        <Link
          href={`/courses/${slug}`}
          className="flex items-center justify-center w-full min-h-[42px] px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider bg-zinc-900 text-[#9ACD32] border border-[#9ACD32]/40 hover:bg-[#9ACD32] hover:text-[#0A0E04] transition-colors cursor-pointer"
        >
          Enroll to Unlock Full Path
        </Link>
      )}
    </section>
  )
}

function QuestsCard({ quests }: { quests: DailyStageQuest[] }) {
  return (
    <section
      aria-label="Daily and Stage Quests"
      className="rounded-2xl border border-zinc-800 bg-[#0E0B18] p-5 space-y-4"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
          Daily &amp; Stage Quests
        </h3>
        <Link
          href="/dashboard"
          className="text-[11px] font-bold uppercase tracking-wider text-[#9ACD32] hover:underline cursor-pointer"
        >
          Dashboard
        </Link>
      </div>

      <ul className="space-y-4">
        {quests.map((quest) => {
          const Icon = getQuestIcon(quest.icon)
          return (
            <li key={quest.id} className="flex items-start gap-3">
              <div
                className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                  quest.completed
                    ? "bg-[#9ACD32]/15 border-[#9ACD32]/50 text-[#9ACD32]"
                    : "bg-zinc-900 border-zinc-800 text-zinc-300"
                }`}
              >
                <Icon className="w-5 h-5" aria-hidden="true" />
              </div>

              <div className="flex-1 min-w-0 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-white leading-snug truncate">
                    {quest.title}
                  </p>
                  {quest.completed && (
                    <CheckCircle2
                      className="w-4 h-4 text-[#9ACD32] shrink-0"
                      aria-hidden="true"
                    />
                  )}
                </div>

                <div className="relative h-3 w-full rounded-full bg-zinc-850 overflow-hidden">
                  <div
                    role="progressbar"
                    aria-valuenow={quest.progressPct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={quest.title}
                    className="h-full rounded-full bg-[#9ACD32] transition-all duration-300 motion-reduce:transition-none"
                    style={{ width: `${quest.progressPct}%` }}
                  />
                </div>

                <p className="text-[11px] font-mono text-zinc-400">{quest.unitLabel}</p>
              </div>
            </li>
          )
        })}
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
    <section
      aria-label="Final Course Goal"
      className="rounded-2xl border border-zinc-800 bg-[#0E0B18] p-4 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
          Final Goal
        </h3>
        <span className="text-[10px] font-bold uppercase tracking-wider text-[#9ACD32] font-mono">
          {projects.length > 1 ? `${projects.length} Outcomes` : "Preview"}
        </span>
      </div>

      <button
        type="button"
        onClick={() => setLightboxIndex(0)}
        className="group w-full text-left rounded-xl overflow-hidden border border-zinc-800/90 bg-zinc-950 hover:border-[#9ACD32]/55 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9ACD32]"
      >
        <div className="relative aspect-video w-full overflow-hidden bg-black">
          <img
            src={getMediaUrl(lead.cover_image)}
            alt={lead.title}
            loading="lazy"
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent"
          />
          <span className="absolute top-2 left-2 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-zinc-950/85 border border-[#9ACD32]/40 text-[#9ACD32] font-mono">
            {lead.category}
          </span>
          {(imageCount > 1 || projects.length > 1) && (
            <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded-full bg-zinc-950/85 border border-zinc-700 text-zinc-200">
              <Images className="w-3 h-3 text-[#9ACD32]" aria-hidden="true" />
              {projects.length > 1 ? `+${projects.length - 1} more` : `${imageCount}`}
            </span>
          )}
        </div>
        <div className="p-3 space-y-1.5">
          <p className="text-xs font-bold text-white leading-snug group-hover:text-[#9ACD32] transition-colors line-clamp-2">
            {lead.title}
          </p>
          {lead.skills.length > 0 && (
            <div className="flex flex-wrap gap-1 pt-0.5">
              {lead.skills.slice(0, 2).map((skill) => (
                <span
                  key={skill}
                  className="text-[10px] px-2 py-0.5 rounded-md bg-zinc-900 border border-zinc-800 text-zinc-300"
                >
                  {skill}
                </span>
              ))}
            </div>
          )}
        </div>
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
      className="hidden xl:flex flex-col gap-5 w-[340px] shrink-0 sticky top-0 h-screen overflow-y-auto px-5 py-6 border-l border-zinc-800/80 bg-[#090612] z-20"
    >
      <StatusStrip
        slug={props.slug}
        courseTitle={props.courseTitle}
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

      <footer className="mt-auto pt-4 border-t border-zinc-800/70">
        <ul className="flex flex-wrap gap-x-3 gap-y-2 text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
          {FOOTER_LINKS.map((link) => (
            <li key={link.href}>
              <Link
                href={link.href}
                className="hover:text-[#9ACD32] transition-colors cursor-pointer"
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
    <div className="xl:hidden rounded-2xl border border-zinc-800 bg-[#0E0B18] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <StatusStrip
          slug={props.slug}
          courseTitle={props.courseTitle}
          enrolledCourses={props.enrolledCourses}
          summary={props.summary}
          isAuthenticated={props.isAuthenticated}
        />

        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-xl border border-zinc-700 bg-zinc-900 text-xs font-semibold text-zinc-200 hover:bg-zinc-800 transition-colors cursor-pointer"
        >
          <span>{expanded ? "Hide Quests" : "Quests & Rank"}</span>
          {expanded ? (
            <ChevronUp className="w-4 h-4" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-4 h-4" aria-hidden="true" />
          )}
        </button>
      </div>

      {expanded && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-zinc-800/80">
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
