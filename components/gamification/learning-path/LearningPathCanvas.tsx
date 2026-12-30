"use client"

import { useState } from "react"
import Link from "next/link"
import {
  BookOpen,
  Check,
  CheckCircle2,
  ClipboardCheck,
  FlaskConical,
  Lock,
  Play,
  Trophy,
} from "lucide-react"
import type {
  LearningPathNode,
  LearningPathUnit,
} from "@/lib/gamification/learning-path"
import { PathNodePopover } from "./PathNodePopover"

const NODE_ROW_HEIGHT = 136
const SVG_HALF_WIDTH = 140
const SVG_WIDTH = SVG_HALF_WIDTH * 2

export interface LearningPathCanvasProps {
  slug: string
  units: LearningPathUnit[]
  hasAccess: boolean
}

function renderNodeIcon(node: LearningPathNode) {
  if (node.kind === "milestone") {
    return (
      <div className="flex flex-col items-center justify-center leading-none">
        {node.state === "locked" ? (
          <Lock className="w-5 h-5" aria-hidden="true" />
        ) : (
          <Trophy className="w-5 h-5" aria-hidden="true" />
        )}
        <span className="text-[11px] font-bold font-mono mt-0.5">
          {String(node.stepNumber ?? "").padStart(2, "0")}
        </span>
      </div>
    )
  }

  if (node.state === "locked") {
    return <Lock className="w-6 h-6" aria-hidden="true" />
  }
  if (node.kind === "lesson") {
    return node.state === "completed" ? (
      <Check className="w-7 h-7 stroke-[3]" aria-hidden="true" />
    ) : (
      <Play className="w-6 h-6 ml-0.5 fill-current" aria-hidden="true" />
    )
  }
  if (node.kind === "exercise") {
    return node.state === "completed" ? (
      <Check className="w-7 h-7 stroke-[3]" aria-hidden="true" />
    ) : (
      <FlaskConical className="w-6 h-6" aria-hidden="true" />
    )
  }
  return node.state === "completed" ? (
    <Check className="w-7 h-7 stroke-[3]" aria-hidden="true" />
  ) : (
    <ClipboardCheck className="w-6 h-6" aria-hidden="true" />
  )
}

function getNodeSurfaceClasses(node: LearningPathNode, isOpen: boolean): string {
  const ring = isOpen ? "ring-4 ring-[#9ACD32]/40 ring-offset-2 ring-offset-[#060010]" : ""
  if (node.state === "completed") {
    return `bg-[#9ACD32] text-[#0A0E04] shadow-[0_6px_0_#5F8418] hover:bg-[#a6d93f] active:translate-y-[3px] active:shadow-[0_3px_0_#5F8418] ${ring}`
  }
  if (node.state === "current") {
    return `bg-[#9ACD32] text-[#0A0E04] shadow-[0_6px_0_#5F8418,0_0_24px_rgba(154,205,50,0.35)] ring-4 ring-[#9ACD32]/35 ring-offset-4 ring-offset-[#060010] hover:bg-[#a6d93f] active:translate-y-[3px] active:shadow-[0_3px_0_#5F8418]`
  }
  if (node.state === "available") {
    return `bg-[#1B2413] text-[#C6EB71] border-2 border-[#9ACD32]/65 shadow-[0_6px_0_#3A5212] hover:bg-[#233018] active:translate-y-[3px] active:shadow-[0_3px_0_#3A5212] ${ring}`
  }
  return `bg-zinc-900 text-zinc-500 border-2 border-zinc-800 shadow-[0_6px_0_#0A0A0D] hover:bg-zinc-850 hover:text-zinc-400 active:translate-y-[3px] active:shadow-[0_3px_0_#0A0A0D] ${ring}`
}

