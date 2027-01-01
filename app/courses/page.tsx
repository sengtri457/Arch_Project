"use client"

import { useState, useEffect, Suspense } from "react"
import Link from "next/link"
import { AnimatePresence, motion } from "framer-motion"
import { ArrowRight, Check, ChevronDown, Clock3, Loader2 } from "lucide-react"

import { Navigation } from "@/components/navigation"
import { Footer } from "@/components/footer"
import { MotionPreferences, SMOOTH_EASE } from "@/components/reveal"
import { cn, getMediaUrl } from "@/lib/utils"
import { useCourses, useCourseAccessMap } from "@/lib/react-query/hooks/use-courses"
import { createClient } from "@/lib/supabase/client"

const SOFTWARE_FILTERS = ["D5 Render", "AutoCAD", "SketchUp", "InDesign", "Photoshop", "Enscape"]

const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9ACD32]"

type Course = NonNullable<ReturnType<typeof useCourses>["data"]>[number]

function usesSoftware(course: Course, software: string) {
  const used = (course.software_used || "").toLowerCase()
  const wanted = software.toLowerCase()
  return used !== "" && (used.includes(wanted) || wanted.includes(used))
}

function formatPrice(price: Course["price"]) {
  return price ? `$${parseFloat(price.toString().replace(/[^0-9.]/g, "")).toFixed(2)}` : "$49.99"
}

/** "1 weeks" -> "1 week" */
function formatDuration(duration: string) {
  return duration?.replace(/^1 (\w+)s$/, "1 $1")
}

function CourseCard({
  course,
  index,
  unlocked,
  pending,
}: {
  course: Course
  index: number
  unlocked: boolean
  pending: boolean
}) {
  const courseTargetSlug = course.slug || course.id
  const detailsHref = `/courses/${courseTargetSlug}`
  const facts = [
    formatDuration(course.duration),
    `${course.lessons} ${Number(course.lessons) === 1 ? "lesson" : "lessons"}`,
    course.level,
  ].filter(Boolean)

  return (
    <motion.li
      layout="position"
      initial={{ opacity: 0, y: 28 }}
      animate={{
        opacity: 1,
        y: 0,
        transition: { duration: 0.55, delay: Math.min(index, 5) * 0.06, ease: SMOOTH_EASE },
      }}
      exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.18 } }}
      transition={{ layout: { duration: 0.45, ease: SMOOTH_EASE } }}
      className="h-full"
    >
      <article className="group flex h-full flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0c0817] transition-colors duration-300 hover:border-white/25">
        {/* The title below links to the same page, so keyboard users skip this one */}
        <Link href={detailsHref} tabIndex={-1} aria-hidden="true" className="block aspect-video overflow-hidden bg-zinc-900">
          <img
            src={course.image ? getMediaUrl(course.image) : "/placeholder.svg"}
            alt=""
            className="size-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.04] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
          />
        </Link>

        <div className="flex flex-1 flex-col p-5 sm:p-6">
          <p className="text-sm text-zinc-400">{[course.category, course.software_used].filter(Boolean).join(" · ")}</p>

          <h2 className="mt-2 text-xl font-semibold leading-snug text-white text-balance">
            <Link href={detailsHref} className={cn("transition-colors duration-200 hover:text-[#9ACD32]", FOCUS_RING)}>
              {course.title}
            </Link>
          </h2>

          <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-zinc-400">{course.description}</p>

          <p className="mt-4 text-sm text-zinc-300">
            {facts.map((fact, i) => (
              <span key={i} className="capitalize">
                {i > 0 && <span aria-hidden="true" className="mx-2 text-zinc-600">/</span>}
                {fact}
              </span>
            ))}
          </p>
          <p className="mt-1 text-sm text-zinc-400">Taught by {course.instructor}</p>

          <div className="mt-auto pt-6">
            <div className="flex min-h-11 items-center justify-between gap-4 border-t border-white/10 pt-5">
              {unlocked ? (
                <>
                  <span className="inline-flex items-center gap-1.5 text-sm text-zinc-300">
                    <Check aria-hidden="true" className="size-4 text-[#9ACD32]" />
                    Enrolled
                  </span>
                  <CardAction href={`/courses/${courseTargetSlug}/modules`}>Open Learning Path</CardAction>
                </>
              ) : pending ? (
                <span className="inline-flex min-h-11 items-center gap-2 text-sm text-amber-300">
                  <Clock3 aria-hidden="true" className="size-4" />
                  Waiting for approval
                </span>
              ) : (
                <>
                  <p>
                    <span className="block text-xl font-semibold tabular-nums text-white">{formatPrice(course.price)}</span>
                    <span className="text-xs text-zinc-400">One-time payment</span>
                  </p>
                  <CardAction href={`/checkout?courseId=${course.course_id || course.id}`}>Enroll now</CardAction>
                </>
              )}
            </div>
          </div>
        </div>
      </article>
    </motion.li>
  )
}

