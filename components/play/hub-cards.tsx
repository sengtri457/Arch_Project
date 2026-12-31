"use client"

import { useState, type CSSProperties, type ReactNode } from "react"
import Link from "next/link"
import { ArrowRight } from "lucide-react"
import { cn } from "@/lib/utils"
import { Facade } from "./facade"
import { Medallion } from "./medallion"
import { cardClass, PLAY_PAGES } from "./play-config"

const delay = (ms: number) => ({ "--d": `${ms}ms` }) as CSSProperties

function TreeScene() {
  return (
    <svg viewBox="0 0 320 180" className="h-full w-full" fill="none">
      <g stroke="#9ACD32" strokeWidth="2">
        <path className="play-draw" pathLength={1} style={delay(150)} d="M160 58v26" />
        <path className="play-draw" pathLength={1} style={delay(500)} d="M160 84H64v30" />
        <path className="play-draw" pathLength={1} style={delay(500)} d="M160 84v30" />
      </g>
      <path className="play-draw" pathLength={1} style={delay(500)} d="M160 84h96v30" stroke="#52525b" strokeWidth="2" />
      <g className="play-pop" style={delay(0)}>
        <rect x="112" y="22" width="96" height="36" rx="6" fill="#9ACD32" />
        <path d="m151 40 6 6 12-12" stroke="#0A0E04" strokeWidth="3.5" />
      </g>
      {[20, 116].map((x, i) => (
        <g key={x} className="play-pop" style={delay(1050 + i * 130)}>
          <rect x={x} y="114" width="88" height="40" rx="6" fill="#141a0b" stroke="#9ACD32" strokeWidth="1.5" />
          <path d={`M${x + 14} 129h48M${x + 14} 140h30`} stroke="#9ACD32" strokeWidth="3" strokeOpacity="0.75" />
        </g>
      ))}
      <g className="play-pop" style={delay(1310)}>
        <rect x="212" y="114" width="88" height="40" rx="6" fill="#0c0c12" stroke="#52525b" strokeWidth="1.5" strokeDasharray="5 4" />
        <path d="M250 132v-4a6 6 0 0 1 12 0v4M247 132h18v12h-18z" stroke="#71717a" strokeWidth="2" />
      </g>
    </svg>
  )
}

function ArcadeScene() {
  return (
    <div className="flex h-full items-center justify-center gap-3 text-lg sm:gap-4 sm:text-xl">
      <span className="play-cap play-press h-16 w-28 sm:h-20 sm:w-36" style={delay(500)}>
        Shift
      </span>
      <span className="text-zinc-500">+</span>
      <span className="play-cap play-press h-16 w-16 sm:h-20 sm:w-20" style={delay(650)}>
        Z
      </span>
      <span className="play-cap play-press ml-4 hidden h-20 w-20 sm:flex" style={delay(1700)}>
        P
      </span>
    </div>
  )
}

const DRAWINGS = [
  "M12 74V40l26-18 26 18v34M12 74h74M64 74V52h22v22M26 74V54h14v20",
  "M12 22h74v52H12zM12 48h30M42 22v34M58 74V48h28M42 66v8",
  "M10 74h78M20 74V30l56-12v56M20 46l56-8M20 60h56M48 24v50",
]

function QuestScene() {
  return (
    <div className="relative mx-auto h-full w-72">
      {DRAWINGS.map((d, i) => (
        <div key={i} className="absolute left-1/2 top-7" style={{ transform: `translateX(-50%) translateX(${(i - 1) * 62}px) rotate(${(i - 1) * 9}deg)` }}>
          <svg viewBox="0 0 98 126" className="play-rise h-32 w-auto drop-shadow-xl" style={delay(i * 140)}>
            <rect width="98" height="126" rx="3" fill={["#d9dcd2", "#eef0e8", "#d9dcd2"][i]} />
            <path className="play-draw" pathLength={1} style={delay(450 + i * 160)} d={d} fill="none" stroke="#1f2414" strokeWidth="1.8" />
            <path d="M12 92h46M12 102h32" stroke="#1f2414" strokeOpacity="0.35" strokeWidth="4" />
          </svg>
        </div>
      ))}
      <div className="play-stamp absolute bottom-3 right-6" style={delay(1300)}>
        <Medallion badgeId="portfolio-ready" className="h-16 w-16" />
      </div>
    </div>
  )
}

const SCENES: Record<string, { scene: ReactNode; span: string }> = {
  "/skill-tree": { scene: <TreeScene />, span: "md:col-span-5" },
  "/arcade": { scene: <ArcadeScene />, span: "md:col-span-7" },
  "/jams": { scene: <Facade progress={0.7} live className="h-full w-full" />, span: "md:col-span-7" },
  "/quest": { scene: <QuestScene />, span: "md:col-span-5" },
}

function HubCard({ page }: { page: (typeof PLAY_PAGES)[number] }) {
  // A new key mounts the scene again, so its animation replays on hover.
  const [plays, setPlays] = useState(0)
  const { scene, span } = SCENES[page.href]
  return (
    <li className={span}>
      <Link
        href={page.href}
        onPointerEnter={(e) => {
          if (e.pointerType === "mouse") setPlays((n) => n + 1)
        }}
        className={cn(cardClass, "group flex h-full flex-col overflow-hidden transition-colors duration-300 hover:border-[#9ACD32]/70 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#9ACD32]")}
      >
        <div aria-hidden="true" key={plays} className="h-48 overflow-hidden border-b border-zinc-800 bg-[#0b0b12] sm:h-56">
          {scene}
        </div>
        <div className="flex flex-1 items-start justify-between gap-6 p-6">
          <div>
            <h2 className="text-2xl font-bold">{page.label}</h2>
            <p className="mt-2 leading-relaxed text-zinc-300">{page.text}</p>
          </div>
          <ArrowRight className="mt-1.5 h-6 w-6 shrink-0 text-[#9ACD32] transition-transform duration-300 group-hover:translate-x-1.5" aria-hidden="true" />
        </div>
      </Link>
    </li>
  )
}

export function HubCards() {
  return (
    <ul className="grid gap-5 md:grid-cols-12">
      {PLAY_PAGES.map((page) => (
        <HubCard key={page.href} page={page} />
      ))}
    </ul>
  )
}