function UnitConnectorSvg({ nodes }: { nodes: LearningPathNode[] }) {
  if (nodes.length < 2) return null
  const height = (nodes.length - 1) * NODE_ROW_HEIGHT

  return (
    <svg
      aria-hidden="true"
      viewBox={`0 0 ${SVG_WIDTH} ${height}`}
      className="hidden sm:block pointer-events-none absolute top-[70px] left-1/2 -translate-x-1/2 w-[280px] overflow-visible"
      style={{ height: `${height}px` }}
      preserveAspectRatio="none"
    >
      {nodes.slice(0, -1).map((fromNode, idx) => {
        const toNode = nodes[idx + 1]
        const x1 = SVG_HALF_WIDTH + fromNode.offsetPx
        const y1 = idx * NODE_ROW_HEIGHT
        const x2 = SVG_HALF_WIDTH + toNode.offsetPx
        const y2 = (idx + 1) * NODE_ROW_HEIGHT
        const midY = (y1 + y2) / 2
        const cleared = fromNode.state === "completed"

        return (
          <path
            key={`${fromNode.id}-${toNode.id}`}
            d={`M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`}
            fill="none"
            stroke={cleared ? "rgba(154, 205, 50, 0.55)" : "rgba(63, 63, 70, 0.65)"}
            strokeWidth={cleared ? 4 : 3}
            strokeDasharray={cleared ? undefined : "6 8"}
            strokeLinecap="round"
          />
        )
      })}
    </svg>
  )
}

