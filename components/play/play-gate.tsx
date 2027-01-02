"use client"

import type { ReactNode } from "react"
import Link from "next/link"
import { Lock } from "lucide-react"
import { cn } from "@/lib/utils"
import { cardClass, primaryButton } from "./play-config"
import { LoadingBlock, Notice } from "./play-ui"
import { usePlayAccess } from "./use-play-access"

/** Shows the page only after the student has enrolled in a course and finished the lessons in one chapter. */
export function PlayGate({ children }: { children: ReactNode }) {
  const { user, unlocked, hasCourseAccess, continueHref, isLoading, error } = usePlayAccess()
  if (unlocked) return children
  if (isLoading) return <LoadingBlock className="h-96" />
  if (error) return <Notice tone="error">{error.message}</Notice>

  const href = !user ? "/login" : hasCourseAccess ? continueHref : "/courses"
  const ctaLabel = !user ? "Sign in" : hasCourseAccess ? "Go to my course" : "Browse courses"
  const description = !user
    ? "Sign in, enroll in a course, and complete all lessons in one chapter to unlock the Skill Tree, Hotkey Arcade, Render Jams, and Portfolio Quest."
    : hasCourseAccess
      ? "Complete all lessons in one chapter of your course to unlock the Skill Tree, Hotkey Arcade, Render Jams, and Portfolio Quest."
      : "Enroll in a course and complete all lessons in one chapter to unlock the Skill Tree, Hotkey Arcade, Render Jams, and Portfolio Quest."

  return (
    <section aria-labelledby="play-locked-title" className={cn(cardClass, "flex flex-col items-start gap-4 border-dashed p-6 sm:p-8")}>
      <Lock className="h-8 w-8 text-[#9ACD32]" aria-hidden="true" />
      <h2 id="play-locked-title" className="text-2xl font-bold">
        Finish a chapter to unlock Play
      </h2>
      <p className="max-w-xl leading-relaxed text-zinc-300">
        {description}
      </p>
      <div className="flex flex-wrap gap-3">
        <Link href={href} className={primaryButton}>
          {ctaLabel}
        </Link>
      </div>
    </section>
  )
}
