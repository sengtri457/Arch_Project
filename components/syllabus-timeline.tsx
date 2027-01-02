"use client"

import Link from "next/link"
import { useRef } from "react"
import { motion, useReducedMotion, useScroll, useSpring, type Variants } from "framer-motion"
import { ArrowUpRight } from "lucide-react"
import { MotionPreferences, SMOOTH_EASE } from "@/components/reveal"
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

// Each module plays in order: dot, connector line, image, then text.
const dotVariants: Variants = {
  hidden: { scale: 0 },
  visible: { scale: 1, transition: { type: "spring", stiffness: 260, damping: 16 } },
}
const rippleVariants: Variants = {
  hidden: { scale: 1, opacity: 0 },
  visible: { scale: 2.4, opacity: [0, 0.7, 0], transition: { duration: 1.1, delay: 0.2, ease: "easeOut" } },
}
const lineVariants: Variants = {
  hidden: { scaleX: 0 },
  visible: { scaleX: 1, transition: { duration: 0.45, delay: 0.2, ease: SMOOTH_EASE } },
}
const textVariants: Variants = {
  hidden: { opacity: 0, y: 24 },
  visible: (delay: number) => ({ opacity: 1, y: 0, transition: { duration: 0.7, delay, ease: SMOOTH_EASE } }),
}

export function SyllabusTimeline({ items }: { items: SyllabusTimelineItem[] }) {
  const listRef = useRef<HTMLOListElement>(null)
  const { scrollYProgress } = useScroll({
    target: listRef,
    offset: ["start 60%", "end 60%"],
  })
  const lineProgress = useSpring(scrollYProgress, { stiffness: 120, damping: 28, restDelta: 0.001 })

  return (
    <MotionPreferences>
      <div className="relative">
        {/* Center line on desktop, left line on phones. The lime part fills as you scroll. */}
        <div aria-hidden="true" className="absolute inset-y-0 left-5 w-px -translate-x-1/2 bg-white/15 md:left-1/2">
          <motion.div className="h-full w-full origin-top bg-primary" style={{ scaleY: lineProgress }} />
        </div>

        <ol ref={listRef} className="relative space-y-14 py-10 md:space-y-0 md:py-16">
          {items.map((item, index) => (
            <TimelineItem key={item.id} item={item} index={index} />
          ))}
        </ol>
      </div>
    </MotionPreferences>
  )
}

function TimelineItem({ item, index }: { item: SyllabusTimelineItem; index: number }) {
  const onLeft = index % 2 === 1
  const reduceMotion = useReducedMotion()
  // The image opens from the side that touches the line
  const imageVariants: Variants = {
    hidden: { clipPath: onLeft ? "inset(0% 0% 0% 100%)" : "inset(0% 100% 0% 0%)" },
    visible: {
      clipPath: "inset(0% 0% 0% 0%)",
      transition: { duration: reduceMotion ? 0 : 0.9, delay: reduceMotion ? 0 : 0.45, ease: SMOOTH_EASE },
    },
  }
  const imageZoomVariants: Variants = {
    hidden: { scale: 1.25 },
    visible: { scale: 1, transition: { duration: 1.3, delay: 0.45, ease: SMOOTH_EASE } },
  }
  const details = [
    item.lessonCount > 0 && `${item.lessonCount} ${item.lessonCount === 1 ? "lesson" : "lessons"}`,
    item.durationMinutes > 0 && `${item.durationMinutes} min`,
  ].filter(Boolean)

  return (
    <motion.li
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, amount: 0.3 }}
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
        <motion.p
          variants={textVariants}
          custom={0.45}
          className={cn(
            "mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold uppercase tracking-wider text-white",
            onLeft && "md:justify-end"
          )}
        >
          {item.label}
          {item.isPreview && <span className="bg-primary px-2 py-0.5 text-black">Free preview</span>}
        </motion.p>

        <div className="relative">
          <div
            aria-hidden="true"
            className={cn(
              "absolute right-full top-1/2 h-px w-9 md:w-16 xl:w-24",
              onLeft && "md:left-full md:right-auto"
            )}
          >
            <motion.span
              variants={lineVariants}
              className={cn("absolute inset-0 origin-left bg-primary/70", onLeft && "md:origin-right")}
            />
            <motion.span
              variants={dotVariants}
              className={cn(
                "absolute left-0 top-1/2 flex size-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-dashed border-primary bg-background transition-colors duration-300 group-hover:bg-primary/20 md:size-11",
                onLeft && "md:left-auto md:right-0 md:translate-x-1/2"
              )}
            >
              <motion.span variants={rippleVariants} className="absolute inset-0 rounded-full border border-primary" />
              <span className="size-2 rounded-full bg-primary md:size-2.5" />
            </motion.span>
          </div>

          <motion.div variants={imageVariants} className="aspect-video overflow-hidden bg-zinc-800">
            <motion.div variants={imageZoomVariants} className="h-full w-full">
              <img
                src={item.image}
                alt=""
                loading={index < 2 ? "eager" : "lazy"}
                decoding="async"
                className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100"
              />
            </motion.div>
          </motion.div>
        </div>

        <motion.h3 variants={textVariants} custom={0.7} className="mt-5 text-xl font-semibold leading-snug text-white transition-colors duration-200 group-hover:text-primary md:text-2xl">
          {item.title}
          <ArrowUpRight className="ml-1.5 inline-block size-5 align-baseline text-primary transition-transform duration-300 group-hover:-translate-y-1 group-hover:translate-x-1 motion-reduce:transition-none" aria-hidden="true" />
        </motion.h3>
        {item.description && (
          <motion.p variants={textVariants} custom={0.8} className="mt-2 text-pretty text-sm leading-relaxed text-zinc-400">
            {item.description}
          </motion.p>
        )}
        {details.length > 0 && (
          <motion.p variants={textVariants} custom={0.9} className="mt-3 text-xs text-zinc-300">
            {details.join(" · ")}
          </motion.p>
        )}
      </Link>
    </motion.li>
  )
}
