"use client"

import Link from "next/link"
import { motion } from "framer-motion"
import { useEffect, useRef, useState } from "react"
import { ArrowLeft, ArrowRight, ArrowUpRight, BookOpen, Clock, Gauge, Pause, Play } from "lucide-react"
import { Reveal, SMOOTH_EASE } from "@/components/reveal"
import type { Course } from "@/lib/courses-data"
import { cn, getMediaUrl } from "@/lib/utils"

interface FeaturedCoursesSectionProps {
  courses: Course[]
}

// Small local crops of studio renders. The cloud originals are several MB each.
const COLLAGE_IMAGES = Array.from(
  { length: 9 },
  (_, index) => `/assets/images/courses-collage/${index + 1}.webp`
)

const CARD_SIZE = "w-[80vw] max-w-[340px] shrink-0 sm:w-[340px] xl:w-[360px] xl:max-w-none"
const FOCUS_RING =
  "focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"

const SPEED = 45 // pixels per second
const RESUME_DELAY = 2500 // ms to wait after the visitor scrolls or swipes

const CARD_VARIANTS = {
  hidden: { opacity: 0, x: 120 },
  visible: (index: number) => ({
    opacity: 1,
    x: 0,
    transition: { duration: 1, delay: Math.min(index, 6) * 0.1, ease: SMOOTH_EASE },
  }),
}

/** Width of one full set of cards, including the gap after it. */
function getLoopWidth(list: HTMLElement, cardsPerSet: number) {
  const first = list.children[0] as HTMLElement | undefined
  const firstOfNextSet = list.children[cardsPerSet] as HTMLElement | undefined
  return first && firstOfNextSet ? firstOfNextSet.offsetLeft - first.offsetLeft : 0
}

