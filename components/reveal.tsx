"use client"

import { motion, MotionConfig } from "framer-motion"
import type { ReactNode } from "react"

export const SMOOTH_EASE = [0.22, 1, 0.36, 1] as const

interface RevealProps {
  children: ReactNode
  className?: string
  delay?: number
  from?: "bottom" | "left" | "right"
}

const OFFSETS = {
  bottom: { y: 48 },
  left: { x: -48 },
  right: { x: 48 },
}

/** Fades and slides its children in the first time they scroll into view. */
export function Reveal({ children, className, delay = 0, from = "bottom" }: RevealProps) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, ...OFFSETS[from] }}
      whileInView={{ opacity: 1, x: 0, y: 0 }}
      viewport={{ once: true, amount: 0.15 }}
      transition={{ duration: 0.9, delay, ease: SMOOTH_EASE }}
    >
      {children}
    </motion.div>
  )
}

/** Turns off movement for visitors who ask their device for reduced motion. Fades still play. */
export function MotionPreferences({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>
}
