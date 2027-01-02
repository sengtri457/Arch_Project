"use client"

import Link from "next/link"
import { motion } from "framer-motion"
import { ArrowRight } from "lucide-react"
import { ChatBot } from "@/components/chatbot/ChatBot"
import { SMOOTH_EASE } from "@/components/reveal"

interface WelcomeBannerProps {
  name: string
  message: string
  /** Leave out while the courses load. */
  action?: { label: string; href: string }
  progress?: { title: string; percent: number }
}

// Building outlines, drawn from the ground up (y = 200 is the ground).
const BUILDINGS = [
  "M10 200V112H70V200",
  "M84 200V58L140 34V200",
  "M154 200V92H214V200",
  "M228 200V24H282V200",
  "M296 200V76L356 100V200",
  "M370 200V48H424V200",
  "M438 200V120H506V200",
]
const DETAILS = [
  "M10 134H70M10 156H70M10 178H70",
  "M102 50V200M121 42V200",
  "M154 114H214M154 136H214M154 158H214M154 180H214",
  "M246 24V200M264 24V200M255 24V6",
  "M296 108H356M296 132H356M296 156H356M296 180H356",
  "M370 72H424M370 96H424M370 120H424M370 144H424M370 168H424",
  "M460 120V200M483 120V200",
]

function Skyline() {
  return (
    <svg
      viewBox="0 0 520 200"
      fill="none"
      stroke="#9ACD32"
      aria-hidden="true"
      className="absolute bottom-0 right-0 h-full w-auto max-w-none"
    >
      {BUILDINGS.map((d, index) => (
        <motion.path
          key={d}
          d={d}
          strokeWidth={1.5}
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 1.1, delay: 0.2 + index * 0.08, ease: SMOOTH_EASE }}
        />
      ))}
      {DETAILS.map((d, index) => (
        <motion.path
          key={d}
          d={d}
          strokeWidth={0.75}
          initial={{ opacity: 0 }}
          animate={{ opacity: 0.55 }}
          transition={{ duration: 0.5, delay: 0.9 + index * 0.08 }}
        />
      ))}
    </svg>
  )
}

export function WelcomeBanner({ name, message, action, progress }: WelcomeBannerProps) {
  return (
    <section aria-label="Welcome" className="relative mt-12">
      <div className="relative overflow-hidden rounded-[6px] border border-white/10 border-b-2 border-b-[#9ACD32] bg-[linear-gradient(100deg,#0e0a18_35%,#1a2410)]">
        <div className="absolute inset-y-0 right-0 hidden w-[48%] overflow-hidden opacity-60 [mask-image:linear-gradient(to_right,transparent,black_40%)] sm:block">
          <Skyline />
        </div>
        <div className="relative min-h-60 p-6 sm:max-w-[54%] sm:p-8">
          <h1 className="text-2xl font-bold text-balance sm:text-3xl">Welcome back, {name}</h1>
          {progress ? (
            <div className="mt-5 max-w-sm">
              <div className="flex items-baseline justify-between gap-4">
                <p className="font-medium text-zinc-200">{progress.title}</p>
                <p className="text-sm tabular-nums text-zinc-300">{progress.percent}% done</p>
              </div>
              <div
                role="progressbar"
                aria-label={`${progress.title} progress`}
                aria-valuenow={progress.percent}
                aria-valuemin={0}
                aria-valuemax={100}
                className="mt-2.5 h-2 overflow-hidden rounded-full bg-white/15"
              >
                <motion.div
                  className="h-full origin-left rounded-full bg-[#9ACD32]"
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: progress.percent / 100 }}
                  transition={{ duration: 0.9, delay: 0.4, ease: SMOOTH_EASE }}
                />
              </div>
            </div>
          ) : (
            <p className="mt-3 text-zinc-300">{message}</p>
          )}
          {action && (
            <Link
              href={action.href}
              className="group mt-6 inline-flex min-h-11 items-center gap-2 rounded-[6px] bg-[#9ACD32] px-5 text-sm font-semibold text-[#0A0E04] transition-colors hover:bg-[#a6d93f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9ACD32]"
            >
              {action.label}
              <ArrowRight className="size-4 transition-transform group-hover:translate-x-1 motion-reduce:transform-none" aria-hidden="true" />
            </Link>
          )}
        </div>
      </div>
      {/* Outside the clipped box, so the hat can rise above the top edge. */}
      <motion.div
        className="pointer-events-none absolute -bottom-3 right-6 hidden select-none sm:block lg:right-12"
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7, delay: 0.35, ease: SMOOTH_EASE }}
      >
        <ChatBot size={272} className="size-56 lg:size-[272px]" />
      </motion.div>
    </section>
  )
}
