"use client"

import { useQuery } from "@tanstack/react-query"
import { Send } from "lucide-react"
import { useAuth } from "@/components/auth-provider"
import type { CourseGroup } from "@/lib/courses/telegram"
import { fetchJson } from "@/lib/fetch-json"
import { queryKeys } from "@/lib/react-query/query-keys"
import { TELEGRAM_URL } from "@/lib/seo"
import { cn } from "@/lib/utils"

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9ACD32]"
const buttonClass = cn(
  "flex min-h-11 items-center justify-center gap-2 rounded-[6px] border border-white/20 px-3 py-2 text-sm font-semibold text-white transition-colors hover:border-[#9ACD32]/60",
  FOCUS
)

/** Opens the Telegram group of each course the student has, or the team's contact when there is none. */
export function HelpBox({ className }: { className?: string }) {
  const { user } = useAuth()
  const { data, isLoading } = useQuery({
    queryKey: queryKeys.dashboard.groups(user?.id ?? "none"),
    queryFn: () => fetchJson<{ groups: CourseGroup[] }>("/api/course-groups"),
    enabled: Boolean(user),
    staleTime: 5 * 60 * 1000,
    retry: false,
  })
  const groups = data?.groups ?? []

  return (
    <section aria-label="Help" className={cn("rounded-[6px] border border-white/10 bg-[#0e0a18] p-4", className)}>
      <h2 className="font-semibold text-white">Need help?</h2>
      <p className="mt-1 text-sm leading-relaxed text-zinc-400">
        {groups.length > 0 ? "Ask in your course group on Telegram." : "Send our team a message on Telegram."}
      </p>
      {isLoading ? (
        <div className="mt-3 h-11 animate-pulse rounded-[6px] bg-white/5" />
      ) : groups.length > 0 ? (
        <>
          <ul className="mt-3 space-y-2">
            {groups.map((group) => (
              <li key={group.courseId}>
                <a href={group.url} target="_blank" rel="noopener noreferrer" className={cn(buttonClass, "justify-start")}>
                  <Send className="size-4 shrink-0 text-[#9ACD32]" aria-hidden="true" />
                  <span>
                    {group.title}
                    <span className="sr-only"> Telegram group</span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
          <a
            href={TELEGRAM_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={cn("mt-1 inline-flex min-h-11 items-center text-sm text-zinc-400 transition-colors hover:text-white", FOCUS)}
          >
            Message the team
          </a>
        </>
      ) : (
        <a href={TELEGRAM_URL} target="_blank" rel="noopener noreferrer" className={cn(buttonClass, "mt-3")}>
          Open Telegram
        </a>
      )}
    </section>
  )
}
