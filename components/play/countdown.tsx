"use client"

import { useEffect, useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { cn } from "@/lib/utils"

function Digits({ value }: { value: string }) {
  return (
    <span className="flex">
      {value.split("").map((digit, i) => (
        <span key={value.length - i} className="relative inline-flex h-[1.15em] w-[0.65em] justify-center overflow-hidden">
          <AnimatePresence initial={false}>
            <motion.span
              key={digit}
              className="absolute leading-[1.15]"
              initial={{ y: "-100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
            >
              {digit}
            </motion.span>
          </AnimatePresence>
        </span>
      ))}
    </span>
  )
}

/** Counts down to `to` (ms). `label` is what a screen reader hears, since the digits change each second. */
export function Countdown({ to, label, className }: { to: number; label: string; className?: string }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])

  const seconds = Math.max(0, Math.floor((to - now) / 1000))
  const days = Math.floor(seconds / 86_400)
  const units: [value: number, name: string][] = [
    [Math.floor((seconds % 86_400) / 3600), "hours"],
    [Math.floor((seconds % 3600) / 60), "min"],
    [seconds % 60, "sec"],
  ]
  if (days > 0) units.unshift([days, days === 1 ? "day" : "days"])

  return (
    <div role="timer" aria-label={label} className={cn("flex gap-5 text-4xl font-bold sm:gap-7 sm:text-5xl", className)}>
      {units.map(([value, name]) => (
        <div key={name} aria-hidden="true">
          <Digits value={String(value).padStart(2, "0")} />
          <span className="mt-1 block text-sm font-medium text-zinc-300">{name}</span>
        </div>
      ))}
    </div>
  )
}
