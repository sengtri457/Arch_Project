"use client"

import { Award, Flame } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { GamificationSummary } from "@/lib/gamification/types"

const EVENT_LABELS: Record<string, string> = {
  lesson_completed: "Lesson completed",
  exercise_submitted: "Exercise submitted",
  exercise_graded: "Lab verified & graded",
  quiz_passed: "Chapter quiz passed",
  course_completed: "Course completed",
  hotkey_drill: "Shortcut drill passed",
  jam_entered: "Render Jam entered",
  jam_won: "Render Jam won",
  portfolio_quest_completed: "Portfolio Quest completed",
}

function formatEventLabel(eventType: string): string {
  return EVENT_LABELS[eventType] || eventType.replace(/_/g, " ")
}

function formatEventDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ""
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "Asia/Phnom_Penh",
  })
}

interface RankProgressCardProps {
  summary: GamificationSummary | undefined
  isLoading: boolean
  error: Error | null
  onRetry?: () => void
}

export function RankProgressCard({
  summary,
  isLoading,
  error,
  onRetry,
}: RankProgressCardProps) {
  if (isLoading) {
    return (
      <div className="bg-zinc-900/10 border border-zinc-850/80 p-6 rounded-2xl mb-12 backdrop-blur-md animate-pulse space-y-4">
        <div className="flex flex-col sm:flex-row justify-between gap-4">
          <div className="space-y-2">
            <div className="h-3 bg-zinc-850 rounded w-32" />
            <div className="h-7 bg-zinc-850 rounded w-48" />
          </div>
          <div className="h-10 bg-zinc-850 rounded-xl w-36" />
        </div>
        <div className="h-2.5 bg-zinc-850 rounded-full w-full" />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
          <div className="h-10 bg-zinc-850 rounded-xl" />
          <div className="h-10 bg-zinc-850 rounded-xl" />
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="bg-zinc-900/10 border border-red-900/40 p-6 rounded-2xl mb-12 backdrop-blur-md flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-xs text-red-300">
          Could not load your XP and career rank summary right now.
        </p>
        {onRetry && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onRetry}
            className="border-zinc-700 text-zinc-200 hover:bg-zinc-800 cursor-pointer"
          >
            Retry
          </Button>
        )}
      </div>
    )
  }

  const rank = summary?.rank
  const streak = summary?.streak
  const recentEvents = (summary?.recentEvents ?? []).slice(0, 5)
  const isMaxRank = Boolean(rank && !rank.next)

  return (
    <section
      aria-label="Career Rank and Daily Streak"
      className="bg-zinc-900/10 border border-zinc-850/80 p-6 rounded-2xl mb-12 backdrop-blur-md space-y-5"
    >
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-4 min-w-0">
          <div className="w-12 h-12 rounded-xl bg-zinc-950 border border-zinc-800 flex items-center justify-center text-[#9ACD32] shrink-0">
            <Award className="w-6 h-6" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Architecture Career Rank
            </p>
            <h2 className="text-xl font-bold text-white mt-0.5 break-words">
              {isMaxRank
                ? `${rank?.current.title} (Max Rank Achieved)`
                : rank?.current.title || "Apprentice"}
            </h2>
            <p className="text-xs text-zinc-400 mt-1">
              <span className="font-semibold text-[#9ACD32]">{rank?.totalXp ?? 0} XP</span>
              {rank?.next
                ? ` · ${rank.xpToNext} XP to ${rank.next.title}`
                : " · Top studio tier unlocked"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 bg-zinc-950/70 border border-zinc-800 rounded-xl px-4 py-3 shrink-0 self-start md:self-center">
          <Flame
            className={`w-5 h-5 shrink-0 ${
              (streak?.currentStreak ?? 0) > 0 ? "text-amber-400" : "text-zinc-500"
            }`}
            aria-hidden="true"
          />
          <div>
            <p className="text-xs font-bold text-white">
              {streak?.currentStreak ?? 0} Day Streak
            </p>
            <p className="text-[10px] text-zinc-400">
              {streak?.activeToday ? "Active today (UTC+7)" : `Best: ${streak?.longestStreak ?? 0} days`}
            </p>
          </div>
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="flex justify-between text-[11px] text-zinc-400">
          <span>{rank?.current.title || "Apprentice"}</span>
          <span>{rank?.progressPct ?? 0}%</span>
        </div>
        <div
          role="progressbar"
          aria-valuenow={rank?.progressPct ?? 0}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Progress to next career rank"
          className="h-2.5 w-full rounded-full bg-zinc-850 overflow-hidden"
        >
          <div
            className="h-full rounded-full transition-all duration-500"
            style={{
              width: `${rank?.progressPct ?? 0}%`,
              backgroundColor: "#9ACD32",
            }}
          />
        </div>
      </div>

      <div className="border-t border-zinc-850/70 pt-4">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-3">
          Recent XP Activity
        </p>
        {recentEvents.length === 0 ? (
          <p className="text-xs text-zinc-400">
            Complete your first lesson to earn +20 XP.
          </p>
        ) : (
          <ul className="space-y-2">
            {recentEvents.map((event) => (
              <li
                key={event.event_id}
                className="flex items-center justify-between gap-3 px-3.5 py-2 rounded-xl bg-zinc-950/60 border border-zinc-850/70 text-xs"
              >
                <span className="text-zinc-200 truncate">
                  {formatEventLabel(event.event_type)}
                </span>
                <div className="flex items-center gap-2.5 shrink-0">
                  <span className="text-[10px] text-zinc-500">
                    {formatEventDate(event.created_at)}
                  </span>
                  <span className="font-semibold text-[#9ACD32] bg-[#9ACD32]/10 border border-[#9ACD32]/30 px-2 py-0.5 rounded-full text-[11px]">
                    +{event.xp_amount} XP
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
