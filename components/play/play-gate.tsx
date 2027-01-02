"use client"

import type { ReactNode } from "react"
import Link from "next/link"
import { Lock } from "lucide-react"
import { cn } from "@/lib/utils"
import { cardClass, primaryButton, secondaryButton } from "./play-config"
import { LoadingBlock, Notice } from "./play-ui"
import { usePlayAccess } from "./use-play-access"

/** Shows the page only after the student has finished the lessons in one chapter. */
export function PlayGate({ children }: { children: ReactNode }) {
  const { user, unlocked, continueHref, isLoading, error } = usePlayAccess()
  if (unlocked) return children
  if (isLoading) return <LoadingBlock className="h-96" />
  if (error) return <Notice tone="error">{error.message}</Notice>
  return (
    <section aria-labelledby="play-locked-title" className={cn(cardClass, "flex flex-col items-start gap-4 border-dashed p-6 sm:p-8")}>
      <Lock className="h-8 w-8 text-[#9ACD32]" aria-hidden="true" />
      <h2 id="play-locked-title" className="text-2xl font-bold">
        Finish a chapter to unlock Play
      </h2>
      <p className="max-w-xl leading-relaxed text-zinc-300">
        Complete all the lessons in one chapter of any course. Then the arcade and portfolio quest open for you, and you can enter render jams.
      </p>
      <div className="flex flex-wrap gap-3">
        <Link href={user ? continueHref : "/login"} className={primaryButton}>
          {user ? "Go to my course" : "Sign in"}
        </Link>
        <Link href="/skill-tree" className={secondaryButton}>
          See the skill tree
        </Link>
      </div>
    </section>
  )
}
