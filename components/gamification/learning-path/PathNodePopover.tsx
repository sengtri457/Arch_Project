"use client"

import { useEffect, useRef } from "react"
import Link from "next/link"
import { ArrowRight, Lock, X } from "lucide-react"
import type { LearningPathNode } from "@/lib/gamification/learning-path"
import { getMediaUrl } from "@/lib/utils"

const KIND_LABELS: Record<LearningPathNode["kind"], string> = {
  lesson: "Video lesson",
  exercise: "Studio lab",
  quiz: "Chapter quiz",
  milestone: "Stage trophy",
}

function getActionLabel(node: LearningPathNode, hasAccess: boolean): string {
  if (node.kind === "lesson" && node.isPreview && !hasAccess) return "Watch free preview"
  if (node.kind === "lesson") {
    return node.state === "completed" ? "Review lesson" : "Start lesson"
  }
  if (node.kind === "exercise") {
    return node.state === "completed" ? "View submission" : "Open studio lab"
  }
  if (node.kind === "quiz") {
    return node.state === "completed" ? "Review quiz" : "Take chapter quiz"
  }
  return node.state === "completed" ? "Review stage" : "Open stage"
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

  const details = [
    KIND_LABELS[node.kind],
    node.subtitle !== KIND_LABELS[node.kind] ? node.subtitle : null,
    node.xpReward && !isLocked ? `${node.xpReward} XP` : null,
  ].filter(Boolean)

  return (
    <div
      ref={containerRef}
      id={popoverId}
      role="dialog"
      aria-label={node.title}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      className={`md:absolute ${sidePositionClasses} w-full max-w-sm rounded-2xl border border-white/15 bg-[#151021] shadow-[0_20px_50px_rgba(0,0,0,0.6)] z-30 animate-in fade-in zoom-in-95 duration-200 motion-reduce:animate-none md:w-72`}
    >
      <div className="relative aspect-video overflow-hidden rounded-t-2xl bg-[#0e0a18]">
        <img
          src={getMediaUrl(node.thumbnailUrl)}
          alt=""
          loading="lazy"
          className={`size-full object-cover ${isLocked ? "opacity-40 grayscale" : ""}`}
        />
        {isPinned && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close lesson details"
            className="absolute right-2 top-2 inline-flex size-10 cursor-pointer items-center justify-center rounded-full bg-black/70 text-white transition-colors hover:bg-black focus-visible:outline-2 focus-visible:outline-[#9ACD32]"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="p-4">
        <h3 className="line-clamp-2 text-base font-semibold leading-snug text-white">{node.title}</h3>
        <p className="mt-1 text-sm leading-relaxed text-zinc-400">{details.join(" · ")}</p>

        {isLocked ? (
          <>
            <p className="mt-3 flex items-start gap-2 text-sm leading-relaxed text-zinc-200">
              <Lock className="mt-1 size-3.5 shrink-0 text-amber-300" aria-hidden="true" />
              {node.lockReason || "Complete the previous stage to unlock this."}
            </p>
            <Link
              href={node.blockingHref || `/courses/${slug}`}
              className="mt-4 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-white/20 px-4 text-sm font-semibold text-white transition-colors hover:border-white/40 hover:bg-white/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9ACD32]"
            >
              {hasAccess ? "Go to required stage" : "See how to enroll"}
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </>
        ) : (
          <Link
            href={node.href}
            className="mt-4 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#9ACD32] px-4 text-sm font-semibold text-[#0A0E04] transition duration-200 hover:bg-[#aede46] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            {getActionLabel(node, hasAccess)}
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        )}
      </div>
    </div>
  )
}
