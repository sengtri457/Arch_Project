"use client"

import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { ArrowRight, CheckCircle2, X } from "lucide-react"
import { Button } from "@/components/ui/button"

interface UnlockCelebrationBannerProps {
  visible: boolean
  xpAwarded: number
  unlockedModuleTitle?: string | null
  onContinueNext?: () => void
  onDismiss: () => void
}

export function UnlockCelebrationBanner({
  visible,
  xpAwarded,
  unlockedModuleTitle,
  onContinueNext,
  onDismiss,
}: UnlockCelebrationBannerProps) {
  const prefersReducedMotion = useReducedMotion()

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          role="status"
          initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: -12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
          transition={{ duration: prefersReducedMotion ? 0 : 0.25 }}
          className="bg-[#9ACD32]/12 border border-[#9ACD32]/40 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3 min-w-0">
            <CheckCircle2 className="w-5 h-5 text-[#9ACD32] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-0.5 min-w-0">
              <p className="text-sm font-bold text-white">
                {unlockedModuleTitle ? `Unlocked: ${unlockedModuleTitle}` : "Progress recorded"}
                {xpAwarded > 0 ? ` (+${xpAwarded} XP)` : ""}
              </p>
              <p className="text-xs text-zinc-300">
                {unlockedModuleTitle
                  ? "Your next chapter is ready to watch now."
                  : "Keep completing lessons, exercises, and chapter quizzes to unlock the next stage."}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {unlockedModuleTitle && onContinueNext && (
              <Button
                type="button"
                size="sm"
                onClick={onContinueNext}
                className="min-h-[44px] sm:min-h-[38px] px-4 rounded-xl text-xs font-bold cursor-pointer"
                style={{ backgroundColor: "#9ACD32", color: "#000" }}
              >
                Continue to Next Chapter
                <ArrowRight className="w-3.5 h-3.5 ml-1.5" aria-hidden="true" />
              </Button>
            )}
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Dismiss notification"
              className="min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] flex items-center justify-center rounded-xl text-zinc-300 hover:text-white hover:bg-zinc-800/70 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9ACD32]"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
