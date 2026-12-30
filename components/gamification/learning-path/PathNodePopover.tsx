"use client"

import { useEffect, useRef } from "react"
import Link from "next/link"
import { ArrowRight, CheckCircle2, Clock, Lock, X, Zap } from "lucide-react"
import type { LearningPathNode } from "@/lib/gamification/learning-path"
import { getMediaUrl } from "@/lib/utils"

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
  side: "left" | "right"
  isPinned: boolean
  onClose: () => void
  onPointerEnter?: () => void
  onPointerLeave?: () => void
  id?: string
}

export function PathNodePopover({
  node,
  slug,
  hasAccess,
  side,
  isPinned,
  onClose,
  onPointerEnter,
  onPointerLeave,
  id,
}: PathNodePopoverProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const isLocked = node.state === "locked"
  const popoverId = id || `popover-${node.id}`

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

  const sidePositionClasses =
    side === "right"
      ? "md:left-[calc(100%+14px)] md:top-1/2 md:-translate-y-1/2 md:before:content-[''] md:before:absolute md:before:inset-y-0 md:before:-left-4 md:before:w-4"
      : "md:right-[calc(100%+14px)] md:top-1/2 md:-translate-y-1/2 md:before:content-[''] md:before:absolute md:before:inset-y-0 md:before:-right-4 md:before:w-4"

  const scrimFrom = isLocked ? "from-[#110F18] via-[#110F18]/40" : "from-[#101412] via-[#101412]/35"

  return (
    <div
      ref={containerRef}
      id={popoverId}
      role="dialog"
      aria-label={node.title}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      className={`mt-4 md:mt-0 md:absolute ${sidePositionClasses} w-[min(296px,calc(100vw-2rem))] md:w-[258px] rounded-2xl overflow-hidden border shadow-2xl z-30 transition-opacity duration-200 motion-reduce:transition-none ${
        isLocked
          ? "bg-[#110F18] border-zinc-700/90"
          : "bg-[#101412] border-[#9ACD32]/55 shadow-[0_14px_40px_rgba(0,0,0,0.65)]"
      }`}
    >
      <div className="relative aspect-video w-full overflow-hidden bg-zinc-950">
        <img
          src={getMediaUrl(node.thumbnailUrl)}
          alt={node.title}
          loading="lazy"
          className={`w-full h-full object-cover ${isLocked ? "grayscale opacity-45" : ""}`}
        />
        <div
          aria-hidden="true"
          className={`absolute inset-0 bg-gradient-to-t ${scrimFrom} to-transparent`}
        />

        <span
          className={`absolute top-2.5 left-2.5 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full font-mono border backdrop-blur-sm ${
            isLocked
              ? "bg-zinc-950/85 text-zinc-200 border-zinc-700"
              : "bg-zinc-950/80 text-[#9ACD32] border-[#9ACD32]/40"
          }`}
        >
          {KIND_LABELS[node.kind]}
        </span>

        <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
          {node.xpReward && !isLocked ? (
            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-zinc-950/85 text-[#9ACD32] border border-[#9ACD32]/40 backdrop-blur-sm">
              <Zap className="w-3 h-3" aria-hidden="true" />
              +{node.xpReward} XP
            </span>
          ) : isLocked ? (
            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-zinc-950/85 text-zinc-300 border border-zinc-700 backdrop-blur-sm">
              <Lock className="w-3 h-3" aria-hidden="true" />
              Locked
            </span>
          ) : null}

          {isPinned && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close lesson details"
              className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-zinc-950/85 border border-zinc-700/80 text-zinc-200 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9ACD32]"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="absolute bottom-2 left-2.5 flex items-center gap-1.5">
          {node.state === "completed" ? (
            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#9ACD32]/20 text-[#d8f39e] border border-[#9ACD32]/45 backdrop-blur-sm">
              <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
              Completed
            </span>
          ) : node.durationMinutes && node.durationMinutes > 0 ? (
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-zinc-950/80 text-zinc-200 border border-zinc-700/80 backdrop-blur-sm">
              <Clock className="w-3 h-3" aria-hidden="true" />
              {node.durationMinutes}m
            </span>
          ) : node.isPreview && !hasAccess ? (
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-200 border border-blue-400/40 backdrop-blur-sm">
              Free Preview
            </span>
          ) : null}
        </div>
      </div>

      <div className="p-3.5 space-y-2.5">
        <div>
          <h4 className="text-sm font-bold text-white leading-snug line-clamp-2">
            {node.title}
          </h4>
          <p className="text-xs text-zinc-400 mt-1 leading-snug">{node.subtitle}</p>
        </div>

        {isLocked ? (
          <div className="space-y-2.5">
            <div className="flex items-start gap-2 rounded-xl bg-amber-500/10 border border-amber-500/30 p-2.5 text-[11px] text-amber-200 leading-relaxed">
              <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-400" aria-hidden="true" />
              <span>{node.lockReason || "Complete the previous stage to unlock this item."}</span>
            </div>
            <Link
              href={node.blockingHref || `/courses/${slug}`}
              className="flex items-center justify-center gap-2 w-full min-h-[44px] px-3.5 py-2 rounded-xl text-[11px] font-bold uppercase tracking-wider bg-zinc-800 text-white border border-zinc-700 hover:bg-zinc-700 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9ACD32]"
            >
              <span>{hasAccess ? "Jump to Required Stage" : "View Course Enrollment"}</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
          </div>
        ) : (
          <Link
            href={node.href}
            className="flex items-center justify-center gap-2 w-full min-h-[44px] px-3.5 py-2 rounded-xl text-[11px] font-bold uppercase tracking-wider bg-[#9ACD32] text-[#0A0E04] shadow-[0_4px_0_#6B921E] hover:bg-[#a6d93f] active:translate-y-[2px] active:shadow-[0_2px_0_#6B921E] transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#101412] motion-reduce:transition-none"
          >
            <span>{getActionLabel(node, hasAccess)}</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
        )}
      </div>
    </div>
  )
}
