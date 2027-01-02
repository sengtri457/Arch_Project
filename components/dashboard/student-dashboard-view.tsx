"use client"

import type { ReactNode } from "react"
import Link from "next/link"
import { motion } from "framer-motion"
import { Award, BookOpen, ChevronRight, Clock, Lock, Plus, Star, type LucideIcon } from "lucide-react"
import { RankProgressCard, RecentActivityTable } from "@/components/gamification/RankProgressCard"
import { JamBanner } from "@/components/play/jam-notice"
import { PlayCards } from "@/components/play/play-cards"
import { MotionPreferences, SMOOTH_EASE } from "@/components/reveal"
import type { GamificationSummary } from "@/lib/gamification/types"
import { cn } from "@/lib/utils"
import { DashboardRail } from "./dashboard-rail"
import { HelpBox } from "./help-box"
import { StudyCalendar } from "./study-calendar"
import { WelcomeBanner } from "./welcome-banner"

export interface DashboardCourse {
  id: string
  title: string
  category: string
  image: string
  percent: number
  labs?: { graded: number; required: number }
  /** Opens the learning path, or the required course while this one is locked. */
  href: string
  actionLabel: string
  infoHref: string
  lockedBy?: string
}

interface StudentDashboardViewProps {
  name: string
  email: string
  avatarUrl?: string | null
  plan: string
  courses: DashboardCourse[]
  loadingCourses: boolean
  stats?: { averageScore: number | null; gradedCount: number; watchHours: number }
  certificates: { id: string; number: string; title: string }[]
  summary: GamificationSummary | undefined
  loadingSummary: boolean
  summaryError: Error | null
  onRetrySummary: () => void
  onSignOut: () => void
}

const CARD = "rounded-[6px] border border-white/10 bg-[#0e0a18]"
const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9ACD32]"
const PRIMARY = cn(
  "inline-flex min-h-11 items-center justify-center rounded-[6px] bg-[#9ACD32] px-5 text-sm font-semibold text-[#0A0E04] transition-colors hover:bg-[#a6d93f]",
  FOCUS
)

function Enter({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay, ease: SMOOTH_EASE }}
    >
      {children}
    </motion.div>
  )
}

function Stat({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: string }) {
  return (
    <div className="flex items-center gap-3 px-5 py-4">
      <Icon className="size-5 shrink-0 text-[#9ACD32]" aria-hidden="true" />
      <div>
        <dt className="text-sm text-zinc-400">{label}</dt>
        <dd className="font-semibold text-white">{value}</dd>
      </div>
    </div>
  )
}

function CourseCard({ course }: { course: DashboardCourse }) {
  const labsLeft = course.labs ? course.labs.required - course.labs.graded : 0
  return (
    <article className={cn(CARD, "group flex h-full flex-col overflow-hidden transition-colors hover:border-[#9ACD32]/50")}>
      <div className="relative flex aspect-video items-center justify-center overflow-hidden bg-[#171223]">
        <BookOpen className="size-8 text-zinc-600" aria-hidden="true" />
        <img
          src={course.image}
          alt=""
          onError={(event) => {
            event.currentTarget.style.display = "none"
          }}
          className="absolute inset-0 size-full object-cover transition-transform duration-500 group-hover:scale-[1.03] motion-reduce:transform-none"
        />
      </div>
      <div className="flex flex-1 flex-col p-5">
        <p className="text-sm text-zinc-400">{course.category}</p>
        <h3 className="mt-0.5 text-lg font-semibold text-white">{course.title}</h3>
        <div className="mt-4 flex items-center gap-3">
          <div
            role="progressbar"
            aria-label={`${course.title} progress`}
            aria-valuenow={course.percent}
            aria-valuemin={0}
            aria-valuemax={100}
            className="h-2 flex-1 overflow-hidden rounded-full bg-white/10"
          >
            <motion.div
              className="h-full origin-left rounded-full bg-[#9ACD32]"
              initial={{ scaleX: 0 }}
              animate={{ scaleX: course.percent / 100 }}
              transition={{ duration: 0.9, delay: 0.3, ease: SMOOTH_EASE }}
            />
          </div>
          <span className="text-sm tabular-nums text-zinc-300">{course.percent}%</span>
        </div>
        {course.labs && course.labs.required > 0 && (
          <p className="mt-2 text-sm text-zinc-400">
            {labsLeft > 0 ? `${course.labs.graded} of ${course.labs.required} labs graded` : "All labs graded"}
          </p>
        )}
        {course.lockedBy && (
          <p className="mt-3 flex items-start gap-2 text-sm text-amber-300">
            <Lock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            Complete {course.lockedBy} to unlock
          </p>
        )}
        <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-2 pt-5">
          <Link href={course.href} className={PRIMARY}>{course.actionLabel}</Link>
          <Link
            href={course.infoHref}
            className={cn("inline-flex min-h-11 items-center text-sm text-zinc-400 transition-colors hover:text-white", FOCUS)}
          >
            Course info
          </Link>
        </div>
      </div>
    </article>
  )
}

