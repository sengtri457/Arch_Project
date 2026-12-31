"use client"

import { useId, type PointerEvent } from "react"
import { BookOpen, Building2, Flame, Image as ImageIcon, Keyboard, ListChecks, Pencil, Stamp, Trophy, type LucideIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import "./play.css"

const ICONS: Record<string, LucideIcon> = {
  "first-lesson": Pencil,
  "quiz-ace": ListChecks,
  "studio-reviewed": Stamp,
  "streak-7": Flame,
  "hotkey-hero": Keyboard,
  "jam-entry": ImageIcon,
  "jam-winner": Trophy,
  "portfolio-ready": BookOpen,
}
const octagon = (inset: number) => {
  const a = inset
  const b = 100 - inset
  const c = 30 + inset * 0.4
  const d = 70 - inset * 0.4
  return `M${c} ${a}H${d}L${b} ${c}V${d}L${d} ${b}H${c}L${a} ${d}V${c}Z`
}

interface MedallionProps {
  badgeId: string
  /** 0 to 1. Below 1 the badge is an outline that fills as the student gets closer. */
  progress?: number
  className?: string
}

/** The badge itself. Skill badges (`skill:<course>`) use the building icon. */
export function Medallion({ badgeId, progress = 1, className }: MedallionProps) {
  const id = useId()
  const Icon = ICONS[badgeId] ?? Building2
  const earned = progress >= 1
  return (
    <span className={cn("relative inline-flex h-16 w-16 shrink-0 items-center justify-center", className)} aria-hidden="true">
      <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full">
        {earned ? (
          <>
            <defs>
              <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#e2f7ab" />
                <stop offset="0.45" stopColor="#9acd32" />
                <stop offset="1" stopColor="#4f7113" />
              </linearGradient>
            </defs>
            <path d={octagon(2)} fill={`url(#${id})`} />
            <path d={octagon(10)} fill="#12180a" />
            <path d={octagon(15)} fill="none" stroke="#9acd32" strokeOpacity="0.45" />
          </>
        ) : (
          <>
            <path d={octagon(4)} fill="#0c0c12" stroke="#3f3f46" strokeWidth="3" strokeDasharray="5 4" />
            {progress > 0 && (
              <path d={octagon(4)} fill="none" stroke="#9acd32" strokeWidth="4" pathLength={1} strokeDasharray={`${progress} 1`} />
            )}
          </>
        )}
      </svg>
      <Icon className={cn("relative h-[38%] w-[38%]", earned ? "text-[#c4ec6a]" : "text-zinc-500")} strokeWidth={1.75} />
    </span>
  )
}

/** Large badge for its own page. It turns into view, then tilts toward the pointer. */
export function BadgeStage({ badgeId }: { badgeId: string }) {
  const tilt = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    const box = e.currentTarget.getBoundingClientRect()
    const x = (e.clientX - box.left) / box.width - 0.5
    const y = (e.clientY - box.top) / box.height - 0.5
    e.currentTarget.style.setProperty("--tilt", `rotateX(${-y * 34}deg) rotateY(${x * 34}deg)`)
  }
  return (
    <div
      className="p-6 [perspective:700px]"
      onPointerMove={tilt}
      onPointerLeave={(e) => e.currentTarget.style.setProperty("--tilt", "none")}
    >
      <div className="play-turn">
        <div className="transition-transform duration-200 ease-out [transform:var(--tilt,none)]">
          <Medallion badgeId={badgeId} className="h-48 w-48 drop-shadow-[0_18px_40px_rgba(154,205,50,0.28)] sm:h-56 sm:w-56" />
        </div>
      </div>
    </div>
  )
}
