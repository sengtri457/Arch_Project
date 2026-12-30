"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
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
import {
  extractStageWatermark,
  getPopoverSide,
  type LearningPathNode,
  type LearningPathUnit,
} from "@/lib/gamification/learning-path"
import { PathNodePopover } from "./PathNodePopover"

const NODE_ROW_HEIGHT = 152
const SVG_HALF_WIDTH = 140
const SVG_WIDTH = SVG_HALF_WIDTH * 2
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

function getEtchedCodeColors(state: LearningPathNode["state"]): {
  text: string
  line: string
} {
  if (state === "current") {
    return { text: "text-[#9ACD32]", line: "bg-[#9ACD32]/75" }
  }
  if (state === "completed") {
    return { text: "text-[#9ACD32]/65", line: "bg-[#9ACD32]/35" }
  }
  if (state === "available") {
    return { text: "text-zinc-400/80", line: "bg-zinc-600/50" }
  }
  return { text: "text-zinc-600/75", line: "bg-zinc-800/75" }
}

function UnitConnectorSvg({ nodes }: { nodes: LearningPathNode[] }) {
  if (nodes.length < 2) return null
  const height = (nodes.length - 1) * NODE_ROW_HEIGHT

  return (
    <svg
      aria-hidden="true"
      viewBox={`0 0 ${SVG_WIDTH} ${height}`}
      className="hidden sm:block pointer-events-none absolute top-[98px] left-1/2 -translate-x-1/2 w-[280px] overflow-visible"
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

function ActiveTargetCallout({
  label,
  studentProfile,
}: {
  label: string
  studentProfile?: LearningPathStudentProfile
}) {
  if (studentProfile?.isAuthenticated) {
    const initial = (studentProfile.displayName || "S").trim().charAt(0).toUpperCase() || "S"
    return (
      <div
        aria-hidden="true"
        className="absolute top-[-46px] left-1/2 -translate-x-1/2 flex items-center gap-2 rounded-full bg-[#090612] border border-[#9ACD32]/85 pl-1 pr-3 py-1 shadow-[0_6px_18px_rgba(154,205,50,0.28)] whitespace-nowrap pointer-events-none z-20 animate-bounce motion-reduce:animate-none"
      >
        {studentProfile.avatarUrl ? (
          <img
            src={studentProfile.avatarUrl}
            alt=""
            className="w-7 h-7 rounded-full object-cover ring-1 ring-[#9ACD32] shrink-0"
          />
        ) : (
          <span className="w-7 h-7 rounded-full bg-zinc-900 border border-[#9ACD32]/70 text-[#9ACD32] text-xs font-bold flex items-center justify-center shrink-0">
            {initial}
          </span>
        )}
        <span className="text-[10px] font-bold uppercase tracking-widest text-[#9ACD32]">
          {label}
        </span>
        <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-2.5 h-2.5 rotate-45 bg-[#090612] border-r border-b border-[#9ACD32]/85" />
      </div>
    )
  }

  return (
    <div
      aria-hidden="true"
      className="absolute top-[-36px] left-1/2 -translate-x-1/2 px-2.5 py-1 rounded-lg bg-[#090612] border border-[#9ACD32]/70 text-[#9ACD32] text-[10px] font-bold uppercase tracking-widest shadow-lg whitespace-nowrap pointer-events-none z-20 animate-bounce motion-reduce:animate-none"
    >
      {label}
      <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-2.5 h-2.5 rotate-45 bg-[#090612] border-r border-b border-[#9ACD32]/70" />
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
        const watermark = extractStageWatermark(unit.title, unit.orderIndex)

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
                  <span
                    aria-hidden="true"
                    className={`text-[10px] font-mono font-semibold tracking-widest ${
                      isActive ? "text-[#192408]/80" : "text-zinc-500"
                    }`}
                  >
                    EL +{watermark.num}.00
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
              {/* Layer 1: Giant ghost architectural watermark, clipped independently so side hover cards never clip */}
              <div
                aria-hidden="true"
                className="pointer-events-none select-none absolute inset-0 z-0 overflow-hidden flex flex-col items-center justify-center"
              >
                <span
                  className="text-[128px] sm:text-[184px] font-black font-mono leading-none tracking-tighter text-white/[0.025]"
                  style={{ WebkitTextStroke: "1px rgba(255,255,255,0.055)" }}
                >
                  {watermark.num}
                </span>
                <span className="-mt-4 text-[34px] sm:text-[60px] font-extrabold uppercase tracking-[0.24em] text-white/[0.03] whitespace-nowrap">
                  {watermark.word}
                </span>
              </div>

              {/* Layer 2: Margin elevation axis lines and drafting ticks */}
              <div
                aria-hidden="true"
                className="hidden sm:flex pointer-events-none select-none absolute inset-y-6 inset-x-0 z-0 justify-between"
              >
                <div className="relative flex flex-col items-center justify-between pl-1">
                  <span className="text-[11px] font-mono leading-none text-zinc-600/70">+</span>
                  <div className="flex-1 w-px my-2 bg-gradient-to-b from-transparent via-zinc-700/40 to-transparent" />
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[10px] font-mono tracking-widest text-zinc-600/75 whitespace-nowrap">
                    EL +{watermark.num}.00
                  </span>
                  <span className="text-[11px] font-mono leading-none text-zinc-600/70">+</span>
                </div>

                <div className="relative flex flex-col items-center justify-between pr-1">
                  <span className="text-[11px] font-mono leading-none text-zinc-600/70">+</span>
                  <div className="flex-1 relative w-px my-2 bg-gradient-to-b from-transparent via-zinc-700/40 to-transparent">
                    <span className="absolute right-0 top-[25%] w-2.5 h-px bg-zinc-700/45" />
                    <span className="absolute right-0 top-[50%] w-2.5 h-px bg-zinc-700/45" />
                    <span className="absolute right-0 top-[75%] w-2.5 h-px bg-zinc-700/45" />
                  </div>
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-mono tracking-widest text-zinc-600/75 whitespace-nowrap">
                    {String(unit.lessonCount).padStart(2, "0")} LESSONS
                  </span>
                  <span className="text-[11px] font-mono leading-none text-zinc-600/70">+</span>
                </div>
              </div>

              <UnitConnectorSvg nodes={unit.nodes} />

              <div className="relative flex flex-col items-center w-full">
                {unit.nodes.map((node) => {
                  const isPinned = pinnedNodeId === node.id
                  const isDesktopOpen = isPinned || hoveredNodeId === node.id
                  const isMilestone = node.kind === "milestone"
                  const isCurrent = node.state === "current"
                  const isAvatarTarget = node.id === avatarTargetNodeId
                  const calloutLabel = courseCompleted && !isCurrent ? "Cleared" : "Start"
                  const side = getPopoverSide(node.offsetPx)
                  const codeColors = getEtchedCodeColors(node.state)
                  const sizeClasses = isMilestone
                    ? "w-[74px] h-[74px] rounded-2xl"
                    : "w-[68px] h-[68px] rounded-full"

                  return (
                    <div
                      key={node.id}
                      id={isCurrent ? "active-path-node" : undefined}
                      className={`relative flex flex-col items-center w-full min-h-[152px] pt-12 justify-start scroll-mt-28 ${
                        isDesktopOpen ? "z-30" : "z-10"
                      }`}
                    >
                      <div
                        className="relative flex flex-col items-center translate-x-[calc(var(--node-offset)*0.68)] sm:translate-x-[var(--node-offset)] transition-transform duration-200 motion-reduce:transition-none"
                        style={{ "--node-offset": `${node.offsetPx}px` } as React.CSSProperties}
                      >
                        <div className="relative flex items-center justify-center">
                          {/* Layer 3: Active studio key-light spotlight glow */}
                          {isAvatarTarget && (
                            <div
                              aria-hidden="true"
                              className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[240px] h-[240px] rounded-full bg-[radial-gradient(circle,rgba(154,205,50,0.16)_0%,rgba(154,205,50,0.04)_44%,transparent_72%)] blur-xl -z-10"
                            />
                          )}

                          {/* Layer 4: Etched architectural index code on the opposite side of hover card */}
                          {!isMilestone && (
                            <div
                              aria-hidden="true"
                              className={`pointer-events-none select-none absolute top-1/2 -translate-y-1/2 flex items-center gap-1.5 ${
                                side === "right"
                                  ? "right-[calc(100%+10px)] flex-row"
                                  : "left-[calc(100%+10px)] flex-row-reverse"
                              }`}
                            >
                              <span
                                className={`text-[10px] font-mono font-semibold tracking-widest whitespace-nowrap ${codeColors.text}`}
                              >
                                {node.nodeCode}
                              </span>
                              <span className={`w-2.5 h-px shrink-0 ${codeColors.line}`} />
                            </div>
                          )}

                          {isAvatarTarget && !isDesktopOpen && (
                            <ActiveTargetCallout
                              label={calloutLabel}
                              studentProfile={studentProfile}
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
                              if (
                                node.state !== "locked" &&
                                lastPointerTypeRef.current === "mouse"
                              ) {
                                router.push(node.href)
                                return
                              }
                              setPinnedNodeId((prev) => (prev === node.id ? null : node.id))
                            }}
                            aria-expanded={isDesktopOpen}
                            aria-controls={isDesktopOpen ? `popover-desktop-${node.id}` : undefined}
                            aria-label={`${node.title} (${node.state})`}
                            className={`flex items-center justify-center transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-4 focus-visible:ring-offset-[#060010] motion-reduce:transition-none ${sizeClasses} ${getNodeSurfaceClasses(node, isDesktopOpen)}`}
                          >
                            {renderNodeIcon(node)}
                          </button>

                          {isDesktopOpen && (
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

                        {isCurrent && !isDesktopOpen && (
                          <span className="mt-2 max-w-[180px] text-center text-[11px] font-semibold text-zinc-200 leading-tight line-clamp-2">
                            {node.title}
                          </span>
                        )}
                      </div>

                      {isPinned && (
                        <div className="md:hidden relative z-30 flex justify-center w-full pb-2">
                          <PathNodePopover
                            id={`popover-mobile-${node.id}`}
                            node={node}
                            slug={slug}
                            hasAccess={hasAccess}
                            side={side}
                            isPinned={true}
                            onClose={closePopover}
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
