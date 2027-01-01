"use client"

import { motion } from "framer-motion"
import { SMOOTH_EASE } from "@/components/reveal"
import type { LearningPathUnit } from "@/lib/gamification/learning-path"
import { cn } from "@/lib/utils"

interface Plan {
  x: number
  y: number
  w: number
  d: number
}

type Point = [x: number, y: number, z: number]

const SITE = 100
const MAX_FLOOR_HEIGHT = 34
const MAX_BUILDING_HEIGHT = 250

/** Isometric projection: plan position and height to a point on screen. */
function project([x, y, z]: Point): [number, number] {
  return [(x - y) * 0.866, (x + y) * 0.5 - z]
}

function points(...corners: Point[]) {
  return corners
    .map((corner) =>
      project(corner)
        .map((n) => n.toFixed(1))
        .join(",")
    )
    .join(" ")
}

/** Four building types, so neighbouring stages do not look the same. */
function floorPlan(type: number, floor: number, floors: number): Plan {
  if (type === 0) {
    // Shifted boxes
    const shift = [0, 12, -6, 10, -10][floor % 5]
    return { x: 10 + shift, y: 10 - shift / 2, w: 80, d: 80 }
  }
  if (type === 1) {
    // Terraces that step back as they rise
    const size = 96 - 44 * (floors > 1 ? floor / (floors - 1) : 0)
    return { x: 2, y: 2, w: size, d: size }
  }
  if (type === 2) {
    // Crossed bars
    return floor % 2 === 0 ? { x: 0, y: 20, w: 100, d: 60 } : { x: 20, y: 0, w: 60, d: 100 }
  }
  // Slim tower on a wide base
  return floor === 0 ? { x: 0, y: 0, w: 100, d: 100 } : { x: 14, y: 14, w: 62, d: 62 }
}

function boxFaces({ x, y, w, d }: Plan, z: number, h: number) {
  const x2 = x + w
  const y2 = y + d
  const top = z + h
  return {
    top: points([x, y, top], [x2, y, top], [x2, y2, top], [x, y2, top]),
    left: points([x, y2, z], [x2, y2, z], [x2, y2, top], [x, y2, top]),
    right: points([x2, y, z], [x2, y2, z], [x2, y2, top], [x2, y, top]),
  }
}

function WireFloor({ plan, z, h, current }: { plan: Plan; z: number; h: number; current: boolean }) {
  const faces = boxFaces(plan, z, h)
  return (
    <g
      fill={current ? "#18210f" : "#0a0614"}
      stroke={current ? "#9ACD32" : "#4f4866"}
      strokeWidth={current ? 1.5 : 1}
      strokeDasharray={current ? undefined : "3 3"}
      strokeLinejoin="round"
    >
      <polygon points={faces.left} />
      <polygon points={faces.right} />
      <polygon points={faces.top} />
    </g>
  )
}

function Windows({ plan, z, h, seed }: { plan: Plan; z: number; h: number; seed: number }) {
  const low = z + h * 0.24
  const high = z + h * 0.8
  const panes = (length: number, side: number, corners: (from: number, to: number) => string) => {
    const count = Math.max(3, Math.round(length / 13))
    const step = length / count
    return Array.from({ length: count }, (_, i) => {
      const lit = (seed * 7 + side * 3 + i * 5) % 4 !== 0
      return (
        <polygon
          key={`${side}-${i}`}
          points={corners(i * step + step * 0.16, (i + 1) * step - step * 0.16)}
          fill={lit ? (side === 0 ? "#ffdf9e" : "#e0aa57") : "#15101f"}
        />
      )
    })
  }
  const x2 = plan.x + plan.w
  const y2 = plan.y + plan.d
  return (
    <>
      {panes(plan.w, 0, (a, b) =>
        points([plan.x + a, y2, low], [plan.x + b, y2, low], [plan.x + b, y2, high], [plan.x + a, y2, high])
      )}
      {panes(plan.d, 1, (a, b) =>
        points([x2, plan.y + a, low], [x2, plan.y + b, low], [x2, plan.y + b, high], [x2, plan.y + a, high])
      )}
    </>
  )
}