export function FeaturedCoursesSection({ courses }: FeaturedCoursesSectionProps) {
  const trackRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const progressRef = useRef<HTMLDivElement>(null)
  const holdUntilRef = useRef(0)
  const [isPlaying, setIsPlaying] = useState(true)
  const [setCount, setSetCount] = useState(2)

  const cardsPerSet = courses.length + 1

  // Repeat the cards often enough that the loop never shows an empty edge
  useEffect(() => {
    const track = trackRef.current
    const list = listRef.current
    if (!track || !list) return
    const observer = new ResizeObserver(() => {
      const loopWidth = getLoopWidth(list, cardsPerSet)
      if (loopWidth > 0) setSetCount(Math.ceil((track.clientWidth + loopWidth / cardsPerSet) / loopWidth) + 1)
    })
    observer.observe(track)
    return () => observer.disconnect()
  }, [cardsPerSet])

  // Glide the cards. Native scrolling stays in charge, so swipe, trackpad and keyboard still work.
  useEffect(() => {
    const track = trackRef.current
    const list = listRef.current
    if (!track || !list) return

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)")
    let frame = 0
    let lastTime = 0
    let lastScroll = 0
    let position = track.scrollLeft
    let velocity = 0
    let hovered = false
    let touching = false

    const hold = () => {
      holdUntilRef.current = performance.now() + RESUME_DELAY
    }

    const tick = (time: number) => {
      const delta = Math.min((time - lastTime) / 1000, 0.05)
      lastTime = time
      const loopWidth = getLoopWidth(list, cardsPerSet)

      // The visitor (or an arrow button) moved the cards: follow them
      if (Math.abs(track.scrollLeft - Math.floor(position)) > 1.5) {
        position = track.scrollLeft
        lastScroll = time
      }

      const focused = track.contains(document.activeElement) && document.activeElement?.matches(":focus-visible")
      const held = touching || time < holdUntilRef.current
      const paused = !isPlaying || reduceMotion.matches || hovered || focused
      if (held) velocity = 0
      // Ease in and out of motion instead of stopping dead
      velocity += ((paused || held ? 0 : SPEED) - velocity) * (1 - Math.exp(-delta * 5))
      if (paused && velocity < 0.5) velocity = 0

      if (loopWidth > 0 && (velocity > 0 || time - lastScroll > 200)) {
        const next = position + velocity * delta
        const wrapped = touching ? next : next % loopWidth
        if (wrapped !== position) {
          position = wrapped
          track.scrollLeft = Math.floor(position)
          // scrollLeft moves in whole pixels. The leftover fraction keeps slow movement smooth.
          list.style.transform = `translate3d(${Math.floor(position) - position}px, 0, 0)`
        }
      }

      if (progressRef.current && loopWidth > 0) {
        progressRef.current.style.transform = `translateX(${((position % loopWidth) / loopWidth) * 100}%)`
      }
      frame = requestAnimationFrame(tick)
    }

    const onPointerEnter = (event: PointerEvent) => {
      if (event.pointerType === "mouse") hovered = true
    }
    const onPointerLeave = () => {
      hovered = false
    }
    const onTouchStart = () => {
      touching = true
    }
    const onTouchEnd = () => {
      touching = false
      hold()
    }

    track.addEventListener("pointerenter", onPointerEnter)
    track.addEventListener("pointerleave", onPointerLeave)
    track.addEventListener("wheel", hold, { passive: true })
    track.addEventListener("touchstart", onTouchStart, { passive: true })
    track.addEventListener("touchend", onTouchEnd)
    track.addEventListener("touchcancel", onTouchEnd)

    // Only run while the section is on screen
    const visibility = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(frame)
      if (!entry.isIntersecting) return
      lastTime = performance.now()
      frame = requestAnimationFrame(tick)
    })
    visibility.observe(track)

    return () => {
      cancelAnimationFrame(frame)
      visibility.disconnect()
      track.removeEventListener("pointerenter", onPointerEnter)
      track.removeEventListener("pointerleave", onPointerLeave)
      track.removeEventListener("wheel", hold)
      track.removeEventListener("touchstart", onTouchStart)
      track.removeEventListener("touchend", onTouchEnd)
      track.removeEventListener("touchcancel", onTouchEnd)
    }
  }, [cardsPerSet, isPlaying])

  const scrollByCard = (direction: 1 | -1) => {
    const track = trackRef.current
    const list = listRef.current
    if (!track || !list) return
    const loopWidth = getLoopWidth(list, cardsPerSet)
    if (loopWidth === 0) return

    const cardStep = loopWidth / cardsPerSet
    const current = track.scrollLeft % loopWidth
    const index = direction === 1 ? Math.floor(current / cardStep + 0.05) + 1 : Math.ceil(current / cardStep - 0.05) - 1
    // Going back from the first card: jump one identical set ahead first, so there is room to move
    const offset = index < 0 ? loopWidth : 0

    holdUntilRef.current = performance.now() + RESUME_DELAY
    track.scrollLeft = current + offset
    track.scrollTo({
      left: index * cardStep + offset,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    })
  }

  if (courses.length === 0) return null

  const buttonClass = cn(
    "flex h-12 w-12 shrink-0 cursor-pointer items-center justify-center rounded-[10px] border border-white/20 text-white transition-all duration-200",
    "hover:border-primary hover:bg-primary hover:text-black active:scale-95",
    FOCUS_RING
  )

  return (
    <section
      id="courses"
      aria-labelledby="featured-courses-heading"
      className="relative overflow-hidden bg-background py-20 md:py-26"
    >
      <Reveal className="mb-6 flex items-end justify-between gap-6 px-6 lg:px-12">
        <div>
          <span className="mb-3 inline-block rounded-[10px] border border-white/20 bg-white/10 px-4 py-1.5 text-sm text-white/90">
            Courses
          </span>
          <h2
            id="featured-courses-heading"
            className="text-balance text-4xl font-bold tracking-tight text-white md:text-5xl"
          >
            Which one will you start with?
          </h2>
        </div>

        <div className="hidden shrink-0 gap-3 md:flex">
          <button type="button" aria-label="Previous course" onClick={() => scrollByCard(-1)} className={buttonClass}>
            <ArrowLeft size={20} aria-hidden="true" />
          </button>
          <button type="button" aria-label="Next course" onClick={() => scrollByCard(1)} className={buttonClass}>
            <ArrowRight size={20} aria-hidden="true" />
          </button>
        </div>
      </Reveal>

      <motion.div initial="hidden" whileInView="visible" viewport={{ once: true, amount: 0.2 }}>
        <div
          ref={trackRef}
          role="region"
          aria-label="Course list"
          tabIndex={0}
          className="horizontal-scroll overflow-x-auto overscroll-x-contain focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
        >
          <ul ref={listRef} className="flex w-max gap-5 px-6 py-4 will-change-transform lg:gap-6 lg:px-12">
            {Array.from({ length: setCount }, (_, set) =>
              // Sets after the first are visual copies for the loop: clickable, but hidden from
              // screen readers and the Tab key so each course is announced once
              [null, ...courses].map((course, index) => (
                <motion.li
                  key={`${set}-${course?.id ?? "all"}`}
                  className={CARD_SIZE}
                  variants={CARD_VARIANTS}
                  custom={set * cardsPerSet + index}
                  aria-hidden={set > 0 || undefined}
                >
                  {course ? <CourseCard course={course} isCopy={set > 0} /> : <ViewAllCard isCopy={set > 0} />}
                </motion.li>
              ))
            )}
          </ul>
        </div>
      </motion.div>

      <div className="mt-6 flex items-center justify-center gap-5">
        <div aria-hidden="true" className="h-0.5 w-48 overflow-hidden rounded-full bg-white/15">
          {/* Two thumbs, one bar apart, so the second enters as the first leaves */}
          <div ref={progressRef} className="relative h-full w-full">
            <div className="absolute inset-y-0 left-0 w-1/3 rounded-full bg-primary" />
            <div className="absolute inset-y-0 -left-full w-1/3 rounded-full bg-primary" />
          </div>
        </div>
        <button
          type="button"
          aria-label={isPlaying ? "Pause moving courses" : "Play moving courses"}
          onClick={() => setIsPlaying((playing) => !playing)}
          className={cn(buttonClass, "motion-reduce:hidden")}
        >
          {isPlaying ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
        </button>
      </div>
    </section>
  )
}