export function LearningPathCanvas({
  slug,
  units,
  hasAccess,
}: LearningPathCanvasProps) {
  const [openNodeId, setOpenNodeId] = useState<string | null>(null)

  if (units.length === 0) {
    return (
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-10 text-center space-y-3">
        <BookOpen className="w-8 h-8 text-zinc-500 mx-auto" aria-hidden="true" />
        <p className="text-sm font-semibold text-white">No modules published yet</p>
        <p className="text-xs text-zinc-400">
          This course curriculum is still being prepared. Check back soon or explore other courses.
        </p>
        <Link
          href="/courses"
          className="inline-flex items-center justify-center min-h-[44px] px-5 py-2.5 rounded-xl text-xs font-bold bg-[#9ACD32] text-[#0A0E04] hover:bg-[#a6d93f] transition-colors cursor-pointer"
        >
          Browse Courses
        </Link>
      </div>
    )
  }

  return (
    <div className="space-y-12 pb-28 lg:pb-16">
      {units.map((unit) => {
        const isActive = unit.isActiveUnit && unit.unlocked
        const isCleared = unit.completed

        const bannerClasses = isActive
          ? "bg-[#9ACD32] text-[#0A0E04] border border-[#b4e052] border-b-4 border-b-[#5F8418]"
          : isCleared
          ? "bg-[#101C11] text-white border border-[#9ACD32]/40 border-b-4 border-b-[#3C5613]"
          : "bg-zinc-900/80 text-zinc-100 border border-zinc-800 border-b-4 border-b-zinc-950"

        const guideClasses = isActive
          ? "border-[#0A0E04]/25 bg-[#0A0E04]/10 text-[#0A0E04] hover:bg-[#0A0E04]/20"
          : isCleared
          ? "border-[#9ACD32]/40 bg-[#9ACD32]/10 text-[#9ACD32] hover:bg-[#9ACD32]/20"
          : "border-zinc-700 bg-zinc-950/60 text-zinc-200 hover:bg-zinc-800"

        return (
          <section
            key={unit.moduleId}
            aria-labelledby={`unit-heading-${unit.moduleId}`}
            className="space-y-4"
          >
            <div className={`rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-lg ${bannerClasses}`}>
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full font-mono ${
                      isActive
                        ? "bg-[#0A0E04]/15 text-[#0A0E04]"
                        : isCleared
                        ? "bg-[#9ACD32]/20 text-[#9ACD32]"
                        : "bg-zinc-800 text-zinc-300"
                    }`}
                  >
                    {unit.unitLabel}
                    {isActive ? " · Active" : ""}
                  </span>
                  {isCleared && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#9ACD32]">
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      Cleared
                    </span>
                  )}
                  {!unit.unlocked && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                      <Lock className="w-3 h-3" aria-hidden="true" />
                      Locked
                    </span>
                  )}
                </div>
                <h2
                  id={`unit-heading-${unit.moduleId}`}
                  className="text-lg sm:text-xl font-bold leading-tight"
                >
                  {unit.title}
                </h2>
                <p
                  className={`text-xs ${
                    isActive ? "text-[#192408]" : "text-zinc-400"
                  }`}
                >
                  {unit.completedLessonCount}/{unit.lessonCount} lessons
                  {unit.durationMinutes > 0 ? ` · ${unit.durationMinutes} min` : ""}
                  {!unit.unlocked && unit.lockReason ? ` · ${unit.lockReason}` : ""}
                </p>
              </div>

              <Link
                href={unit.guidebookHref}
                className={`inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl border text-xs font-bold uppercase tracking-wider shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${guideClasses}`}
              >
                <BookOpen className="w-4 h-4" aria-hidden="true" />
                <span>{isCleared ? "Review" : isActive ? "Guidebook" : "Stage Info"}</span>
              </Link>
            </div>

            <div className="relative flex flex-col items-center py-4">
              <UnitConnectorSvg nodes={unit.nodes} />

              <div className="relative z-10 flex flex-col items-center w-full">
                {unit.nodes.map((node) => {
                  const isOpen = openNodeId === node.id
                  const isMilestone = node.kind === "milestone"
                  const isCurrent = node.state === "current"
                  const sizeClasses = isMilestone
                    ? "w-[74px] h-[74px] rounded-2xl"
                    : "w-[68px] h-[68px] rounded-full"

                  return (
                    <div
                      key={node.id}
                      id={isCurrent ? "active-path-node" : undefined}
                      className="relative flex flex-col items-center w-full min-h-[136px] pt-9 justify-start scroll-mt-28"
                    >
                      <div
                        className="relative flex flex-col items-center translate-x-[calc(var(--node-offset)*0.68)] sm:translate-x-[var(--node-offset)] transition-transform duration-200 motion-reduce:transition-none"
                        style={{ "--node-offset": `${node.offsetPx}px` } as React.CSSProperties}
                      >
                        {isCurrent && !isOpen && (
                          <div
                            aria-hidden="true"
                            className="absolute top-[-34px] left-1/2 -translate-x-1/2 px-2.5 py-1 rounded-lg bg-[#090612] border border-[#9ACD32]/70 text-[#9ACD32] text-[10px] font-bold uppercase tracking-widest shadow-lg whitespace-nowrap animate-bounce motion-reduce:animate-none"
                          >
                            Start
                            <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-2.5 h-2.5 rotate-45 bg-[#090612] border-r border-b border-[#9ACD32]/70" />
                          </div>
                        )}

                        <button
                          type="button"
                          data-node-trigger={node.id}
                          onClick={() => setOpenNodeId(isOpen ? null : node.id)}
                          aria-expanded={isOpen}
                          aria-controls={isOpen ? `popover-${node.id}` : undefined}
                          aria-label={`${node.title} (${node.state})`}
                          className={`flex items-center justify-center transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-4 focus-visible:ring-offset-[#060010] motion-reduce:transition-none ${sizeClasses} ${getNodeSurfaceClasses(node, isOpen)}`}
                        >
                          {renderNodeIcon(node)}
                        </button>

                        {isCurrent && !isOpen && (
                          <span className="mt-2 max-w-[180px] text-center text-[11px] font-semibold text-zinc-200 leading-tight line-clamp-2">
                            {node.title}
                          </span>
                        )}
                      </div>

                      {isOpen && (
                        <div className="relative z-30 flex justify-center w-full pb-2">
                          <PathNodePopover
                            node={node}
                            slug={slug}
                            hasAccess={hasAccess}
                            onClose={() => setOpenNodeId(null)}
                          />
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          </section>
        )
      })}
    </div>
  )
}
