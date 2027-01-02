"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { motion } from "framer-motion"
import { BookOpen, Check, ClipboardCheck, FlaskConical, Lock, Play, Trophy } from "lucide-react"
import {
  getPopoverSide,
  type LearningPathNode,
  type LearningPathUnit,
} from "@/lib/gamification/learning-path"
import { cn, getMediaUrl } from "@/lib/utils"
import { PathNodePopover } from "./PathNodePopover"
import { StageBuilding } from "./StageBuilding"

// Must match the sm:h-32 row height below
const NODE_ROW_HEIGHT = 128
const SVG_HALF_WIDTH = 140
const SVG_WIDTH = SVG_HALF_WIDTH * 2
// CSS animation, so lessons still show if JavaScript is slow to load
const ENTER = "animate-in fade-in slide-in-from-bottom-4 duration-500 ease-out fill-mode-backwards motion-reduce:animate-none"
const HOVER_OPEN_DELAY_MS = 110
const HOVER_CLOSE_DELAY_MS = 180

export interface LearningPathStudentProfile {
  isAuthenticated: boolean
  displayName: string
  avatarUrl?: string | null
}

export interface LearningPathCanvasProps {
  slug: string
  units: LearningPathUnit[]
  hasAccess: boolean
  studentProfile?: LearningPathStudentProfile
  courseCompleted?: boolean
}

function NodeIcon({ node }: { node: LearningPathNode }) {
  if (node.state === "locked") return <Lock className="size-5" aria-hidden="true" />
  if (node.kind === "milestone") return <Trophy className="size-6" aria-hidden="true" />
  if (node.state === "completed") return <Check className="size-6 stroke-[2.5]" aria-hidden="true" />
  if (node.kind === "exercise") return <FlaskConical className="size-6" aria-hidden="true" />
  if (node.kind === "quiz") return <ClipboardCheck className="size-6" aria-hidden="true" />
  return <Play className="ml-0.5 size-5 fill-current" aria-hidden="true" />
}

const NODE_SURFACES: Record<LearningPathNode["state"], string> = {
  completed: "bg-[#24331a] text-[#b9e35c] hover:bg-[#2e4120]",
  current: "bg-[#9ACD32] text-[#0A0E04] hover:bg-[#aede46]",
  available: "bg-[#1b1726] text-zinc-100 ring-1 ring-inset ring-white/20 hover:bg-[#272137] hover:ring-white/40",
  locked: "bg-[#110d1b] text-zinc-500 ring-1 ring-inset ring-white/10 hover:text-zinc-300",
}

function UnitConnectorSvg({ nodes }: { nodes: LearningPathNode[] }) {
  if (nodes.length < 2) return null
  const height = (nodes.length - 1) * NODE_ROW_HEIGHT

  return (
    <svg
      aria-hidden="true"
      viewBox={`0 0 ${SVG_WIDTH} ${height}`}
      className="pointer-events-none absolute left-1/2 top-16 hidden w-[280px] -translate-x-1/2 overflow-visible sm:block"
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
        const d = `M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`

        return (
          <g key={`${fromNode.id}-${toNode.id}`} fill="none" strokeWidth={3} strokeLinecap="round">
            <path d={d} stroke="#2a2536" />
            {fromNode.state === "completed" && (
              <path d={d} stroke="#9ACD32" />
            )}
          </g>
        )
      })}
    </svg>
  )
}

function StudentBadge({ profile }: { profile: LearningPathStudentProfile }) {
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute -bottom-1 -right-1 flex size-7 items-center justify-center overflow-hidden rounded-full border-2 border-[#060010] bg-zinc-800 text-xs font-semibold text-white"
    >
      {profile.avatarUrl ? (
        <img src={profile.avatarUrl} alt="" className="size-full object-cover" />
      ) : (
        (profile.displayName || "S").trim().charAt(0).toUpperCase() || "S"
      )}
    </span>
  )
}

