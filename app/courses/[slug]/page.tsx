import type { Metadata } from "next"
import Link from "next/link"
import { cache } from "react"
import { unstable_cache } from "next/cache"
import { notFound } from "next/navigation"
import { createClient } from "@supabase/supabase-js"
import { Navigation } from "@/components/navigation"
import { Footer } from "@/components/footer"
import { CourseEnrollCta } from "@/components/course-enroll-cta"
import { VideoIntroductionPlayer } from "@/components/video-introduction-player"
import { getMediaUrl } from "@/lib/utils"
import { CourseSectionNav } from "@/components/course-section-nav"
import { CourseShowcaseSection } from "@/components/course-showcase-section"
import { SyllabusTimeline } from "@/components/syllabus-timeline"
import { parseShowcaseProjects } from "@/lib/courses/showcase"
import { Award, CheckCircle2, ChevronRight, Lock } from "lucide-react"
import { courses as mockCourses, d5Modules, getLessonCoverImage, CourseModule } from "@/lib/courses-data"
import { generateCourseSchema, generateBreadcrumbSchema, JsonLd, getSiteUrl } from "@/lib/seo"

interface PageProps {
  params: Promise<{ slug: string }>
}

const QUERY_TIMEOUT_MS = 4000

function anonClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      auth: { persistSession: false, autoRefreshToken: false },
      // The built-in retries wait 1s + 2s + 4s, which blocks the page for 7 seconds
      // when Supabase is unreachable. retryOnce() below retries without the long wait.
      db: { retry: false }
    }
  )
}

async function retryOnce<T>(query: () => Promise<T>): Promise<T> {
  try {
    return await query()
  } catch {
    await new Promise((resolve) => setTimeout(resolve, 200))
    return query()
  }
}

// These throw on failure, so the cache only ever stores real database answers.
const fetchCourseRow = unstable_cache(
  (slug: string) =>
    retryOnce(async () => {
      const baseColumns =
        "course_id, title, slug, description, thumbnail_url, price, difficulty, duration, instructor, category, software_used, features, lessons, introduction_url"
      const fullColumns = `${baseColumns}, prerequisite_course_id, showcase_projects`

      const { data, error } = await anonClient()
        .from("courses")
        .select(fullColumns)
        .eq("slug", slug)
        .eq("is_published", true)
        .abortSignal(AbortSignal.timeout(QUERY_TIMEOUT_MS))
        .maybeSingle()

      if (
        error &&
        (error.message?.includes("prerequisite_course_id") ||
          error.message?.includes("showcase_projects"))
      ) {
        const missingPrereq = error.message.includes("prerequisite_course_id")
        const missingShowcase = error.message.includes("showcase_projects")
        const retryCols = [
          baseColumns,
          !missingPrereq ? "prerequisite_course_id" : null,
          !missingShowcase ? "showcase_projects" : null,
        ]
          .filter(Boolean)
          .join(", ")

        const fallback = await anonClient()
          .from("courses")
          .select(retryCols)
          .eq("slug", slug)
          .eq("is_published", true)
          .abortSignal(AbortSignal.timeout(QUERY_TIMEOUT_MS))
          .maybeSingle()

        if (fallback.error && retryCols !== baseColumns) {
          const minimal = await anonClient()
            .from("courses")
            .select(baseColumns)
            .eq("slug", slug)
            .eq("is_published", true)
            .abortSignal(AbortSignal.timeout(QUERY_TIMEOUT_MS))
            .maybeSingle()
          if (minimal.error) throw new Error(minimal.error.message)
          return minimal.data
            ? { ...(minimal.data as any), prerequisite_course_id: null, showcase_projects: [] }
            : null
        }

        if (fallback.error) throw new Error(fallback.error.message)
        return fallback.data
          ? {
              prerequisite_course_id: null,
              showcase_projects: [],
              ...(fallback.data as any),
            }
          : null
      }

      if (error) throw new Error(error.message)
      return data as any
    }),
  ["course-detail"],
  { revalidate: 60, tags: ["courses"] }
)

const fetchPrerequisiteCourse = unstable_cache(
  (prereqCourseId: string) =>
    retryOnce(async () => {
      const { data, error } = await anonClient()
        .from("courses")
        .select("title, slug")
        .eq("course_id", prereqCourseId)
        .eq("is_published", true)
        .abortSignal(AbortSignal.timeout(QUERY_TIMEOUT_MS))
        .maybeSingle()
      if (error) throw new Error(error.message)
      return data
    }),
  ["course-prerequisite"],
  { revalidate: 60, tags: ["courses"] }
)

