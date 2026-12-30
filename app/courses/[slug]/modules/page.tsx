export const dynamic = "force-dynamic"

import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { createClient } from "@supabase/supabase-js"
import { LearningPathShell } from "@/components/gamification/learning-path/LearningPathShell"
import { parseShowcaseProjects } from "@/lib/courses/showcase"
import { courses as mockCourses, d5Modules, getLessonCoverImage, CourseModule } from "@/lib/courses-data"

interface PageProps {
  params: Promise<{ slug: string }>
}

function anonClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  )
}

async function getCourse(slug: string) {
  const baseColumns =
    "course_id, title, slug, description, thumbnail_url, price, difficulty, duration, instructor, category"
  try {
    const { data, error } = await anonClient()
      .from("courses")
      .select(`${baseColumns}, showcase_projects`)
      .eq("slug", slug)
      .eq("is_published", true)
      .maybeSingle()

    if (error && error.message?.includes("showcase_projects")) {
      const fallbackRow = await anonClient()
        .from("courses")
        .select(baseColumns)
        .eq("slug", slug)
        .eq("is_published", true)
        .maybeSingle()
      if (fallbackRow.data) {
        return { ...fallbackRow.data, showcase_projects: [] }
      }
    } else if (data) {
      return {
        ...data,
        showcase_projects: parseShowcaseProjects((data as any).showcase_projects),
      }
    }
  } catch {}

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
      showcase_projects: parseShowcaseProjects(fallback.showcase_projects),
    }
  }
  return null
}

async function getModules(slug: string): Promise<CourseModule[]> {
  try {
    const { data } = await anonClient().rpc("get_course_modules", { p_slug: slug })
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
        lessons: m.lessons || []
      }))
    }
  } catch {}

  if (slug === "d5-masterclass" || slug.includes("d5") || slug === "d4a1b756-12d4-4047-93bd-8b58b94cb146") {
    return d5Modules
  }
  return []
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params
  const course = await getCourse(slug)

  if (!course) {
    return { title: "Modules not found - Archtipsbox" }
  }

  return {
    title: `Course Modules | ${course.title} - Archtipsbox`,
    description: course.description || undefined
  }
}

export default async function CourseModulesOverviewPage({ params }: PageProps) {
  const { slug } = await params
  const course = await getCourse(slug)

  if (!course) notFound()

  const modules = await getModules(slug)

  return (
    <main
      data-sticky-layout
      className="min-h-screen"
      style={{ backgroundColor: "#060010" }}
    >
      <LearningPathShell course={course} modules={modules} />
    </main>
  )
}
