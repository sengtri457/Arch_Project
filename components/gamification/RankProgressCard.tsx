"use client"

import { Flame } from "lucide-react"
import { motion } from "framer-motion"
import { SMOOTH_EASE } from "@/components/reveal"
import type { GamificationSummary } from "@/lib/gamification/types"

const EVENT_LABELS: Record<string, string> = {
  lesson_completed: "Lesson completed",
  exercise_submitted: "Exercise submitted",
  exercise_graded: "Lab graded",
  quiz_passed: "Chapter quiz passed",
  course_completed: "Course completed",
  hotkey_drill: "Shortcut drill passed",
  jam_entered: "Render Jam entered",
  jam_won: "Render Jam won",
  portfolio_quest_completed: "Portfolio Quest completed",
}

function formatEventDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ""
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "Asia/Phnom_Penh",
  })
}

interface SummaryProps {
  summary: GamificationSummary | undefined
  isLoading: boolean
  error: Error | null
  onRetry?: () => void
}

function SummaryError({ onRetry }: { onRetry?: () => void }) {
  return (
    <div role="alert" className="text-sm leading-relaxed text-red-300">
      We could not load your XP.
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="ml-2 min-h-11 cursor-pointer font-semibold text-white underline underline-offset-4"
        >
          Try again
        </button>
      )}
    </div>
  )
}

/** Career rank, XP to the next rank and the daily streak. */
export function RankProgressCard({ summary, isLoading, error, onRetry }: SummaryProps) {
  if (isLoading) return <div className="h-28 animate-pulse rounded-[6px] bg-white/5" />
  if (error) return <SummaryError onRetry={onRetry} />

  const rank = summary?.rank
  const streak = summary?.streak
  const days = streak?.currentStreak ?? 0
  const percent = rank?.progressPct ?? 0

  return (
    <section aria-label="Career rank and daily streak">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-semibold text-white">{rank?.current.title || "Apprentice"}</h2>
        <p className="text-sm font-semibold text-[#9ACD32]">{rank?.totalXp ?? 0} XP</p>
      </div>
      <div
        role="progressbar"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Progress to next career rank"
        className="mt-3 h-2 overflow-hidden rounded-full bg-white/10"
      >
        <motion.div
          className="h-full origin-left rounded-full bg-[#9ACD32]"
          initial={{ scaleX: 0 }}
          animate={{ scaleX: percent / 100 }}
          transition={{ duration: 0.9, delay: 0.3, ease: SMOOTH_EASE }}
        />
      </div>
      <p className="mt-2 text-sm text-zinc-400">
        {rank?.next ? `${rank.xpToNext} XP to ${rank.next.title}` : "You reached the top rank"}
      </p>
      <p className="mt-4 flex items-center gap-2 text-sm text-zinc-300">
        <Flame className={days > 0 ? "size-5 text-amber-400" : "size-5 text-zinc-500"} aria-hidden="true" />
        <span>
          <span className="font-semibold text-white">{days}-day streak</span>
          {streak?.activeToday ? ", active today" : `, best ${streak?.longestStreak ?? 0}`}
        </span>
      </p>
    </section>
  )
}

/** The latest XP events as a table. */
export function RecentActivityTable({ summary, isLoading, error, onRetry }: SummaryProps) {
  if (isLoading) return <div className="h-40 animate-pulse rounded-[6px] bg-white/5" />
  if (error) return <SummaryError onRetry={onRetry} />

  const events = (summary?.recentEvents ?? []).slice(0, 5)
  if (events.length === 0) {
    return (
      <p className="rounded-[6px] border border-white/10 bg-[#0e0a18] p-5 text-sm text-zinc-400">
        Finish your first lesson to earn 20 XP. It will show here.
      </p>
    )
  }

  return (
    <div className="overflow-hidden rounded-[6px] border border-white/10 bg-[#0e0a18]">
      <table className="w-full text-left text-sm">
        <thead className="bg-white/[0.04] text-zinc-300">
          <tr>
            <th scope="col" className="px-4 py-3.5 font-medium sm:px-5">Activity</th>
            <th scope="col" className="px-4 py-3.5 font-medium sm:px-5">Date</th>
            <th scope="col" className="px-4 py-3.5 text-right font-medium sm:px-5">Earned</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-white/10">
          {events.map((event) => (
            <tr key={event.event_id} className="transition-colors hover:bg-white/[0.03]">
              <td className="px-4 py-3.5 font-medium text-white sm:px-5">
                {EVENT_LABELS[event.event_type] || event.event_type.replace(/_/g, " ")}
              </td>
              <td className="whitespace-nowrap px-4 py-3.5 text-zinc-400 sm:px-5">{formatEventDate(event.created_at)}</td>
              <td className="whitespace-nowrap px-4 py-3.5 text-right font-semibold text-[#9ACD32] sm:px-5">
                +{event.xp_amount} XP
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