const fetchModuleRows = unstable_cache(
  (slug: string) =>
    retryOnce(async () => {
      const { data, error } = await anonClient()
        .rpc("get_course_modules", { p_slug: slug })
        .abortSignal(AbortSignal.timeout(QUERY_TIMEOUT_MS))
      if (error) throw new Error(error.message)
      return data
    }),
  ["course-detail-modules"],
  { revalidate: 60, tags: ["courses"] }
)

// cache() shares one lookup between generateMetadata and the page
const getCourse = cache(async (slug: string) => {
  try {
    const data = await fetchCourseRow(slug)
    if (data) return data
  } catch (err) {
    console.warn(`Failed to load course ${slug}, using fallback data:`, err)
  }

  const fallback = mockCourses.find((c) => c.id === slug)
  if (fallback) {
    return {
      course_id: fallback.course_id || fallback.id,
      title: fallback.title,
      slug: fallback.id,
      description: fallback.description,
      thumbnail_url: fallback.image,
      price: parseFloat(fallback.price.replace(/[^0-9.]/g, '')) || 49.99,
      difficulty: fallback.level,
      duration: fallback.duration,
      instructor: fallback.instructor,
      category: fallback.category,
      software_used: fallback.software_used,
      features: fallback.features,
      lessons: fallback.lessons,
      introduction_url: fallback.introduction_url || null
    }
  }
  return null
})