function Tree({ at, size = 1 }: { at: Point; size?: number }) {
  const [x, y] = project(at)
  return (
    <g transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${size})`}>
      <path d="M0 0V-8" stroke="#6b5a48" strokeWidth={1.5} />
      <circle cy={-13} r={7} fill="#4f7326" />
      <circle cx={-2} cy={-15} r={4} fill="#749f35" />
    </g>
  )
}

function Crane({ height }: { height: number }) {
  const [x, ground] = project([-10, 62, 0])
  const top = ground - height
  const braces = Array.from({ length: Math.floor((height - 6) / 9) }, (_, i) => {
    const y = ground - i * 9
    return `M${(x - 3).toFixed(1)} ${y.toFixed(1)}l6 -9`
  }).join("")
  return (
    <g fill="none" stroke="#a59fb8" strokeWidth={1.2} strokeLinecap="round">
      <path d={`M${x - 3} ${ground}V${top}M${x + 3} ${ground}V${top}${braces}`} />
      <path d={`M${x - 28} ${top}H${x + 108}M${x} ${top - 16}L${x - 26} ${top}M${x} ${top - 16}L${x + 84} ${top}M${x} ${top - 16}V${top}`} />
      <rect x={x - 29} y={top} width={11} height={8} fill="#a59fb8" stroke="none" />
      <motion.g
        animate={{ x: [0, 44, 44, 0, 0] }}
        transition={{ duration: 12, times: [0, 0.35, 0.5, 0.85, 1], repeat: Infinity, ease: "easeInOut" }}
      >
        <path d={`M${x + 40} ${top}V${top + 14}`} />
        <rect x={x + 33} y={top + 14} width={14} height={5} fill="#9ACD32" stroke="none" />
      </motion.g>
    </g>
  )
}

function caption(unit: LearningPathUnit, built: number, floors: number) {
  if (unit.completed) return { title: "Building complete", detail: "You finished every floor." }
  if (!unit.unlocked) return { title: "Not started", detail: `${floors} floors to build when this stage opens.` }
  return {
    title: `${built} of ${floors} floors built`,
    detail: "Each step you finish adds a floor.",
  }
}

/** Draws a stage as a building: one floor per step, built as the student finishes steps. */
export function StageBuilding({
  unit,
  highlightedNodeId,
  className,
}: {
  unit: LearningPathUnit
  highlightedNodeId: string | null
  className?: string
}) {
  const steps = unit.nodes.filter((node) => node.kind !== "milestone")
  const roofNode = unit.nodes.find((node) => node.kind === "milestone")
  const floors = steps.length
  if (floors === 0) return null

  const type = (Math.max(1, unit.orderIndex) - 1) % 4
  const h = Math.min(MAX_FLOOR_HEIGHT, MAX_BUILDING_HEIGHT / floors)
  const total = h * floors
  const built = steps.filter((node) => node.state === "completed").length
  const showCrane = unit.isActiveUnit && unit.unlocked && !unit.completed
  const plans = steps.map((_, i) => floorPlan(type, i, floors))
  const roof = plans[floors - 1]
  const headroom = showCrane ? 66 : 34
  const top = -(total + headroom)
  const text = caption(unit, built, floors)

  return (
    <div className={className}>
      <motion.svg
        aria-hidden="true"
        viewBox={`-122 ${top} 244 ${130 - top}`}
        className="h-auto w-full"
        initial="hidden"
        whileInView="built"
        viewport={{ once: true, amount: 0.4 }}
      >
        {/* Site */}
        <polygon
          points={points([-16, -16, 0], [SITE + 16, -16, 0], [SITE + 16, SITE + 16, 0], [-16, SITE + 16, 0])}
          fill="#120d1e"
          stroke="#2f2942"
        />
        <Tree at={[SITE + 8, 4, 0]} size={0.9} />
        {showCrane && <Crane height={total + 46} />}

        {steps.map((node, i) => {
          const z = i * h
          const faces = boxFaces(plans[i], z, h)
          const isBuilt = node.state === "completed"
          const isHighlighted = node.id === highlightedNodeId
          return (
            <g key={node.id}>
              <WireFloor plan={plans[i]} z={z} h={h} current={node.state === "current"} />
              {isBuilt && (
                <motion.g
                  variants={{
                    hidden: { opacity: 0, y: -40 },
                    built: {
                      opacity: 1,
                      y: 0,
                      transition: { duration: 0.55, delay: 0.1 + Math.min(i, 8) * 0.14, ease: SMOOTH_EASE },
                    },
                  }}
                >
                  <polygon points={faces.left} fill="#4a435e" stroke="#4a435e" strokeWidth={1.4} />
                  <polygon points={faces.right} fill="#302a42" stroke="#302a42" strokeWidth={1.4} />
                  <polygon points={faces.top} fill="#7d7692" stroke="#7d7692" strokeWidth={1.4} />
                  <Windows plan={plans[i]} z={z} h={h} seed={unit.orderIndex + i} />
                </motion.g>
              )}
              <g
                fill={isBuilt ? "none" : "rgba(255,255,255,0.1)"}
                stroke="#fff"
                strokeWidth={2}
                strokeLinejoin="round"
                className={cn("transition-opacity duration-200", isHighlighted ? "opacity-100" : "opacity-0")}
              >
                <polygon points={faces.left} />
                <polygon points={faces.right} />
                <polygon points={faces.top} />
              </g>
            </g>
          )
        })}

        {unit.completed && (
          <motion.g
            variants={{
              hidden: { opacity: 0, y: -16 },
              built: {
                opacity: 1,
                y: 0,
                transition: { duration: 0.5, delay: 0.3 + Math.min(floors, 9) * 0.14, ease: SMOOTH_EASE },
              },
            }}
          >
            <polygon
              points={boxFaces({ x: roof.x + 6, y: roof.y + 6, w: roof.w - 12, d: roof.d - 12 }, total, 0).top}
              fill="#3c5a1f"
            />
            <Tree at={[roof.x + roof.w * 0.3, roof.y + roof.d * 0.3, total]} />
            <Tree at={[roof.x + roof.w * 0.75, roof.y + roof.d * 0.35, total]} size={0.75} />
            <Tree at={[roof.x + roof.w * 0.4, roof.y + roof.d * 0.78, total]} size={0.85} />
          </motion.g>
        )}
        <polygon
          points={boxFaces(roof, total, 0).top}
          fill="none"
          stroke="#fff"
          strokeWidth={2}
          className={cn(
            "transition-opacity duration-200",
            roofNode && roofNode.id === highlightedNodeId ? "opacity-100" : "opacity-0"
          )}
        />

        <Tree at={[2, SITE + 10, 0]} />
        <Tree at={[SITE + 10, SITE + 2, 0]} size={0.8} />
      </motion.svg>

      <div>
        <p className="text-base font-medium tabular-nums text-white">{text.title}</p>
        <p className="mt-0.5 text-sm leading-relaxed text-zinc-400">{text.detail}</p>
      </div>
    </div>
  )
}
