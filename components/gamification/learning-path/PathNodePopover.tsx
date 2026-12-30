"use client"

import { useEffect, useRef } from "react"
import Link from "next/link"
import { ArrowRight, Lock, X, Zap } from "lucide-react"
import type { LearningPathNode } from "@/lib/gamification/learning-path"

const KIND_LABELS: Record<LearningPathNode["kind"], string> = {
  lesson: "Video Lesson",
  exercise: "Studio Lab",
  quiz: "Chapter Quiz",
  milestone: "Stage Trophy",
}

function getActionLabel(node: LearningPathNode, hasAccess: boolean): string {
  if (node.kind === "lesson" && node.isPreview && !hasAccess) return "Preview Free Lesson"
  if (node.kind === "lesson") {
    return node.state === "completed" ? "Review Lesson" : "Start Lesson"
  }
  if (node.kind === "exercise") {
    return node.state === "completed" ? "View Submission" : "Open Studio Lab"
  }
  if (node.kind === "quiz") {
    return node.state === "completed" ? "Review Quiz" : "Take Chapter Quiz"
  }
  return node.state === "completed" ? "Review Stage" : "Open Stage"
}

export interface PathNodePopoverProps {
  node: LearningPathNode
  slug: string
  hasAccess: boolean
  onClose: () => void
}

export function PathNodePopover({
  node,
  slug,
  hasAccess,
  onClose,
}: PathNodePopoverProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const isLocked = node.state === "locked"

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose()
      }
    }

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null
      if (!target || !containerRef.current) return
      if (containerRef.current.contains(target)) return
      if (target.closest(`[data-node-trigger="${node.id}"]`)) return
      onClose()
    }

    document.addEventListener("keydown", handleKeyDown)
    document.addEventListener("pointerdown", handlePointerDown)
    return () => {
      document.removeEventListener("keydown", handleKeyDown)
      document.removeEventListener("pointerdown", handlePointerDown)
    }
  }, [node.id, onClose])

  return (
    <div
      ref={containerRef}
      id={`popover-${node.id}`}
      role="dialog"
      aria-label={node.title}
      className={`mt-4 w-[min(304px,calc(100vw-2rem))] rounded-2xl border p-4 shadow-2xl z-30 transition-opacity duration-200 ${
        isLocked
          ? "bg-[#110F18] border-zinc-700/90"
          : "bg-[#101412] border-[#9ACD32]/50"
      }`}
    >
      <div className="flex items-start justify-between gap-2 mb-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={`text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full font-mono border ${
              isLocked
                ? "bg-zinc-900 text-zinc-300 border-zinc-700"
                : "bg-[#9ACD32]/15 text-[#9ACD32] border-[#9ACD32]/35"
            }`}
          >
            {KIND_LABELS[node.kind]}
          </span>
          {node.xpReward && !isLocked && (
            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-1 rounded-full bg-zinc-900 text-[#9ACD32] border border-zinc-800">
              <Zap className="w-3 h-3" aria-hidden="true" />
              +{node.xpReward} XP
            </span>
          )}
          {node.isPreview && !hasAccess && (
            <span className="text-[10px] font-bold px-2 py-1 rounded-full bg-blue-500/15 text-blue-300 border border-blue-500/30">
              Preview
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close lesson details"
          className="inline-flex items-center justify-center w-9 h-9 -mr-1.5 -mt-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800/80 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9ACD32]"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      <h4 className="text-sm font-bold text-white leading-snug">{node.title}</h4>
      <p className="text-xs text-zinc-400 mt-1 leading-relaxed">{node.subtitle}</p>

      {isLocked ? (
        <div className="mt-4 space-y-3">
          <div className="flex items-start gap-2 rounded-xl bg-amber-500/10 border border-amber-500/30 p-3 text-xs text-amber-200 leading-relaxed">
            <Lock className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" aria-hidden="true" />
            <span>{node.lockReason || "Complete the previous stage to unlock this item."}</span>
          </div>
          <Link
            href={node.blockingHref || `/courses/${slug}`}
            className="flex items-center justify-center gap-2 w-full min-h-[44px] px-4 py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider bg-zinc-800 text-white border border-zinc-700 hover:bg-zinc-700 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9ACD32]"
          >
            <span>{hasAccess ? "Jump to Required Stage" : "View Course Enrollment"}</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        </div>
      ) : (
        <Link
          href={node.href}
          className="mt-4 flex items-center justify-center gap-2 w-full min-h-[44px] px-4 py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider bg-[#9ACD32] text-[#0A0E04] shadow-[0_4px_0_#6B921E] hover:bg-[#a6d93f] active:translate-y-[2px] active:shadow-[0_2px_0_#6B921E] transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#101412] motion-reduce:transition-none"
        >
          <span>{getActionLabel(node, hasAccess)}</span>
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </Link>
      )}
    </div>
  )
}