async function getModules(slug: string): Promise<CourseModule[]> {
  try {
    const data = await fetchModuleRows(slug)
    if (Array.isArray(data) && data.length > 0) {
      return data.map((m: any) => ({
        module_id: m.module_id,
        order_index: m.module_order_index,
        module_number: `Module ${String(m.module_order_index).padStart(2, '0')}`,
        title: m.module_title,
        description: m.module_description || '',
        cover_image: m.module_cover_image || getLessonCoverImage(slug, null, m.module_order_index - 1),
        duration_minutes: (m.lessons || []).reduce((sum: number, l: any) => sum + (l.duration_minutes || 0), 0),
        is_preview: (m.lessons || []).some((l: any) => l.is_preview),
        lessons: (m.lessons || []).map((l: any, lIdx: number) => {
          const modCover = m.module_cover_image || getLessonCoverImage(slug, null, m.module_order_index - 1)
          const rawThumb = l.thumbnail_url || l.cover_image || null
          const resolved = getLessonCoverImage(slug, { ...l, thumbnail_url: rawThumb }, lIdx, modCover)
          return {
            ...l,
            thumbnail_url: rawThumb || resolved,
            cover_image: resolved
          }
        })
      }))
    }
  } catch (err) {
    console.warn(`Failed to load modules for ${slug}, using fallback data:`, err)
  }

  if (slug === "d5-masterclass" || slug.includes("d5") || slug === "d4a1b756-12d4-4047-93bd-8b58b94cb146") {
    return d5Modules
  }
  return []
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params
  const course = await getCourse(slug)

  if (!course) {
    return { title: "Course not found - Archtipsbox" }
  }

  const base = getSiteUrl()
  const title = `${course.title} | Architectural Visualization Course`
  const description =
    course.description ||
    `Master ${course.title} with hands-on architectural visualization tutorials, scene assets, and instructor guidance at Archtipsbox.`
  const imageUrl = course.thumbnail_url ? getMediaUrl(course.thumbnail_url) : `${base}/opengraph-image`

  return {
    title,
    description,
    alternates: {
      canonical: `/courses/${slug}`,
    },
    keywords: [
      course.title,
      course.category || "Rendering",
      course.software_used || "ArchViz",
      "Architectural Visualization Course",
      "3D Rendering Masterclass",
      "Archtipsbox"
    ].filter(Boolean),
    openGraph: {
      type: "website",
      title,
      description,
      url: `/courses/${slug}`,
      images: [
        {
          url: imageUrl,
          width: 1200,
          height: 630,
          alt: course.title,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [imageUrl],
    },
  }
}

function formatDuration(minutes: number) {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return [hours > 0 && `${hours}h`, rest > 0 && `${rest}m`].filter(Boolean).join(" ")
}

export default async function CourseLandingPage({ params }: PageProps) {
  const { slug } = await params
  const [course, modules] = await Promise.all([getCourse(slug), getModules(slug)])

  if (!course) notFound()

  const prereqId = (course as any).prerequisite_course_id as string | null | undefined
  let prerequisiteCourse: { title: string; slug: string } | null = null
  if (prereqId) {
    try {
      prerequisiteCourse = await fetchPrerequisiteCourse(prereqId)
    } catch {
      prerequisiteCourse = null
    }
  }

  const totalLessons = modules.reduce((sum, m) => sum + (m.lessons?.length || 0), 0)
  const totalMinutes = modules.reduce((sum, m) => sum + (m.duration_minutes || 0), 0)

  const features = Array.isArray((course as any).features) ? (course as any).features : []
  const showcaseProjects = parseShowcaseProjects((course as any).showcase_projects)

  const courseSchema = generateCourseSchema({
    title: course.title,
    description: course.description || "",
    slug,
    price: course.price,
    instructor: course.instructor,
    image: course.thumbnail_url ? getMediaUrl(course.thumbnail_url) : undefined,
    category: course.category
  })

  const breadcrumbSchema = generateBreadcrumbSchema([
    { name: "Home", url: "/" },
    { name: "Courses", url: "/courses" },
    { name: course.title, url: `/courses/${slug}` }
  ])

  const timelineItems = modules.map((mod, idx) => ({
    id: mod.module_id,
    href: `/courses/${slug}/modules/${mod.module_id}`,
    label: mod.module_number || `Module ${String(mod.order_index || idx + 1).padStart(2, "0")}`,
    // The label already shows the number, so "01. Introduction" becomes "Introduction"
    title: mod.title.replace(/^\s*(module\s*)?\d+\s*[.:]\s*/i, "") || mod.title,
    description: mod.description,
    image: getMediaUrl(mod.cover_image || getLessonCoverImage(course.slug || slug, null, idx)),
    durationMinutes: mod.duration_minutes || 0,
    lessonCount: mod.lessons?.length || 0,
    isPreview: Boolean(mod.is_preview)
  }))

  const lessonCount = totalLessons || course.lessons || 0
  const facts = [
    { label: "Level", value: course.difficulty || "Intermediate" },
    { label: "Duration", value: course.duration || formatDuration(totalMinutes) || "Self-paced" },
    { label: "Lessons", value: String(lessonCount) },
    { label: "Instructor", value: course.instructor || "Archtipsbox Team" }
  ]

  const sections = [
    ...(showcaseProjects.length > 0 ? [{ id: "outcomes", label: "What you'll build" }] : []),
    { id: "syllabus", label: "Syllabus" },
    { id: "about", label: "About the course" },
    ...(features.length > 0 ? [{ id: "learn", label: "What you'll learn" }] : []),
    { id: "included", label: "What's included" }
  ]

  return (
    <main data-sticky-layout className="min-h-screen bg-background">
      <JsonLd data={courseSchema} />
      <JsonLd data={breadcrumbSchema} />
      <Navigation />

      <div className="pt-16 sm:pt-20 md:pt-24 lg:grid lg:grid-cols-[320px_minmax(0,1fr)]">
        {/* Side panel: course name, sections, price */}
        <aside className="border-b border-white/10 lg:border-b-0 lg:border-r">
          <div className="flex flex-col gap-8 px-6 py-10 lg:sticky lg:top-24 lg:min-h-[calc(100vh-6rem)] lg:px-8">
            <div>
              {course.category && (
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-primary">{course.category}</p>
              )}
              <h1 className="text-balance text-3xl font-bold leading-tight tracking-tight text-white">{course.title}</h1>
              <dl className="mt-6 grid grid-cols-2 gap-x-4 gap-y-4">
                {facts.map(({ label, value }) => (
                  <div key={label}>
                    <dt className="text-xs text-zinc-400">{label}</dt>
                    <dd className="mt-0.5 text-sm font-medium text-white">{value}</dd>
                  </div>
                ))}
              </dl>
            </div>

            <div className="hidden lg:block">
              <CourseSectionNav sections={sections} />
            </div>

            <div className="border-t border-white/10 pt-6 lg:mt-auto space-y-4">
              {prerequisiteCourse && (
                <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-200 flex items-start gap-2">
                  <Lock className="size-3.5 shrink-0 mt-0.5 text-amber-400" aria-hidden="true" />
                  <span>
                    Prerequisite: Complete{" "}
                    <Link
                      href={`/courses/${prerequisiteCourse.slug}`}
                      className="underline font-semibold text-amber-100 hover:text-white"
                    >
                      {prerequisiteCourse.title}
                    </Link>{" "}
                    before starting this course.
                  </span>
                </div>
              )}
              <p className="flex items-baseline gap-2">
                <span className="text-3xl font-bold text-white">${Number(course.price ?? 49.99).toFixed(2)}</span>
                <span className="text-xs text-zinc-400">one-time purchase</span>
              </p>
              <CourseEnrollCta courseId={course.course_id} slug={course.slug} />
            </div>
          </div>
        </aside>

        <div className="min-w-0">
          <div className="px-6 pt-8 lg:px-10">
            <nav aria-label="Breadcrumb">
              <ol className="flex flex-wrap items-center gap-2 text-xs font-medium text-zinc-400">
                <li><Link href="/" className="hover:text-primary">Home</Link></li>
                <li aria-hidden="true"><ChevronRight className="size-3" /></li>
                <li><Link href="/courses" className="hover:text-primary">Courses</Link></li>
                <li aria-hidden="true"><ChevronRight className="size-3" /></li>
                <li aria-current="page" className="text-white">{course.title}</li>
              </ol>
            </nav>
          </div>

          {showcaseProjects.length > 0 && (
            <CourseShowcaseSection projects={showcaseProjects} courseTitle={course.title} />
          )}

          <section id="syllabus" aria-labelledby="syllabus-heading" className="relative scroll-mt-24 px-6 py-10 lg:px-10">
            {/* Large background word that stays in view while the modules scroll past */}
            <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-40 top-40 select-none">
              <p className="sticky top-[42vh] overflow-hidden text-center text-[clamp(3.5rem,12vw,13rem)] font-bold uppercase leading-none tracking-tight text-white/[0.06]">
                Syllabus
              </p>
            </div>

            <div className="relative">
              <h2 id="syllabus-heading" className="sr-only">Course syllabus</h2>

              {timelineItems.length > 0 ? (
                <SyllabusTimeline items={timelineItems} />
              ) : (
                <div className="flex min-h-[50vh] items-center justify-center text-center">
                  <div>
                    <p className="text-xl font-semibold text-white">The syllabus is on its way</p>
                    <p className="mt-2 text-sm text-zinc-400">We will publish the modules for this course soon.</p>
                  </div>
                </div>
              )}
            </div>
          </section>

          <section id="about" className="scroll-mt-24 border-t border-white/10 px-6 py-16 lg:px-10">
            <h2 className="text-3xl font-bold tracking-tight text-white">About the course</h2>
            {course.description && (
              <p className="mt-4 max-w-2xl whitespace-pre-line text-base leading-relaxed text-zinc-300">{course.description}</p>
            )}
            {course.introduction_url && (
              <div className="relative mt-8 aspect-video w-full max-w-3xl overflow-hidden bg-black">
                <VideoIntroductionPlayer
                  introductionUrl={getMediaUrl(course.introduction_url)}
                  thumbnailUrl={course.thumbnail_url ? getMediaUrl(course.thumbnail_url) : undefined}
                  title={course.title}
                />
              </div>
            )}
          </section>

          {features.length > 0 && (
            <section id="learn" className="scroll-mt-24 border-t border-white/10 px-6 py-16 lg:px-10">
              <h2 className="text-3xl font-bold tracking-tight text-white">What you&apos;ll learn</h2>
              <ul className="mt-6 grid max-w-3xl grid-cols-1 gap-4 sm:grid-cols-2">
                {features.map((feature: string) => (
                  <li key={feature} className="flex items-start gap-3 text-base text-zinc-300">
                    <CheckCircle2 className="mt-1 size-4 shrink-0 text-primary" aria-hidden="true" />
                    {feature}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section id="included" className="scroll-mt-24 border-t border-white/10 px-6 py-16 lg:px-10">
            <h2 className="text-3xl font-bold tracking-tight text-white">What&apos;s included</h2>
            <ul className="mt-6 grid max-w-3xl grid-cols-1 gap-4 sm:grid-cols-2">
              {[
                "Lifetime access to all lessons",
                "Instructor-graded exercises",
                "Verifiable completion certificate",
                "Secure HD streaming with Bunny CDN"
              ].map((perk) => (
                <li key={perk} className="flex items-start gap-3 text-base text-zinc-300">
                  <CheckCircle2 className="mt-1 size-4 shrink-0 text-primary" aria-hidden="true" />
                  {perk}
                </li>
              ))}
            </ul>
            <div className="mt-10 flex max-w-3xl items-start gap-4 border-l-2 border-primary pl-5">
              <Award className="mt-0.5 size-6 shrink-0 text-primary" aria-hidden="true" />
              <div>
                <h3 className="text-base font-semibold text-white">Earn a certificate</h3>
                <p className="mt-1 text-sm leading-relaxed text-zinc-400">
                  Complete every lesson in this masterclass to receive a verifiable Archtipsbox certificate with a unique serial number.
                </p>
              </div>
            </div>
          </section>
        </div>
      </div>

      <Footer />
    </main>
  )
}
