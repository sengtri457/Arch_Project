"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { motion } from "framer-motion"
import { ArrowRight, Trophy } from "lucide-react"
import { SMOOTH_EASE } from "@/components/reveal"
import { fetchJson } from "@/lib/fetch-json"
import { getJamNotice, type CurrentJam } from "@/lib/gamification/jams"
import { queryKeys } from "@/lib/react-query/query-keys"
import { cn } from "@/lib/utils"
import { usePlayAccess } from "./use-play-access"

const BUTTON =
  "group inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-[6px] bg-[#9ACD32] px-5 text-sm font-semibold text-[#0A0E04] transition-colors hover:bg-[#a6d93f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9ACD32]"

/** The jam to show now, or null while Play is locked, loading, on an error, or when nothing is planned. */
function useJamNotice() {
  const { unlocked } = usePlayAccess()
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!unlocked) return
    const timer = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [unlocked])
  const { data } = useQuery({
    queryKey: queryKeys.play.currentJams,
    queryFn: () => fetchJson<{ jams: CurrentJam[] }>("/api/jams/current"),
    enabled: unlocked,
    refetchInterval: 300_000,
  })
  return unlocked && data ? getJamNotice(data.jams, now) : null
}

/** Notice on the student dashboard once Play is unlocked. */
export function JamBanner({ className }: { className?: string }) {
  const notice = useJamNotice()
  if (!notice) return null
  return (
    <motion.section
      aria-label="Render jam"
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: SMOOTH_EASE }}
      className={cn("flex flex-col gap-4 rounded-[6px] border border-white/10 bg-[#0e0a18] p-5 sm:flex-row sm:items-center", className)}
    >
      <Trophy className="hidden size-5 shrink-0 text-[#9ACD32] sm:block" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-white">{notice.heading}</p>
        <p className="text-sm text-zinc-400">{notice.time}</p>
      </div>
      <Link href={notice.href} className={BUTTON}>
        {notice.button}
        <ArrowRight className="size-4 transition-transform group-hover:translate-x-1 motion-reduce:transform-none" aria-hidden="true" />
      </Link>
    </motion.section>
  )
}