function NodeLabel({ node }: { node: LearningPathNode }) {
  const isLocked = node.state === "locked"
  const isCurrent = node.state === "current"
  const text = (
    <>
      {isCurrent && <span className="mb-0.5 block text-sm font-medium text-[#9ACD32]">Up next</span>}
      <span
        className={cn(
          "line-clamp-2 leading-snug transition-colors duration-200",
          isCurrent ? "text-lg font-semibold text-white" : "text-base font-medium",
          !isCurrent && (isLocked ? "text-zinc-400" : "text-zinc-100 group-hover/label:text-white")
        )}
      >
        {node.title}
      </span>
      <span className="mt-0.5 block text-sm text-zinc-400">{node.subtitle}</span>
    </>
  )
  // Always on the right: the building stands on the left
  const className =
    "group/label min-w-0 flex-1 sm:absolute sm:left-[calc(50%_+_var(--node-offset)_+_54px)] sm:right-0 sm:top-1/2 sm:-translate-y-1/2"

  // The round button is the keyboard target; the text is a larger area to click or tap
  return isLocked ? (
    <div className={className}>{text}</div>
  ) : (
    <Link href={node.href} tabIndex={-1} className={className}>
      {text}
    </Link>
  )
}

function StageHeader({ unit }: { unit: LearningPathUnit }) {
  const pct = unit.lessonCount > 0 ? Math.round((unit.completedLessonCount / unit.lessonCount) * 100) : 0
  const isActive = unit.isActiveUnit && unit.unlocked

  return (
    <div
      className={cn(
        ENTER,
        "overflow-hidden rounded-[6px] border bg-[#0e0a18] sm:flex",
        isActive ? "border-[#9ACD32]/40" : "border-white/10"
      )}
    >
      <div className="aspect-video shrink-0 overflow-hidden bg-[#171223] sm:aspect-auto sm:w-64 lg:w-80">
        <img
          src={getMediaUrl(unit.coverImage)}
          alt=""
          className={cn("size-full object-cover", !unit.unlocked && "opacity-40 grayscale")}
        />
      </div>

      <div className="min-w-0 flex-1 p-5 sm:p-6">
        <p className="flex items-center gap-1.5 text-sm text-zinc-400">
          Stage {unit.orderIndex}
          {unit.completed && (
            <span className="inline-flex items-center gap-1 text-[#9ACD32]">
              <Check className="size-4" aria-hidden="true" />
              Complete
            </span>
          )}
          {!unit.unlocked && (
            <span className="inline-flex items-center gap-1">
              <Lock className="size-3.5" aria-hidden="true" />
              Locked
            </span>
          )}
        </p>
        <h2
          id={`unit-heading-${unit.moduleId}`}
          className="mt-1 text-xl font-semibold leading-tight text-white text-balance sm:text-2xl"
        >
          {unit.title}
        </h2>

        {unit.unlocked ? (
          <div
            role="progressbar"
            aria-label={`Stage ${unit.orderIndex} lessons`}
            aria-valuenow={pct}
            aria-valuemin={0}
            aria-valuemax={100}
            className="mt-4 h-1.5 overflow-hidden rounded-full bg-white/10"
          >
            <div
              className="h-full origin-left rounded-full bg-[#9ACD32] transition-transform duration-700 ease-out motion-reduce:transition-none"
              style={{ transform: `scaleX(${pct / 100})` }}
            />
          </div>
        ) : (
          unit.lockReason && <p className="mt-2 text-sm leading-relaxed text-zinc-300">{unit.lockReason}</p>
        )}

        <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <p className="text-sm tabular-nums text-zinc-400">
            {unit.completedLessonCount} of {unit.lessonCount} lessons
            {unit.durationMinutes > 0 ? `, ${unit.durationMinutes} min` : ""}
          </p>
          <Link
            href={unit.guidebookHref}
            className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-zinc-200 underline-offset-4 transition-colors hover:text-[#9ACD32] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9ACD32]"
          >
            <BookOpen className="size-4" aria-hidden="true" />
            {unit.completed ? "Review stage" : "Stage guide"}
          </Link>
        </div>
      </div>
    </div>
  )
}

export function LearningPathCanvas({
  slug,
  units,
  hasAccess,
  studentProfile,
  courseCompleted = false,
}: LearningPathCanvasProps) {
  const router = useRouter()
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null)
  const [pinnedNodeId, setPinnedNodeId] = useState<string | null>(null)

  const openTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastPointerTypeRef = useRef<string>("mouse")

  const clearTimers = useCallback(() => {
    if (openTimerRef.current) {
      clearTimeout(openTimerRef.current)
      openTimerRef.current = null
    }
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current)
      closeTimerRef.current = null
    }
  }, [])

  useEffect(() => clearTimers, [clearTimers])

  const cancelClose = useCallback(() => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current)
      closeTimerRef.current = null
    }
  }, [])

  const scheduleOpen = useCallback((nodeId: string) => {
    cancelClose()
    if (openTimerRef.current) clearTimeout(openTimerRef.current)
    openTimerRef.current = setTimeout(() => {
      setHoveredNodeId(nodeId)
      openTimerRef.current = null
    }, HOVER_OPEN_DELAY_MS)
  }, [cancelClose])

  const scheduleClose = useCallback((nodeId: string) => {
    if (openTimerRef.current) {
      clearTimeout(openTimerRef.current)
      openTimerRef.current = null
    }
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current)
    closeTimerRef.current = setTimeout(() => {
      setHoveredNodeId((prev) => (prev === nodeId ? null : prev))
      closeTimerRef.current = null
    }, HOVER_CLOSE_DELAY_MS)
  }, [])

  const closePopover = useCallback(() => {
    clearTimers()
    setPinnedNodeId(null)
    setHoveredNodeId(null)
  }, [clearTimers])

  const avatarTargetNodeId = useMemo(() => {
    const allNodes = units.flatMap((u) => u.nodes)
    const currentNode = allNodes.find((n) => n.state === "current")
    if (currentNode) return currentNode.id
    if (courseCompleted && units.length > 0) {
      const lastUnit = units[units.length - 1]
      const lastMilestone = [...lastUnit.nodes].reverse().find((n) => n.kind === "milestone")
      return lastMilestone?.id ?? null
    }
    return null
  }, [units, courseCompleted])

  if (units.length === 0) {
    return (
      <div className="rounded-2xl border border-white/10 bg-[#0e0a18] p-10 text-center">
        <p className="text-lg font-semibold text-white">No lessons published yet</p>
        <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-zinc-400">
          This course is still being prepared. Check back soon, or look at the other courses.
        </p>
        <Link
          href="/courses"
          className="mt-5 inline-flex min-h-11 items-center justify-center rounded-xl bg-[#9ACD32] px-5 text-sm font-semibold text-[#0A0E04] transition-colors hover:bg-[#aede46]"
        >
          Browse courses
        </Link>
      </div>
    )
  }

  return (
    <div className="space-y-14 pb-28 lg:pb-16">
      {units.map((unit) => (
        <section key={unit.moduleId} aria-labelledby={`unit-heading-${unit.moduleId}`}>
          <StageHeader unit={unit} />

          <StageBuilding
            unit={unit}
            highlightedNodeId={pinnedNodeId ?? hoveredNodeId}
            className="mt-6 grid grid-cols-[1fr_1fr] items-center gap-5 md:hidden"
          />

          <div className="relative mt-6 md:min-h-[460px]">
            <div className="absolute inset-y-0 left-0 hidden w-60 md:block">
              <StageBuilding
                unit={unit}
                highlightedNodeId={pinnedNodeId ?? hoveredNodeId}
                className="sticky top-24 space-y-3 pt-4"
              />
            </div>
            <UnitConnectorSvg nodes={unit.nodes} />
            {/* Phones get a straight line on the left instead of the curve */}
            <div aria-hidden="true" className="absolute bottom-12 left-8 top-12 w-0.5 -translate-x-1/2 bg-[#2a2536] sm:hidden" />

            {unit.nodes.map((node, index) => {
              const isPinned = pinnedNodeId === node.id
              const isOpen = isPinned || hoveredNodeId === node.id
              const isCurrent = node.state === "current"
              const side = getPopoverSide(node.offsetPx)

              return (
                <div
                  key={node.id}
                  id={isCurrent ? "active-path-node" : undefined}
                  className={cn(ENTER, "relative scroll-mt-28", isOpen ? "z-30" : "z-10")}
                  style={
                    {
                      "--node-offset": `${node.offsetPx}px`,
                      animationDelay: `${Math.min(index + 1, 8) * 60}ms`,
                    } as React.CSSProperties
                  }
                >
                  <div className="relative flex min-h-24 items-center gap-5 sm:h-32 sm:justify-center">
                    <div className="relative z-10 shrink-0 sm:translate-x-[var(--node-offset)]">
                      {isCurrent && (
                        <motion.span
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 rounded-full bg-[#9ACD32] motion-reduce:hidden"
                          animate={{ scale: [1, 1.45], opacity: [0.35, 0] }}
                          transition={{ duration: 2.2, repeat: Infinity, ease: "easeOut" }}
                        />
                      )}

                      <button
                        type="button"
                        data-node-trigger={node.id}
                        onPointerDown={(e) => {
                          lastPointerTypeRef.current = e.pointerType || "mouse"
                        }}
                        onPointerEnter={(e) => {
                          if (e.pointerType === "mouse") scheduleOpen(node.id)
                        }}
                        onPointerLeave={(e) => {
                          if (e.pointerType === "mouse") scheduleClose(node.id)
                        }}
                        onFocus={() => setHoveredNodeId(node.id)}
                        onBlur={(e) => {
                          const next = e.relatedTarget as HTMLElement | null
                          if (!next?.closest(`#popover-desktop-${node.id}`)) {
                            scheduleClose(node.id)
                          }
                        }}
                        onClick={() => {
                          if (node.state !== "locked" && lastPointerTypeRef.current === "mouse") {
                            router.push(node.href)
                            return
                          }
                          setPinnedNodeId((prev) => (prev === node.id ? null : node.id))
                        }}
                        aria-expanded={isOpen}
                        aria-controls={isOpen ? `popover-desktop-${node.id}` : undefined}
                        aria-label={`${node.title} (${node.state})`}
                        className={cn(
                          "relative flex size-16 cursor-pointer items-center justify-center transition duration-200 hover:scale-105 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white motion-reduce:transform-none",
                          node.kind === "milestone" ? "rounded-2xl" : "rounded-full",
                          NODE_SURFACES[node.state]
                        )}
                      >
                        <NodeIcon node={node} />
                      </button>

                      {node.id === avatarTargetNodeId && studentProfile?.isAuthenticated && (
                        <StudentBadge profile={studentProfile} />
                      )}

                      {isOpen && (
                        <div className="hidden md:block">
                          <PathNodePopover
                            id={`popover-desktop-${node.id}`}
                            node={node}
                            slug={slug}
                            hasAccess={hasAccess}
                            side={side}
                            isPinned={isPinned}
                            onClose={closePopover}
                            onPointerEnter={cancelClose}
                            onPointerLeave={() => scheduleClose(node.id)}
                          />
                        </div>
                      )}
                    </div>

                    <NodeLabel node={node} />
                  </div>

                  {isPinned && (
                    <div className="relative z-30 flex justify-center pb-4 md:hidden">
                      <PathNodePopover
                        id={`popover-mobile-${node.id}`}
                        node={node}
                        slug={slug}
                        hasAccess={hasAccess}
                        side={side}
                        isPinned
                        onClose={closePopover}
                      />
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </section>
      ))}
    </div>
  )
}
