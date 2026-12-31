"use client"

import { useEffect, useRef, useState, type CSSProperties } from "react"
import { useInView } from "framer-motion"
import { cn } from "@/lib/utils"
import "./play.css"

const TILES = 40

/** An image that appears tile by tile, like a render finishing. Plays once, when it is on screen and loaded. */
export function RenderReveal({ src, alt, className }: { src: string; alt: string; className?: string }) {
  const boxRef = useRef<HTMLSpanElement>(null)
  const imgRef = useRef<HTMLImageElement>(null)
  const inView = useInView(boxRef, { once: true, amount: 0.2 })
  const [loaded, setLoaded] = useState(false)
  const [done, setDone] = useState(false)
  const playing = inView && loaded

  useEffect(() => {
    // A cached image can finish before React attaches onLoad.
    if (imgRef.current?.complete) setLoaded(true)
  }, [])
  useEffect(() => {
    if (!playing) return
    const timer = setTimeout(() => setDone(true), TILES * 22 + 450)
    return () => clearTimeout(timer)
  }, [playing])

  return (
    <span ref={boxRef} className={cn("relative block aspect-video w-full overflow-hidden", className)}>
      <img
        ref={imgRef}
        src={src}
        alt={alt}
        loading="lazy"
        onLoad={() => setLoaded(true)}
        onError={() => setLoaded(true)}
        className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-105 motion-reduce:transition-none"
      />
      {!done && (
        <span aria-hidden="true" className="pointer-events-none absolute inset-0 grid grid-cols-8 grid-rows-5">
          {Array.from({ length: TILES }, (_, i) => (
            <span
              key={i}
              className={playing ? "play-tile" : "motion-reduce:hidden"}
              style={{ "--i": (i * 37) % TILES, background: ["#15151c", "#1a1a23", "#111117"][(i * 7) % 3] } as CSSProperties}
            />
          ))}
        </span>
      )}
    </span>
  )
}