function ViewAllCard({ isCopy }: { isCopy: boolean }) {
  return (
    <Link
      href="/courses"
      tabIndex={isCopy ? -1 : undefined}
      className={cn("group relative block h-full min-h-[420px] overflow-hidden rounded-2xl bg-zinc-900", FOCUS_RING)}
    >
      <div className="absolute inset-0 grid grid-cols-3 grid-rows-3 gap-1 transition-transform duration-700 ease-out group-hover:scale-105 motion-reduce:transform-none">
        {COLLAGE_IMAGES.map((src) => (
          <img key={src} src={src} alt="" loading="lazy" decoding="async" className="h-full min-h-0 w-full object-cover" />
        ))}
      </div>
      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent transition-opacity duration-300 group-hover:opacity-80" />
      <div className="absolute inset-x-6 bottom-6 flex items-center justify-between gap-4">
        <span className="text-3xl font-bold tracking-tight text-white">View all</span>
        <span className="flex size-12 items-center justify-center rounded-[10px] bg-primary text-black transition-transform duration-300 group-hover:rotate-45 motion-reduce:transform-none">
          <ArrowUpRight size={22} aria-hidden="true" />
        </span>
      </div>
    </Link>
  )
}

function CourseCard({ course, isCopy }: { course: Course; isCopy: boolean }) {
  const meta = [
    { icon: Clock, label: course.duration },
    { icon: BookOpen, label: course.lessons ? `${course.lessons} lessons` : "" },
    { icon: Gauge, label: course.level },
  ].filter((item) => item.label)

  return (
    <article className="group relative flex h-full flex-col rounded-2xl bg-[#F8F6F1] p-4 text-zinc-900 transition-transform duration-500 ease-out hover:-translate-y-2 motion-reduce:transform-none">
      <div className="aspect-video overflow-hidden rounded-[10px] bg-zinc-300">
        <img
          src={getMediaUrl(course.image)}
          alt=""
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100"
        />
      </div>

      <h3 className="mt-5 line-clamp-2 text-xl font-semibold tracking-tight">{course.title}</h3>
      <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-zinc-600">{course.description}</p>

      <ul className="mb-5 mt-5 flex flex-wrap gap-x-4 gap-y-2 text-xs text-zinc-700">
        {meta.map(({ icon: Icon, label }) => (
          <li key={label} className="flex items-center gap-2">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-[6px] bg-primary text-black">
              <Icon size={13} aria-hidden="true" />
            </span>
            {label}
          </li>
        ))}
      </ul>

      {/* The link's ::after covers the card, so the whole card is clickable */}
      <Link
        href={`/courses/${course.slug || course.id}`}
        tabIndex={isCopy ? -1 : undefined}
        className="mt-auto flex min-h-12 items-center justify-center rounded-[10px] bg-zinc-900 px-6 text-sm font-semibold text-white transition-colors duration-200 after:absolute after:inset-0 after:rounded-2xl group-hover:bg-primary group-hover:text-black focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-4 focus-visible:after:outline-primary"
      >
        Enroll Now<span className="sr-only">: {course.title}</span>
      </Link>
    </article>
  )
}
