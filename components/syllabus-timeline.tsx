"use client"

import Link from "next/link"
import { useRef } from "react"
import { motion, useScroll } from "framer-motion"
import { ArrowUpRight } from "lucide-react"
import { cn } from "@/lib/utils"

export interface SyllabusTimelineItem {
  id: string
  href: string
  label: string
  title: string
  description?: string
  image: string
  durationMinutes: number
  lessonCount: number
  isPreview: boolean
}

export function SyllabusTimeline({ items }: { items: SyllabusTimelineItem[] }) {
  const listRef = useRef<HTMLOListElement>(null)
  const { scrollYProgress } = useScroll({
    target: listRef,
    offset: ["start 60%", "end 60%"],
  })

  return (
    <div className="relative">
      {/* Center line on desktop, left line on phones. The lime part fills as you scroll. */}
      <div aria-hidden="true" className="absolute inset-y-0 left-5 w-px -translate-x-1/2 bg-white/15 md:left-1/2">
        <motion.div className="h-full w-full origin-top bg-primary" style={{ scaleY: scrollYProgress }} />
      </div>

      <ol ref={listRef} className="relative space-y-14 py-10 md:space-y-0 md:py-16">
        {items.map((item, index) => (
          <TimelineItem key={item.id} item={item} index={index} />
        ))}
      </ol>
    </div>
  )
}

function TimelineItem({ item, index }: { item: SyllabusTimelineItem; index: number }) {
  const onLeft = index % 2 === 1
  const details = [
    item.lessonCount > 0 && `${item.lessonCount} ${item.lessonCount === 1 ? "lesson" : "lessons"}`,
    item.durationMinutes > 0 && `${item.durationMinutes} min`,
  ].filter(Boolean)

  return (
    <li
      className={cn(
        "relative pl-14 md:w-1/2",
        onLeft ? "md:pl-0 md:pr-16 md:text-right xl:pr-24" : "md:ml-auto md:pl-16 xl:pl-24",
        // Neighbours sit on opposite sides, so they can overlap vertically
        index > 0 && "md:-mt-28"
      )}
    >
      <Link
        href={item.href}
        className={cn(
          "group block max-w-[360px] focus-visible:outline-2 focus-visible:outline-offset-8 focus-visible:outline-primary",
          onLeft && "md:ml-auto"
        )}
      >
        <p
          className={cn(
            "mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold uppercase tracking-wider text-white",
            onLeft && "md:justify-end"
          )}
        >
          {item.label}
          {item.isPreview && <span className="bg-primary px-2 py-0.5 text-black">Free preview</span>}
        </p>

        <div className="relative">
          <div
            aria-hidden="true"
            className={cn(
              "absolute right-full top-1/2 h-px w-9 bg-primary/70 md:w-16 xl:w-24",
              onLeft && "md:left-full md:right-auto"
            )}
          >
            <span
              className={cn(
                "absolute left-0 top-1/2 flex size-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-dashed border-primary bg-background transition-colors duration-300 group-hover:bg-primary/20 md:size-11",
                onLeft && "md:left-auto md:right-0 md:translate-x-1/2"
              )}
            >
              <span className="size-2 rounded-full bg-primary md:size-2.5" />
            </span>
          </div>

          <div className="aspect-video overflow-hidden bg-zinc-800">
            <img
              src={item.image}
              alt=""
              loading={index < 2 ? "eager" : "lazy"}
              decoding="async"
              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100"
            />
          </div>
        </div>

        <h3 className="mt-5 text-xl font-semibold leading-snug text-white transition-colors duration-200 group-hover:text-primary md:text-2xl">
          {item.title}
          <ArrowUpRight className="ml-1.5 inline-block size-5 align-baseline text-primary" aria-hidden="true" />
        </h3>
        {item.description && (
          <p className="mt-2 text-pretty text-sm leading-relaxed text-zinc-400">{item.description}</p>
        )}
        {details.length > 0 && <p className="mt-3 text-xs text-zinc-300">{details.join(" · ")}</p>}
      </Link>
    </li>
  )
}
