import type { CSSProperties } from "react"
import { cn } from "@/lib/utils"

const COLS = 12
const FLOORS = 4
const WINDOWS = COLS * FLOORS

/** A building at dusk. `progress` (0 to 1) sets how many of its 48 windows are lit. */
export function Facade({ progress, live = false, className }: { progress: number; live?: boolean; className?: string }) {
  const lit = Math.floor(Math.min(1, Math.max(0, progress)) * WINDOWS)
  return (
    <div aria-hidden="true" className={cn("overflow-hidden bg-[#0a0d24]", className)}>
    {/* Sky and street run past the viewBox, so any box shape shows the whole building. */}
    <svg viewBox="0 0 400 240" preserveAspectRatio="xMidYMax meet" className="block h-full w-full overflow-visible">
      <defs>
        <linearGradient id="play-dusk" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0a0d24" />
          <stop offset="0.55" stopColor="#33284f" />
          <stop offset="0.85" stopColor="#a5583f" />
          <stop offset="1" stopColor="#e09a55" />
        </linearGradient>
      </defs>
      <rect x="-400" y="-200" width="1200" height="440" fill="#0a0d24" />
      <rect x="-400" width="1200" height="216" fill="url(#play-dusk)" />
      {/* Neighbours */}
      <path d="M-400 216V150h330v-34h62v52h40v48zM372 216v-74h46v-40h70v62h312v52z" fill="#151326" />
      {/* Slabs, columns and roof */}
      <rect x="44" y="52" width="312" height="164" fill="#0d0e1a" />
      <rect x="36" y="46" width="328" height="6" fill="#23243a" />
      <rect x="250" y="30" width="58" height="16" fill="#1a1b2d" />
      {Array.from({ length: WINDOWS }, (_, i) => {
        // The ground floor lights first, then the building fills upward.
        const floor = Math.floor(i / COLS)
        const isLit = i < lit
        const isNow = live && i === lit
        return (
          <rect
            key={i}
            x={52 + (i % COLS) * 25}
            y={156 - floor * 33}
            width="20"
            height="25"
            fill={isLit || isNow ? "#f5c76b" : "#1a1c2e"}
            fillOpacity={isLit ? 0.72 + ((i * 7) % 5) * 0.07 : 1}
            className={isLit ? "play-window" : isNow ? "play-window-now" : undefined}
            style={{ "--d": `${200 + i * 22}ms` } as CSSProperties}
          />
        )
      })}
      {/* Ground floor and street */}
      <rect x="44" y="186" width="312" height="30" fill="#141525" />
      <rect x="182" y="190" width="36" height="26" fill="#f5c76b" fillOpacity={lit > 0 ? 0.9 : 0.12} />
      <path d="M200 190v26" stroke="#0d0e1a" strokeWidth="2" />
      <rect x="-400" y="216" width="1200" height="24" fill="#0b0b14" />
      {lit > 0 && <path d="M178 216h44l26 24h-96z" fill="#f5c76b" fillOpacity="0.16" />}
    </svg>
    </div>
  )
}
