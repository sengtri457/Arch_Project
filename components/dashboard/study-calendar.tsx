"use client"

import { useState } from "react"
import { ChevronLeft, ChevronRight } from "lucide-react"
import { toDayKey } from "@/lib/gamification/ranks"
import { cn } from "@/lib/utils"

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]

const arrowClass =
  "flex size-11 cursor-pointer items-center justify-center rounded-[6px] border border-white/10 text-zinc-300 transition-colors hover:border-white/30 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9ACD32] disabled:cursor-not-allowed disabled:opacity-30"

/** Month calendar that marks the days on which the student earned XP. */
export function StudyCalendar({ activeDays }: { activeDays: string[] }) {
  const today = toDayKey(new Date())
  const [todayYear, todayMonth] = today.split("-").map(Number)
  const [monthsBack, setMonthsBack] = useState(0)

  const first = new Date(Date.UTC(todayYear, todayMonth - 1 - monthsBack, 1))
  const year = first.getUTCFullYear()
  const month = first.getUTCMonth()
  const dayCount = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  const blanks = (first.getUTCDay() + 6) % 7
  const cells = [...Array<null>(blanks).fill(null), ...Array.from({ length: dayCount }, (_, i) => i + 1)]
  const weeks = Array.from({ length: Math.ceil(cells.length / 7) }, (_, i) => cells.slice(i * 7, i * 7 + 7))
  const studied = new Set(activeDays)
  const title = first.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" })

  return (
    <section aria-label="Study calendar">
      <div className="flex items-center justify-between">
        <button type="button" className={arrowClass} aria-label="Previous month" onClick={() => setMonthsBack((n) => n + 1)}>
          <ChevronLeft className="size-4" aria-hidden="true" />
        </button>
        <h2 className="text-sm font-semibold text-white" aria-live="polite">{title}</h2>
        <button
          type="button"
          className={arrowClass}
          aria-label="Next month"
          disabled={monthsBack === 0}
          onClick={() => setMonthsBack((n) => n - 1)}
        >
          <ChevronRight className="size-4" aria-hidden="true" />
        </button>
      </div>
      <table className="mt-3 w-full table-fixed text-center text-sm">
        <thead>
          <tr>
            {WEEKDAYS.map((day) => (
              <th key={day} scope="col" abbr={day} className="pb-2 text-xs font-medium text-zinc-400">
                {day.slice(0, 3)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week, index) => (
            <tr key={index}>
              {week.map((day, column) => {
                if (!day) return <td key={column} />
                const key = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`
                const active = studied.has(key)
                return (
                  <td key={column} className="py-0.5">
                    <span
                      aria-current={key === today ? "date" : undefined}
                      className={cn(
                        "mx-auto flex size-8 items-center justify-center rounded-[6px] tabular-nums",
                        active ? "bg-[#9ACD32] font-semibold text-[#0A0E04]" : "text-zinc-400",
                        key === today && !active && "border border-[#9ACD32] text-white"
                      )}
                    >
                      {day}
                      {active && <span className="sr-only">, studied</span>}
                    </span>
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 flex items-center gap-2 text-xs text-zinc-400">
        <span className="size-3 rounded-[3px] bg-[#9ACD32]" aria-hidden="true" />
        Days you studied
      </p>
    </section>
  )
}
