"use client"

import { useEffect, useState, type CSSProperties } from "react"
import { cn } from "@/lib/utils"

const ROWS = [
  ["Q", "W", "E", "R", "T", "Y", "U", "I", "O", "P"],
  ["A", "S", "D", "F", "G", "H", "J", "K", "L"],
  ["Shift", "Z", "X", "C", "V", "B", "N", "M"],
  ["Ctrl", "Alt", "Space"],
]
const WIDTH: Record<string, number> = { Shift: 1.8, Ctrl: 1.6, Alt: 1.6, Space: 6 }
const MODIFIERS: Record<string, string> = { Control: "Ctrl", Meta: "Ctrl", Alt: "Alt", Shift: "Shift" }

function keyName(e: KeyboardEvent): string | null {
  if (MODIFIERS[e.key]) return MODIFIERS[e.key]
  if (e.code === "Space") return "Space"
  return /^Key([A-Z])$/.exec(e.code)?.[1] ?? null
}

/** Keys the visitor is holding down right now. */
function useHeldKeys(): Set<string> {
  const [held, setHeld] = useState<Set<string>>(() => new Set())
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const name = keyName(e)
      if (name && !e.repeat) setHeld((prev) => new Set(prev).add(name))
    }
    const clear = () => setHeld(new Set())
    const up = (e: KeyboardEvent) => {
      // macOS sends no keyup for letters released while Cmd is down.
      if (e.key === "Meta") return clear()
      const name = keyName(e)
      if (!name) return
      setHeld((prev) => {
        const next = new Set(prev)
        next.delete(name)
        return next
      })
    }
    window.addEventListener("keydown", down)
    window.addEventListener("keyup", up)
    window.addEventListener("blur", clear)
    return () => {
      window.removeEventListener("keydown", down)
      window.removeEventListener("keyup", up)
      window.removeEventListener("blur", clear)
    }
  }, [])
  return held
}

export interface KeyboardFlash {
  id: number
  /** The right shortcut, lit in green. */
  right: string
  /** What the student pressed, lit in amber when it was wrong. */
  wrong?: string
}

/** A picture of the keyboard that follows real key presses. Decorative: results are also given as text. */
export function Keyboard({ flash, wave, className }: { flash?: KeyboardFlash; wave?: boolean; className?: string }) {
  const held = useHeldKeys()
  const right = new Set(flash?.right.split("+"))
  const wrong = new Set(flash?.wrong?.split("+"))
  return (
    <div aria-hidden="true" className={cn("mx-auto grid w-full max-w-xl select-none gap-2", wave && "play-wave", className)}>
      {ROWS.map((row, r) => (
        <div key={r} className="flex justify-center gap-1.5" style={{ paddingInline: r === 1 ? "3%" : 0 }}>
          {row.map((name, i) => {
            const tone = right.has(name) ? "right" : wrong.has(name) ? "wrong" : null
            return (
              <span
                key={name}
                data-down={held.has(name)}
                className="play-cap h-10 min-w-0 text-xs sm:h-11 sm:text-sm"
                style={{ flex: WIDTH[name] ?? 1, "--i": i + r } as CSSProperties}
              >
                {name}
                {tone && flash && (
                  <span key={flash.id} data-tone={tone} className="play-cap-flash">
                    {name}
                  </span>
                )}
              </span>
            )
          })}
        </div>
      ))}
    </div>
  )
}