interface NextStep {
  icon: LucideIcon
  title: string
  text: string
  href: string
}

function buildNextSteps(courses: DashboardCourse[], summary: GamificationSummary | undefined): NextStep[] {
  const steps: NextStep[] = []
  const current = pickCurrentCourse(courses)
  if (current && summary && !summary.streak.activeToday) {
    steps.push({ icon: Clock, title: "Study today", text: "Finish one lesson to keep your streak.", href: current.href })
  }
  for (const course of courses) {
    const left = course.labs ? course.labs.required - course.labs.graded : 0
    if (left > 0 && !course.lockedBy) {
      steps.push({
        icon: BookOpen,
        title: `${left} ${left === 1 ? "lab" : "labs"} left in ${course.title}`,
        text: "You need every lab graded to get the certificate.",
        href: course.href,
      })
    }
  }
  if (current && summary?.rank.next) {
    steps.push({
      icon: Star,
      title: `Reach ${summary.rank.next.title}`,
      text: `${summary.rank.xpToNext} XP to go. Each lesson gives 20 XP.`,
      href: current.href,
    })
  }
  return steps.slice(0, 4)
}

/** The started course with the most progress, or the first open one. */
function pickCurrentCourse(courses: DashboardCourse[]): DashboardCourse | undefined {
  const open = courses.filter((course) => !course.lockedBy && course.percent < 100)
  return [...open].sort((a, b) => b.percent - a.percent)[0]
}