function CardAction({ href, children }: { href: string; children: string }) {
  return (
    <Link
      href={href}
      className={cn(
        "group/action inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-xl bg-[#9ACD32] px-4 text-sm font-semibold text-black transition duration-200 hover:bg-[#aede46] active:scale-[0.97]",
        FOCUS_RING
      )}
    >
      {children}
      <ArrowRight
        aria-hidden="true"
        className="size-4 transition-transform duration-200 group-hover/action:translate-x-1 motion-reduce:transition-none"
      />
    </Link>
  )
}

function CardSkeletons() {
  return (
    <div role="status" aria-label="Loading courses" className="grid gap-6 md:grid-cols-2 lg:grid-cols-3 lg:gap-8">
      {[1, 2, 3].map((i) => (
        <div key={i} className="animate-pulse overflow-hidden rounded-2xl border border-white/10 bg-[#0c0817] motion-reduce:animate-none">
          <div className="aspect-video bg-white/5" />
          <div className="space-y-4 p-6">
            <div className="h-4 w-1/2 bg-white/5" />
            <div className="h-6 w-3/4 bg-white/10" />
            <div className="h-10 bg-white/5" />
            <div className="h-4 w-2/3 bg-white/5" />
            <div className="h-11 bg-white/5" />
          </div>
        </div>
      ))}
    </div>
  )
}

