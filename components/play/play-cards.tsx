"use client"

import Link from "next/link"
import { Lock } from "lucide-react"
import { cn } from "@/lib/utils"
import { cardClass, PLAY_PAGES } from "./play-config"
import { usePlayAccess } from "./use-play-access"

/** Play section of the student dashboard. Cards stay locked until the student finishes a chapter. */
export function PlayCards() {
  const { unlocked, hasCourseAccess, isLoading } = usePlayAccess()
  return (
    <nav aria-label="Play" className="grid gap-4 sm:grid-cols-2">
      {PLAY_PAGES.map((page) => {
        const locked = !unlocked && !isLoading
        return (
          <Link
            key={page.href}
            href={page.href}
            className={cn(cardClass, "rounded-[6px] border-white/10 bg-[#0e0a18] p-5 transition-colors hover:border-[#9ACD32]/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9ACD32]", locked && "border-dashed")}
          >
            <span className={cn("flex items-center justify-between gap-2 font-bold", locked ? "text-zinc-400" : "text-white")}>
              {page.label}
              {locked && <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />}
            </span>
            <span className="mt-1 block text-sm text-zinc-400">
              {locked
                ? hasCourseAccess
                  ? "Finish all lessons in a chapter to unlock."
                  : "Enroll in a course and finish one chapter to unlock."
                : page.text}
            </span>
          </Link>
        )
      })}
    </nav>
  )
}