export function StudentDashboardView(props: StudentDashboardViewProps) {
  const { name, email, avatarUrl, plan, courses, loadingCourses, stats, certificates, summary } = props
  const summaryProps = {
    summary,
    isLoading: props.loadingSummary,
    error: props.summaryError,
    onRetry: props.onRetrySummary,
  }
  const current = pickCurrentCourse(courses)
  const steps = buildNextSteps(courses, summary)
  const date = new Date().toLocaleDateString("en-US", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Phnom_Penh",
  })

  let message = "Choose a course to begin."
  if (loadingCourses) message = "Loading your courses."
  else if (current) message = `${current.title} is ready for you.`
  else if (courses.length > 0) message = "You finished your open courses. Pick the next one."

  return (
    <MotionPreferences>
      <div className="min-h-screen bg-[#060010] text-white lg:flex">
        <DashboardRail onSignOut={props.onSignOut} />

        <div className="min-w-0 flex-1 xl:flex">
          <main className="min-w-0 flex-1 space-y-10 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
            <div>
              <p className="text-sm text-zinc-400">{date}</p>
              <WelcomeBanner
                name={name}
                message={message}
                progress={current && !loadingCourses && current.percent > 0 ? current : undefined}
                action={
                  loadingCourses
                    ? undefined
                    : { label: current?.actionLabel ?? "See all courses", href: current?.href ?? "/courses" }
                }
              />
              <JamBanner className="mt-4" />
              <Enter delay={0.06} className={cn(CARD, "mt-4")}>
                <dl className="grid divide-y divide-white/10 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                  <Stat icon={BookOpen} label="Active courses" value={loadingCourses ? "..." : String(courses.length)} />
                  <Stat icon={Clock} label="Watch time" value={`${stats?.watchHours ?? 0} hours`} />
                  <Stat
                    icon={Award}
                    label="Average grade"
                    value={stats && stats.averageScore !== null ? `${stats.averageScore}%, ${stats.gradedCount} graded` : "No grades yet"}
                  />
                </dl>
              </Enter>
            </div>

            <section id="my-courses" aria-labelledby="my-courses-title" className="scroll-mt-6">
              <div className="mb-4 flex items-center justify-between gap-4">
                <h2 id="my-courses-title" className="text-xl font-semibold">My courses</h2>
                <Link
                  href="/courses"
                  className={cn("inline-flex min-h-11 items-center gap-1 text-sm font-medium text-zinc-300 transition-colors hover:text-white", FOCUS)}
                >
                  View all
                  <ChevronRight className="size-4" aria-hidden="true" />
                </Link>
              </div>
              <div className={cn("grid gap-4 sm:grid-cols-2", courses.length > 2 && "2xl:grid-cols-3")}>
                {loadingCourses
                  ? [0, 1].map((i) => <div key={i} className="h-80 animate-pulse rounded-[6px] bg-white/5" />)
                  : courses.map((course, index) => (
                      <Enter key={course.id} delay={0.12 + index * 0.06}>
                        <CourseCard course={course} />
                      </Enter>
                    ))}
                {!loadingCourses && courses.length < 2 && (
                  <Enter delay={0.18}>
                    <Link
                      href="/courses"
                      className={cn(
                        "flex h-full min-h-48 flex-col items-center justify-center gap-3 rounded-[6px] border border-dashed border-white/20 p-6 text-center transition-colors hover:border-[#9ACD32]/60",
                        FOCUS
                      )}
                    >
                      <Plus className="size-6 text-[#9ACD32]" aria-hidden="true" />
                      <span className="font-semibold">{courses.length === 0 ? "Choose your first course" : "Add another course"}</span>
                    </Link>
                  </Enter>
                )}
              </div>
            </section>

            <section aria-labelledby="activity-title">
              <h2 id="activity-title" className="mb-4 text-xl font-semibold">Recent activity</h2>
              <RecentActivityTable {...summaryProps} />
            </section>

            <section aria-labelledby="play-title">
              <h2 id="play-title" className="mb-4 text-xl font-semibold">Play</h2>
              <PlayCards />
            </section>
          </main>

          <aside
            aria-label="Your profile and progress"
            className="grid content-start gap-10 border-t border-white/10 bg-[#090612] px-4 pb-10 pt-8 sm:grid-cols-2 sm:px-6 xl:w-80 xl:shrink-0 xl:grid-cols-1 xl:border-l xl:border-t-0"
          >
            <div className="flex flex-col items-center text-center">
              {avatarUrl ? (
                <img src={avatarUrl} alt="" className="size-28 rounded-full object-cover" />
              ) : (
                <div className="flex size-28 items-center justify-center rounded-full bg-[#171223] text-4xl font-semibold text-[#9ACD32]" aria-hidden="true">
                  {name.charAt(0).toUpperCase()}
                </div>
              )}
              <p className="mt-4 text-lg font-semibold">{name}</p>
              <p className="max-w-full truncate text-sm text-zinc-400">{email}</p>
              <p className="mt-1 text-sm text-[#9ACD32]">{plan}</p>
              <Link
                href="/account"
                className={cn("mt-4 inline-flex min-h-11 items-center rounded-[6px] border border-white/20 px-6 text-sm font-semibold transition-colors hover:border-white/40", FOCUS)}
              >
                Edit profile
              </Link>
            </div>

            <RankProgressCard {...summaryProps} />
            <StudyCalendar activeDays={summary?.activeDays ?? []} />

            {steps.length > 0 && (
              <section aria-labelledby="steps-title">
                <h2 id="steps-title" className="font-semibold">Next steps</h2>
                <ul className="mt-3 space-y-1">
                  {steps.map(({ icon: Icon, title, text, href }) => (
                    <li key={title}>
                      <Link href={href} className={cn("-mx-2 flex gap-3 rounded-[6px] p-2 transition-colors hover:bg-white/[0.04]", FOCUS)}>
                        <span className="flex size-10 shrink-0 items-center justify-center rounded-[6px] bg-white/[0.07] text-[#9ACD32]">
                          <Icon className="size-5" aria-hidden="true" />
                        </span>
                        <span className="min-w-0 text-sm">
                          <span className="block font-medium text-white">{title}</span>
                          <span className="block leading-relaxed text-zinc-400">{text}</span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {certificates.length > 0 && (
              <section aria-labelledby="certificates-title">
                <h2 id="certificates-title" className="font-semibold">Certificates</h2>
                <ul className="mt-3 space-y-1">
                  {certificates.map((certificate) => (
                    <li key={certificate.id}>
                      <Link
                        href={`/certificates/${certificate.id}`}
                        target="_blank"
                        className={cn("-mx-2 flex gap-3 rounded-[6px] p-2 transition-colors hover:bg-white/[0.04]", FOCUS)}
                      >
                        <span className="flex size-10 shrink-0 items-center justify-center rounded-[6px] bg-white/[0.07] text-[#9ACD32]">
                          <Award className="size-5" aria-hidden="true" />
                        </span>
                        <span className="min-w-0 text-sm">
                          <span className="block truncate font-medium text-white">{certificate.title}</span>
                          <span className="block truncate text-zinc-400">{certificate.number}</span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {/* On large screens the menu column shows this box. */}
            <HelpBox className="lg:hidden" />
          </aside>
        </div>
      </div>
    </MotionPreferences>
  )
}