function CoursesContent() {
  const [selectedCategory, setSelectedCategory] = useState("All")
  const [selectedSoftware, setSelectedSoftware] = useState("All")
  const { data: courses = [], isLoading } = useCourses()
  const { data: accessMap = {} } = useCourseAccessMap()
  const [pendingCourseIds, setPendingCourseIds] = useState<string[]>([])

  useEffect(() => {
    const supabase = createClient()
    async function loadPending() {
      const {
        data: { user },
      } = await supabase.auth.getUser()
      if (!user) return
      const { data } = await supabase
        .from("pending_enrollments")
        .select("course_id")
        .eq("email", user.email?.toLowerCase())
        .eq("status", "pending")
      if (data) {
        setPendingCourseIds(data.map((d) => d.course_id))
      }
    }
    loadPending()
  }, [])

  const categories = ["All", ...new Set(courses.map((c) => c.category).filter((c) => c && c !== "All"))]
  // Only offer software that at least one course teaches, so a choice never starts out empty
  const softwareOptions = SOFTWARE_FILTERS.filter((software) => courses.some((c) => usesSoftware(c, software)))

  const filteredCourses = courses.filter(
    (course) =>
      (selectedCategory === "All" || course.category === selectedCategory) &&
      (selectedSoftware === "All" || usesSoftware(course, selectedSoftware))
  )

  return (
    <main className="min-h-screen bg-[#060010] text-white">
      <Navigation />

      <MotionPreferences>
        <div className="container mx-auto max-w-7xl px-4 pb-24 pt-28 sm:px-6 md:pb-32 md:pt-40">
          <motion.header
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, ease: SMOOTH_EASE }}
          >
            <h1 className="text-4xl font-bold tracking-tight sm:text-5xl md:text-6xl">Learn with Us</h1>
            <p className="mt-4 max-w-2xl text-base leading-relaxed text-zinc-300 sm:text-lg">
              Master photorealistic rendering, architectural animation, and post-production workflows with
              industry-graded curriculums.
            </p>
          </motion.header>

          {isLoading ? (
            <div className="mt-12 md:mt-16">
              <CardSkeletons />
            </div>
          ) : (
            <>
              <div className="mb-8 mt-10 flex flex-col gap-4 border-b border-white/10 md:mt-14 md:flex-row md:items-center md:justify-between">
                <div
                  role="group"
                  aria-label="Filter by category"
                  className="horizontal-scroll order-2 -mb-px flex gap-6 overflow-x-auto overflow-y-hidden md:order-1"
                >
                  {categories.map((category) => {
                    const active = selectedCategory === category
                    return (
                      <button
                        key={category}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setSelectedCategory(category)}
                        className={cn(
                          "relative min-h-12 shrink-0 cursor-pointer whitespace-nowrap text-sm font-medium transition-colors duration-200 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#9ACD32]",
                          active ? "text-white" : "text-zinc-400 hover:text-white"
                        )}
                      >
                        {category === "All" ? "All courses" : category}
                        {active && (
                          <motion.span
                            layoutId="course-category-underline"
                            className="absolute inset-x-0 bottom-0 h-0.5 bg-[#9ACD32]"
                            transition={{ type: "spring", stiffness: 420, damping: 36 }}
                          />
                        )}
                      </button>
                    )
                  })}
                </div>

                <div className="order-1 flex items-center justify-between gap-5 md:order-2 md:pb-2">
                  <p role="status" className="text-sm tabular-nums text-zinc-400">
                    {filteredCourses.length} {filteredCourses.length === 1 ? "course" : "courses"}
                  </p>
                  {softwareOptions.length > 1 && (
                    <div className="relative">
                      <select
                        aria-label="Filter by software"
                        value={selectedSoftware}
                        onChange={(event) => setSelectedSoftware(event.target.value)}
                        className={cn(
                          "min-h-11 cursor-pointer appearance-none rounded-xl border border-white/15 bg-[#0c0817] pl-4 pr-10 text-base text-zinc-200 transition-colors duration-200 hover:border-white/30 sm:text-sm",
                          FOCUS_RING
                        )}
                      >
                        <option value="All">All software</option>
                        {softwareOptions.map((software) => (
                          <option key={software} value={software}>
                            {software}
                          </option>
                        ))}
                      </select>
                      <ChevronDown
                        aria-hidden="true"
                        className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-zinc-400"
                      />
                    </div>
                  )}
                </div>
              </div>

              <ul className="relative grid gap-6 md:grid-cols-2 lg:grid-cols-3 lg:gap-8">
                <AnimatePresence mode="popLayout">
                  {filteredCourses.map((course, index) => (
                    <CourseCard
                      key={course.id}
                      course={course}
                      index={index}
                      unlocked={Boolean(accessMap[course.course_id || course.id])}
                      pending={pendingCourseIds.includes(course.course_id || course.id)}
                    />
                  ))}
                </AnimatePresence>
              </ul>

              {filteredCourses.length === 0 && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.3, delay: 0.15 }}
                  className="py-20 text-center"
                >
                  <p className="text-zinc-300">No courses match these filters.</p>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCategory("All")
                      setSelectedSoftware("All")
                    }}
                    className={cn(
                      "mt-2 min-h-11 cursor-pointer px-3 text-sm font-semibold text-[#9ACD32] underline-offset-4 hover:underline",
                      FOCUS_RING
                    )}
                  >
                    Clear filters
                  </button>
                </motion.div>
              )}
            </>
          )}
        </div>
      </MotionPreferences>

      <Footer />
    </main>
  )
}

export default function CoursesPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#060010] flex flex-col items-center justify-center gap-3 text-zinc-400">
          <Loader2 className="w-8 h-8 animate-spin text-[#9ACD32]" />
          <span className="text-xs">Loading course catalog...</span>
        </div>
      }
    >
      <CoursesContent />
    </Suspense>
  )
}
