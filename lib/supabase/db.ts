import { SupabaseClient } from '@supabase/supabase-js'
import { Project } from '@/lib/projects-data'
import { Course, CourseModule, d5Modules, getLessonCoverImage, resolveLessonId, resolveCourseUuid, COURSE_UUID_MAP } from '@/lib/courses-data'
import { Testimonial } from '@/lib/testimonials-data'
import { YoutubeVideo } from '@/types/youtube-video'

// Mock fallbacks to ensure frontend keeps running if Supabase is offline or unseeded
import { projects as mockProjects } from '@/lib/projects-data'
import { courses as mockCourses } from '@/lib/courses-data'
import { testimonials as mockTestimonials } from '@/lib/testimonials-data'

/**
 * Maps database project object with nested joins to the frontend Project type.
 */
export function mapDbProjectToFrontend(dbProj: any): Project {
  const details = dbProj.project_details || {}

  const gallery = {
    exterior: [] as string[],
    interior: [] as string[],
    details: [] as string[],
    aerial: [] as string[]
  }

  if (dbProj.project_gallery && Array.isArray(dbProj.project_gallery)) {
    dbProj.project_gallery.forEach((g: any) => {
      const type = g.gallery_type as keyof typeof gallery
      if (gallery[type]) {
        gallery[type].push(g.image_url)
      }
    })
  }

  const videos = dbProj.project_videos && Array.isArray(dbProj.project_videos)
    ? dbProj.project_videos.map((v: any) => v.video_url)
    : []

  const testimonial = dbProj.project_testimonials
    ? {
        quote: dbProj.project_testimonials.quote,
        author: dbProj.project_testimonials.author,
        role: dbProj.project_testimonials.role
      }
    : undefined

  return {
    id: dbProj.slug,
    title: dbProj.title,
    category: dbProj.category,
    description: dbProj.description || "",
    image: dbProj.cover_image_url,
    year: dbProj.year,
    location: dbProj.location,
    price: dbProj.price,
    details: {
      client: details.client || "",
      scope: details.scope || "",
      software: Array.isArray(details.software) ? details.software : [],
      duration: details.duration || "",
      area: details.area || undefined,
      bedrooms: details.bedrooms || undefined,
      bathrooms: details.bathrooms || undefined,
      floors: details.floors || undefined,
      features: Array.isArray(details.features) ? details.features : [],
      challenges: Array.isArray(details.challenges) ? details.challenges : [],
      solutions: Array.isArray(details.solutions) ? details.solutions : []
    },
    images: dbProj.project_gallery && Array.isArray(dbProj.project_gallery)
      ? dbProj.project_gallery.map((g: any) => g.image_url)
      : [],
    gallery,
    videos: videos.length > 0 ? videos : undefined,
    testimonials: testimonial,
    behanceId: dbProj.behance_id || undefined,
    behanceUrl: dbProj.behance_url || undefined
  }
}

/**
 * Maps database course object to the frontend Course type.
 */
export function mapDbCourseToFrontend(dbCourse: any): Course {
  return {
    id: dbCourse.slug,
    course_id: dbCourse.course_id,
    title: dbCourse.title,
    description: dbCourse.description || "",
    image: dbCourse.thumbnail_url || "/placeholder.svg",
    category: dbCourse.category,
    duration: dbCourse.duration,
    level: dbCourse.difficulty,
    price: dbCourse.price || 49.99,
    features: Array.isArray(dbCourse.features) ? dbCourse.features : [],
    instructor: dbCourse.instructor || "Bun Sambath",
    students: dbCourse.students || 0,
    lessons: dbCourse.lessons || 0,
    introduction_url: dbCourse.introduction_url || null,
    software_used: dbCourse.software_used || "",
    thumbnail_url: dbCourse.thumbnail_url || null,
    prerequisite_course_id: dbCourse.prerequisite_course_id || null
  }
}

/**
 * Database Fetch & Query helper functions
 */
export const db = {
  /**
   * Projects
   */
  async getProjects(
    supabase: SupabaseClient,
    filters?: { category?: string; featured?: boolean; limit?: number }
  ): Promise<Project[]> {
    try {
      let query = supabase
        .from('projects')
        .select('*')
        .eq('is_published', true)
        .order('created_at', { ascending: false })

      if (filters?.category && filters.category !== 'All') {
        query = query.ilike('category', filters.category)
      }
      if (filters?.featured !== undefined) {
        query = query.eq('is_featured', filters.featured)
      }
      if (filters?.limit) {
        query = query.limit(filters.limit)
      }

      const { data, error } = await query

      if (error) throw error
      if (!data || data.length === 0) return mockProjects

      return data.map((dbProj: any) => {
        const galleryUrls = Array.isArray(dbProj.gallery_images_json)
          ? dbProj.gallery_images_json
          : []

        const gallery = {
          exterior: galleryUrls,
          interior: [] as string[],
          details: [] as string[],
          aerial: [] as string[]
        }

        const software = dbProj.software_used 
          ? dbProj.software_used.split(',').map((s: string) => s.trim()).filter(Boolean)
          : []

        const isBehance = Boolean(dbProj.behance_id || dbProj.behance_url)

        return {
          id: dbProj.slug,
          project_id: dbProj.project_id,
          title: dbProj.title,
          category: dbProj.category || "Exterior",
          description: dbProj.description || "",
          image: dbProj.cover_image_url || "/placeholder.jpg",
          year: dbProj.year || "2026",
          location: dbProj.location || (isBehance ? "" : "Online"),
          price: dbProj.price || "",
          details: {
            client: dbProj.client || (isBehance ? "" : "ArchViz Client"),
            scope: dbProj.scope || (isBehance ? "" : "Visualization"),
            software: software,
            duration: isBehance ? "" : "4 weeks",
            area: undefined,
            bedrooms: undefined,
            bathrooms: undefined,
            floors: undefined,
            features: Array.isArray(dbProj.features_json) ? dbProj.features_json : [],
            challenges: Array.isArray(dbProj.challenges_json) ? dbProj.challenges_json : [],
            solutions: Array.isArray(dbProj.solutions_json) ? dbProj.solutions_json : []
          },
          images: galleryUrls,
          gallery,
          videos: undefined,
          testimonials: undefined,
          behanceId: dbProj.behance_id || undefined,
          behanceUrl: dbProj.behance_url || undefined
        }
      })
    } catch (err) {
      console.warn("Failed to fetch projects from Supabase, falling back to mock data:", err)
      return mockProjects
    }
  },

  async getProjectBySlug(supabase: SupabaseClient, slug: string): Promise<Project | null> {
    try {
      const { data, error } = await supabase
        .from('projects')
        .select('*')
        .eq('slug', slug)
        .eq('is_published', true)
        .single()

      if (error) throw error
      if (!data) return mockProjects.find(p => p.id === slug) || null

      const galleryUrls = Array.isArray(data.gallery_images_json)
        ? data.gallery_images_json
        : []

      const gallery = {
        exterior: galleryUrls,
        interior: [] as string[],
        details: [] as string[],
        aerial: [] as string[]
      }

      const software = data.software_used 
        ? data.software_used.split(',').map((s: string) => s.trim()).filter(Boolean)
        : []

      const isBehance = Boolean(data.behance_id || data.behance_url)

      return {
        id: data.slug,
        project_id: data.project_id,
        title: data.title,
        category: data.category || "Exterior",
        description: data.description || "",
        image: data.cover_image_url || "/placeholder.jpg",
        year: data.year || "2026",
        location: data.location || (isBehance ? "" : "Online"),
        price: data.price || "",
        details: {
          client: data.client || (isBehance ? "" : "ArchViz Client"),
          scope: data.scope || (isBehance ? "" : "Visualization"),
          software: software,
          duration: isBehance ? "" : "4 weeks",
          area: undefined,
          bedrooms: undefined,
          bathrooms: undefined,
          floors: undefined,
          features: Array.isArray(data.features_json) ? data.features_json : [],
          challenges: Array.isArray(data.challenges_json) ? data.challenges_json : [],
          solutions: Array.isArray(data.solutions_json) ? data.solutions_json : []
        },
        images: galleryUrls,
        gallery,
        videos: undefined,
        testimonials: undefined,
        behanceId: data.behance_id || undefined,
        behanceUrl: data.behance_url || undefined
      }
    } catch (err) {
      console.warn(`Failed to fetch project ${slug} from Supabase, falling back to mock data:`, err)
      return mockProjects.find(p => p.id === slug) || null
    }
  },

  /**
   * Courses
   */
  async getCourses(supabase: SupabaseClient, category?: string): Promise<Course[]> {
    try {
      let query = supabase.from('courses').select('*').eq('is_published', true)

      if (category && category !== 'All') {
        query = query.ilike('category', category)
      }

      const { data, error } = await query

      if (error) throw error
      if (!data || data.length === 0) return mockCourses

      return data.map(mapDbCourseToFrontend)
    } catch (err) {
      console.warn("Failed to fetch courses from Supabase, falling back to mock data:", err)
      return mockCourses
    }
  },

  /**
   * Testimonials
   */
  async getTestimonials(supabase: SupabaseClient): Promise<Testimonial[]> {
    try {
      const { data, error } = await supabase
        .from('testimonials')
        .select('*')
        .order('created_at', { ascending: false })

      if (error) throw error
      if (!data || data.length === 0) return mockTestimonials

      return data.map((t: any) => ({
        id: t.id,
        name: t.name,
        role: t.role,
        organization: t.organization,
        text: t.text
      }))
    } catch (err) {
      console.warn("Failed to fetch testimonials from Supabase, falling back to mock data:", err)
      return mockTestimonials
    }
  },

  /**
   * Contact Inquiry Form Submissions
   */
  async submitContactMessage(
    supabase: SupabaseClient,
    message: { name: string; email: string; company?: string; message: string }
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const { error } = await supabase
        .from('contact_messages')
        .insert({
          name: message.name,
          email: message.email,
          company: message.company || null,
          message: message.message
        })

      if (error) throw error
      return { success: true }
    } catch (err: any) {
      console.error("Failed to insert contact message in database:", err)
      return { success: false, error: err.message || "Database write error" }
    }
  },

  /**
   * LMS Lessons & Watch Progress
   */
  async getCourseBySlug(supabase: SupabaseClient, slug: string): Promise<Course | null> {
    try {
      const isUuid = /^[0-9a-f-]{36}$/i.test(slug)
      let courseQuery = supabase.from('courses').select('*')
      if (isUuid) {
        courseQuery = courseQuery.eq('course_id', slug)
      } else {
        courseQuery = courseQuery.eq('slug', slug)
      }
      const { data, error } = await courseQuery.maybeSingle()

      if (error) throw error
      if (data) return mapDbCourseToFrontend(data)

      const targetSlug = isUuid
        ? Object.keys(COURSE_UUID_MAP).find(k => COURSE_UUID_MAP[k] === slug) || slug
        : slug
      return mockCourses.find(c => c.id === targetSlug || c.slug === targetSlug || c.course_id === slug) || null
    } catch (err) {
      console.warn(`Failed to fetch course by slug ${slug}:`, err)
      const isUuid = /^[0-9a-f-]{36}$/i.test(slug)
      const targetSlug = isUuid
        ? Object.keys(COURSE_UUID_MAP).find(k => COURSE_UUID_MAP[k] === slug) || slug
        : slug
      return mockCourses.find(c => c.id === targetSlug || c.slug === targetSlug || c.course_id === slug) || null
    }
  },

  async getCourseLessons(supabase: SupabaseClient, courseId: string): Promise<any[]> {
    if (!courseId) return []

    const isD5 = courseId === 'd4a1b756-12d4-4047-93bd-8b58b94cb146' || courseId === 'd5c66d93-3d02-466d-a77b-6c6a46cd4cf7' || courseId === 'd5-masterclass' || courseId.toLowerCase().includes('d5')
    const courseUuid = resolveCourseUuid(courseId)

    // Tier 1: Try get_course_curriculum RPC (fast, SECURITY DEFINER, works with anon & authenticated)
    try {
      const { data: rpcData, error: rpcError } = await supabase
        .rpc('get_course_curriculum', { p_slug: courseId })

      if (!rpcError && Array.isArray(rpcData) && rpcData.length > 0) {
        return rpcData.map((l: any, idx: number) => ({
          lesson_id: l.lesson_id,
          course_id: courseUuid || courseId,
          title: l.title,
          video_url: null as string | null,
          duration: (l.duration_minutes || 0) * 60,
          is_preview: Boolean(l.is_preview),
          order_index: l.order_index ?? idx + 1,
          downloadable_asset_url: l.downloadable_asset_url || null,
          thumbnail_url: l.thumbnail_url || null,
          cover_image: l.thumbnail_url || getLessonCoverImage(courseId, l, idx)
        }))
      }
    } catch (rpcErr) {
      console.warn(`RPC get_course_curriculum failed for ${courseId}:`, rpcErr)
    }

    // Tier 2: Try direct SELECT of non-sensitive columns only (never select('*') to prevent permission denied)
    if (courseUuid && /^[0-9a-f-]{36}$/i.test(courseUuid)) {
      try {
        const { data, error } = await supabase
          .from('lessons')
          .select('lesson_id, course_id, title, duration_minutes, order_index, is_preview, thumbnail_url, downloadable_asset_url, video_external_id, video_source_type')
          .eq('course_id', courseUuid)
          .order('order_index', { ascending: true })

        if (!error && Array.isArray(data) && data.length > 0) {
          return data.map((l: any, idx: number) => ({
            lesson_id: l.lesson_id,
            course_id: l.course_id,
            title: l.title,
            video_url: l.video_external_id || null,
            video_external_id: l.video_external_id || null,
            video_source_type: l.video_source_type || 'direct',
            duration: (l.duration_minutes || 0) * 60,
            is_preview: Boolean(l.is_preview),
            order_index: l.order_index ?? idx + 1,
            downloadable_asset_url: l.downloadable_asset_url || null,
            thumbnail_url: l.thumbnail_url || null,
            cover_image: l.thumbnail_url || getLessonCoverImage(courseId, l, idx)
          }))
        }
      } catch (selectErr) {
        console.warn(`Direct lessons select failed for ${courseId}:`, selectErr)
      }
    }

    // Tier 3: Fetch from server-side route handler /api/courses/[courseId]/lessons (uses service role)
    if (typeof window !== 'undefined') {
      try {
        const res = await fetch(`/api/courses/${encodeURIComponent(courseId)}/lessons`)
        if (res.ok) {
          const apiLessons = await res.json()
          if (Array.isArray(apiLessons) && apiLessons.length > 0) {
            return apiLessons.map((l: any, idx: number) => ({
              lesson_id: l.lesson_id,
              course_id: l.course_id || courseId,
              title: l.title,
              video_url: null as string | null,
              duration: (l.duration_minutes || 0) * 60,
              is_preview: Boolean(l.is_preview),
              order_index: l.order_index ?? idx + 1,
              downloadable_asset_url: l.downloadable_asset_url || null,
              thumbnail_url: l.thumbnail_url || null,
              cover_image: l.thumbnail_url || getLessonCoverImage(courseId, l, idx)
            }))
          }
        }
      } catch (apiErr) {
        console.warn(`Fetch /api/courses/${courseId}/lessons failed:`, apiErr)
      }
    }

    // Tier 4: Fallback for D5 Masterclass
    if (isD5) {
      return d5Modules.flatMap(m => m.lessons || []).map(l => ({
        lesson_id: l.lesson_id,
        course_id: courseId,
        title: l.title,
        video_url: null,
        duration: (l.duration_minutes || 0) * 60,
        is_preview: l.is_preview,
        order_index: l.order_index,
        downloadable_asset_url: null,
        thumbnail_url: l.cover_image,
        cover_image: l.cover_image
      }))
    }

    return []
  },

  async getCourseModules(supabase: SupabaseClient, courseIdOrSlug: string): Promise<CourseModule[]> {
    if (!courseIdOrSlug) return []

    const isD5 = courseIdOrSlug === 'd4a1b756-12d4-4047-93bd-8b58b94cb146' ||
      courseIdOrSlug === 'd5c66d93-3d02-466d-a77b-6c6a46cd4cf7' ||
      courseIdOrSlug === 'd5-masterclass' ||
      courseIdOrSlug.toLowerCase().includes('d5')

    try {
      const { data: rpcData, error: rpcError } = await supabase.rpc('get_course_modules', { p_slug: courseIdOrSlug })

      if (!rpcError && Array.isArray(rpcData) && rpcData.length > 0) {
        return rpcData.map((m: any) => {
          const modCover = m.module_cover_image || getLessonCoverImage(courseIdOrSlug, null, (m.module_order_index || 1) - 1)
          return {
            module_id: m.module_id,
            course_id: m.course_id,
            order_index: m.module_order_index,
            module_number: `Module ${String(m.module_order_index).padStart(2, '0')}`,
            title: m.module_title,
            description: m.module_description || '',
            cover_image: modCover,
            duration_minutes: m.duration_minutes || 0,
            is_preview: Boolean(m.is_preview),
            lessons: (m.lessons || []).map((l: any, lIdx: number) => {
              const lessonThumb = l.thumbnail_url || l.cover_image || null
              const resolvedCover = getLessonCoverImage(
                courseIdOrSlug,
                { ...l, thumbnail_url: lessonThumb },
                lIdx,
                modCover
              )
              return {
                ...l,
                thumbnail_url: lessonThumb || resolvedCover,
                cover_image: resolvedCover,
                video_url: l.video_external_id || l.video_url || null,
                video_external_id: l.video_external_id || l.video_url || null
              }
            })
          }
        })
      }
    } catch (err) {
      console.warn(`RPC get_course_modules failed for ${courseIdOrSlug}:`, err)
    }

    if (isD5) {
      return d5Modules
    }

    // Tier 3: Fetch lessons directly and group into a default Module 01 if no explicit modules exist
    try {
      const fallbackLessons = await this.getCourseLessons(supabase, courseIdOrSlug)
      if (Array.isArray(fallbackLessons) && fallbackLessons.length > 0) {
        return [{
          module_id: `mod-01-${courseIdOrSlug}`,
          course_id: courseIdOrSlug,
          order_index: 1,
          module_number: "Module 01",
          title: "Module 01: Course Curriculum",
          description: "All lessons included in this course.",
          cover_image: getLessonCoverImage(courseIdOrSlug, null, 0),
          duration_minutes: fallbackLessons.reduce((acc: number, l: any) => acc + Math.round((l.duration || 0) / 60), 0),
          is_preview: fallbackLessons.some((l: any) => l.is_preview),
          lessons: fallbackLessons.map((l: any, idx: number) => ({
            lesson_id: l.lesson_id,
            module_id: `mod-01-${courseIdOrSlug}`,
            order_index: l.order_index ?? idx + 1,
            title: l.title,
            duration_minutes: Math.round((l.duration || 0) / 60) || 15,
            is_preview: Boolean(l.is_preview),
            downloadable_asset_url: l.downloadable_asset_url || null,
            video_url: l.video_url || l.video_external_id || null,
            video_external_id: l.video_external_id || l.video_url || null,
            cover_image: l.cover_image || l.thumbnail_url
          }))
        }]
      }
    } catch (fallbackErr) {
      console.warn(`Fallback lessons fetch failed for ${courseIdOrSlug}:`, fallbackErr)
    }

    return []
  },

  async getLessonProgress(supabase: SupabaseClient, userId: string, lessonId: string): Promise<any | null> {
    try {
      const { data, error } = await supabase
        .from('lesson_progress')
        .select('*')
        .eq('student_id', userId)
        .eq('lesson_id', lessonId)
        .single()

      if (error && error.code !== 'PGRST116') throw error
      return data || null
    } catch (err) {
      console.warn(`Failed to fetch lesson progress for user ${userId} and lesson ${lessonId}:`, err)
      return null
    }
  },

  async updateLessonProgress(
    supabase: SupabaseClient,
    progress: { userId: string; courseId: string; lessonId: string; watchedSeconds: number; isCompleted: boolean }
  ): Promise<{ success: boolean; xpAwarded?: number; unlockedNextModuleId?: string | null; error?: string }> {
    try {
      if (typeof window !== 'undefined') {
        try {
          const res = await fetch('/api/classroom/progress', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              userId: progress.userId,
              courseId: progress.courseId,
              lessonId: progress.lessonId,
              watchedSeconds: progress.watchedSeconds,
              isCompleted: progress.isCompleted
            })
          })

          if (res.ok) {
            const payload = await res.json().catch(() => ({}))
            return {
              success: true,
              xpAwarded: typeof payload.xpAwarded === 'number' ? payload.xpAwarded : 0,
              unlockedNextModuleId: payload.unlockedNextModuleId ?? null,
            }
          }
          const errData = await res.json().catch(() => null)
          console.warn("db.updateLessonProgress: API returned error, attempting fallback:", errData)
        } catch (fetchErr) {
          console.warn("db.updateLessonProgress: API fetch failed, falling back to direct client upsert:", fetchErr)
        }
      }

      const courseUuid = resolveCourseUuid(progress.courseId)
      console.log("db.updateLessonProgress: Triggering upsert with data:", { ...progress, courseUuid })
      const { error } = await supabase
        .from('lesson_progress')
        .upsert({
          student_id: progress.userId,
          course_id: courseUuid || progress.courseId,
          lesson_id: progress.lessonId,
          watched_seconds: Math.floor(progress.watchedSeconds),
          is_completed: progress.isCompleted,
          completed_at: progress.isCompleted ? new Date().toISOString() : null,
          last_watched_at: new Date().toISOString()
        }, { onConflict: 'student_id,lesson_id' })

      if (error) {
        console.error("db.updateLessonProgress: Upsert failed:", error)
        throw error
      }
      console.log("db.updateLessonProgress: Upsert succeeded.")
      return { success: true }
    } catch (err: any) {
      console.error("Failed to update lesson progress:", err)
      return { success: false, error: err.message }
    }
  },

  async checkCourseAccess(supabase: SupabaseClient, userId: string, courseId: string): Promise<boolean> {
    try {
      const courseUuid = resolveCourseUuid(courseId)
      const isUuid = /^[0-9a-f-]{36}$/i.test(courseUuid)

      // 0. Check if user belongs to bypass list (configured via NEXT_PUBLIC_BYPASS_EMAILS, for testing only)
      const { data: { user } } = await supabase.auth.getUser()
      const bypassEmails = (process.env.NEXT_PUBLIC_BYPASS_EMAILS || '')
        .split(',')
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean)
      if (user && user.email && bypassEmails.includes(user.email.toLowerCase())) {
        // Automatically ensure they are enrolled in the course so database RLS doesn't block queries!
        if (isUuid) {
          try {
            const { data: existing } = await supabase
              .from('course_enrollments')
              .select('status')
              .eq('student_id', user.id)
              .eq('course_id', courseUuid)
              .single()

            if (!existing) {
              await supabase
                .from('course_enrollments')
                .insert({
                  student_id: user.id,
                  course_id: courseUuid,
                  status: 'active'
                })
            }
          } catch (e) {
            console.warn("Bypass auto-enrollment failed:", e)
          }
        }
        return true
      }

      // 1. Check if user is an admin or instructor (they always have access)
      const { data: profile } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', userId)
        .single()

      if (profile && (profile.role === 'admin' || profile.role === 'instructor')) {
        return true
      }

      // 2. Check if student has an active direct enrollment (direct purchase) for the course
      if (isUuid) {
        const { data: enrollment } = await supabase
          .from('course_enrollments')
          .select('status')
          .eq('student_id', userId)
          .eq('course_id', courseUuid)
          .maybeSingle()

        if (enrollment && enrollment.status === 'active') {
          return true
        }
      }

      // 3. Check if student has an active subscription satisfying the course plan requirement
      let courseQuery = supabase.from('courses').select('required_plan_id, slug')
      if (isUuid) {
        courseQuery = courseQuery.eq('course_id', courseUuid)
      } else {
        courseQuery = courseQuery.eq('slug', courseId)
      }
      const { data: courseData } = await courseQuery.maybeSingle()

      if (!courseData) return false
      
      // Determine required plan level with safety code fallbacks if DB is not fully populated
      let requiredPlanId = courseData.required_plan_id
      if (requiredPlanId === null || requiredPlanId === undefined) {
        if (courseData.slug === 'photoshop-masterclass') {
          requiredPlanId = 3 // Mentorship
        } else if (['d5-masterclass', 'enscape-masterclass', 'indesign-masterclass'].includes(courseData.slug || '')) {
          requiredPlanId = 2 // Student Pro
        }
      }
      
      // If the course requires a subscription plan level to unlock
      if (requiredPlanId !== null && requiredPlanId !== undefined) {
        const { data: subscription } = await supabase
          .from('user_subscriptions')
          .select('plan_id, current_period_end')
          .eq('user_id', userId)
          .eq('status', 'active')
          .maybeSingle()

        if (subscription) {
          const isExpired =
            !subscription.current_period_end ||
            new Date(subscription.current_period_end) <= new Date()
          if (isExpired) return false
          return subscription.plan_id >= requiredPlanId
        }
      }

      return false
    } catch (err) {
      console.warn(`Failed to check course access for user ${userId}:`, err)
      return false
    }
  },

  /**
   * Exercises & Submissions
   */
  async getLessonExercise(supabase: SupabaseClient, lessonId: string): Promise<any | null> {
    try {
      const resolvedId = resolveLessonId(lessonId)
      if (!resolvedId || !/^[0-9a-f-]{36}$/i.test(resolvedId)) {
        return null
      }

      const { data, error } = await supabase
        .from('exercises')
        .select('*')
        .eq('lesson_id', resolvedId)
        .order('exercise_id')
        .limit(1)
        .maybeSingle()

      if (error) throw error
      return data || null
    } catch (err) {
      console.warn(`Failed to fetch exercise for lesson ${lessonId}:`, err)
      return null
    }
  },

  async getUserCourseAccessMap(
    supabase: SupabaseClient,
    userId: string,
    courses: any[]
  ): Promise<Record<string, boolean>> {
    try {
      // 0. Check bypass emails
      const { data: { user } } = await supabase.auth.getUser()
      const bypassEmails = (process.env.NEXT_PUBLIC_BYPASS_EMAILS || '')
        .split(',')
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean)
      
      const isBypass = !!(user && user.email && bypassEmails.includes(user.email.toLowerCase()))

      // 1. Fetch profile, enrollments, and subscription in parallel
      const [profileRes, enrollmentsRes, subRes] = await Promise.all([
        supabase.from('profiles').select('role').eq('id', userId).maybeSingle(),
        supabase.from('course_enrollments').select('course_id, status').eq('student_id', userId),
        supabase.from('user_subscriptions').select('plan_id, current_period_end').eq('user_id', userId).eq('status', 'active').maybeSingle()
      ])

      const role = profileRes.data?.role
      const isAdminOrInstructor = role === 'admin' || role === 'instructor'
      
      const activeEnrollments = new Set(
        (enrollmentsRes.data || [])
          .filter((e: any) => e.status === 'active')
          .map((e: any) => e.course_id)
      )

      const sub = subRes.data
      const isSubActive = sub && (!sub.current_period_end || new Date(sub.current_period_end) > new Date())
      const activePlanId = isSubActive ? sub.plan_id : null

      const accessMap: Record<string, boolean> = {}

      for (const course of courses) {
        const cId = course.course_id || course.id
        
        // Auto-enroll bypass emails if not enrolled
        if (isBypass) {
          if (cId && !activeEnrollments.has(cId)) {
            try {
              await supabase.from('course_enrollments').upsert({
                student_id: userId,
                course_id: cId,
                status: 'active'
              }, { onConflict: 'student_id,course_id' })
            } catch (e) {
              console.warn("Bypass auto-enrollment failed in map:", e)
            }
          }
          accessMap[cId] = true
          continue
        }

        if (isAdminOrInstructor) {
          accessMap[cId] = true
          continue
        }

        if (activeEnrollments.has(cId)) {
          accessMap[cId] = true
          continue
        }

        // Determine required plan level
        let requiredPlanId = course.required_plan_id
        if (requiredPlanId === null || requiredPlanId === undefined) {
          if (course.slug === 'photoshop-masterclass') {
            requiredPlanId = 3 // Mentorship
          } else if (['d5-masterclass', 'enscape-masterclass', 'indesign-masterclass'].includes(course.slug || '')) {
            requiredPlanId = 2 // Student Pro
          }
        }

        if (requiredPlanId !== null && requiredPlanId !== undefined) {
          accessMap[cId] = activePlanId !== null && activePlanId >= requiredPlanId
        } else {
          accessMap[cId] = false
        }
      }

      return accessMap
    } catch (err) {
      console.warn(`Failed to build course access map for user ${userId}:`, err)
      const fallbackMap: Record<string, boolean> = {}
      courses.forEach(c => { fallbackMap[c.course_id || c.id] = false })
      return fallbackMap
    }
  },

  async submitExercise(
    supabase: SupabaseClient,
    submission: { exerciseId: string; studentId: string; files: any[] }
  ): Promise<{ success: boolean; xpAwarded?: number; unlockedNextModuleId?: string | null; error?: string }> {
    try {
      if (typeof window !== 'undefined') {
        try {
          const res = await fetch('/api/classroom/exercises/submit', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              exerciseId: submission.exerciseId,
              files: submission.files,
            }),
          })
          if (res.ok) {
            const payload = await res.json().catch(() => ({}))
            return {
              success: true,
              xpAwarded: typeof payload.xpAwarded === 'number' ? payload.xpAwarded : 0,
              unlockedNextModuleId: payload.unlockedNextModuleId ?? null,
            }
          }
          const errData = await res.json().catch(() => null)
          if (res.status === 401 || res.status === 403 || res.status === 400) {
            return { success: false, error: errData?.error || 'Failed to submit exercise' }
          }
        } catch (fetchErr) {
          console.warn('db.submitExercise: API fetch failed, falling back to direct client insert:', fetchErr)
        }
      }

      const { error } = await supabase
        .from('exercise_submissions')
        .insert({
          exercise_id: submission.exerciseId,
          student_id: submission.studentId,
          submission_files_json: submission.files,
          status: 'submitted'
        })

      if (error) throw error
      return { success: true }
    } catch (err: any) {
      console.error("Failed to submit exercise:", err)
      return { success: false, error: err.message }
    }
  },

  /**
   * Student Showcase Work
   */
  async getStudentWorkPosts(
    supabase: SupabaseClient,
    filters?: { field?: string; search?: string; limit?: number; onlyPublished?: boolean }
  ): Promise<any[]> {
    try {
      let query = supabase
        .from('student_work_posts')
        .select('*, ratings:student_work_ratings(rating)')

      if (filters?.onlyPublished !== false) {
        query = query.eq('is_published', true)
      }

      if (filters?.field && filters.field !== 'All') {
        query = query.ilike('architecture_field', filters.field)
      }

      if (filters?.search) {
        query = query.or(`title.ilike.%${filters.search}%,student_name.ilike.%${filters.search}%,software_used.ilike.%${filters.search}%`)
      }

      if (filters?.limit) {
        query = query.limit(filters.limit)
      }

      query = query.order('created_at', { ascending: false })

      const { data, error } = await query
      if (error) throw error

      return (data || []).map((post: any) => {
        const ratings = post.ratings || []
        const count = ratings.length
        const avg = count > 0 ? ratings.reduce((sum: number, r: any) => sum + r.rating, 0) / count : 0
        return {
          ...post,
          average_rating: parseFloat(avg.toFixed(1)),
          ratings_count: count
        }
      })
    } catch (err) {
      console.error("Failed to get student work posts:", err)
      return []
    }
  },

  async getStudentWorkPostBySlug(
    supabase: SupabaseClient,
    slug: string
  ): Promise<any> {
    try {
      const { data, error } = await supabase
        .from('student_work_posts')
        .select('*, ratings:student_work_ratings(rating)')
        .eq('slug', slug)
        .maybeSingle()

      if (error) throw error
      if (!data) return null

      const ratings = data.ratings || []
      const count = ratings.length
      const avg = count > 0 ? ratings.reduce((sum: number, r: any) => sum + r.rating, 0) / count : 0

      return {
        ...data,
        average_rating: parseFloat(avg.toFixed(1)),
        ratings_count: count
      }
    } catch (err) {
      console.error("Failed to get student work by slug:", err)
      return null
    }
  },

  async getStudentWorkRatings(
    supabase: SupabaseClient,
    postId: string
  ): Promise<any[]> {
    try {
      const { data, error } = await supabase
        .from('student_work_ratings')
        .select('*, profiles:student_id(full_name, avatar_url)')
        .eq('post_id', postId)
        .order('created_at', { ascending: false })

      if (error) throw error
      return data || []
    } catch (err) {
      console.error("Failed to get ratings for post:", err)
      return []
    }
  },

  async getUserRatingForPost(
    supabase: SupabaseClient,
    postId: string,
    userId: string
  ): Promise<any> {
    try {
      const { data, error } = await supabase
        .from('student_work_ratings')
        .select('*')
        .eq('post_id', postId)
        .eq('student_id', userId)
        .maybeSingle()

      if (error) throw error
      return data
    } catch (err) {
      console.error("Failed to get user rating for post:", err)
      return null
    }
  },

  async rateStudentWork(
    supabase: SupabaseClient,
    payload: { post_id: string; student_id: string; rating: number; feedback?: string }
  ): Promise<any> {
    const { data, error } = await supabase
      .from('student_work_ratings')
      .upsert({
        post_id: payload.post_id,
        student_id: payload.student_id,
        rating: payload.rating,
        feedback: payload.feedback,
        created_at: new Date().toISOString()
      }, { onConflict: 'post_id,student_id' })
      .select()
      .single()

    if (error) throw error
    return data
  },

  async deleteStudentWorkPost(
    supabase: SupabaseClient,
    postId: string
  ): Promise<void> {
    const { error } = await supabase
      .from('student_work_posts')
      .delete()
      .eq('id', postId)

    if (error) throw error
  },

  /**
   * YouTube Videos
   */
  async getYoutubeVideos(
    supabase: SupabaseClient,
    filters?: { category?: string; search?: string; limit?: number }
  ): Promise<YoutubeVideo[]> {
    try {
      let query = supabase.from('youtube_videos').select('*')

      if (filters?.category && filters.category !== 'All') {
        query = query.eq('category', filters.category)
      }

      if (filters?.search) {
        query = query.or(`title.ilike.%${filters.search}%,description.ilike.%${filters.search}%`)
      }

      if (filters?.limit) {
        query = query.limit(filters.limit)
      }

      query = query.order('published_at', { ascending: false })

      const { data, error } = await query
      if (error) throw error
      return data || []
    } catch (err) {
      console.error("Failed to fetch youtube videos from Supabase:", err)
      return []
    }
  },

  async addYoutubeVideo(
    supabase: SupabaseClient,
    video: { video_id: string; title: string; description?: string; category: string; is_featured: boolean; published_at?: string }
  ): Promise<YoutubeVideo> {
    const { data, error } = await supabase
      .from('youtube_videos')
      .insert({
        video_id: video.video_id,
        title: video.title,
        description: video.description || null,
        category: video.category,
        is_featured: video.is_featured,
        published_at: video.published_at || new Date().toISOString()
      })
      .select()
      .single()

    if (error) throw error
    return data
  },

  async updateYoutubeVideo(
    supabase: SupabaseClient,
    id: string,
    video: { title: string; description?: string; category: string; is_featured: boolean; published_at?: string }
  ): Promise<YoutubeVideo> {
    const { data, error } = await supabase
      .from('youtube_videos')
      .update({
        title: video.title,
        description: video.description || null,
        category: video.category,
        is_featured: video.is_featured,
        published_at: video.published_at
      })
      .eq('id', id)
      .select()
      .single()

    if (error) throw error
    return data
  },

  async deleteYoutubeVideo(
    supabase: SupabaseClient,
    id: string
  ): Promise<void> {
    const { error } = await supabase
      .from('youtube_videos')
      .delete()
      .eq('id', id)

    if (error) throw error
  },

  async getLessonResources(
    supabase: SupabaseClient,
    lessonId: string
  ): Promise<any[]> {
    if (!lessonId) return []
    try {
      const resolvedId = resolveLessonId(lessonId)
      const { data, error } = await supabase
        .from('lesson_resources')
        .select('*')
        .eq('lesson_id', resolvedId)
        .order('order_index', { ascending: true })

      if (error || !data || data.length === 0) {
        return []
      }
      return data
    } catch {
      return []
    }
  },

  async getUserActiveDevices(
    supabase: SupabaseClient,
    userId: string
  ): Promise<any[]> {
    if (!userId) return []
    try {
      const { data, error } = await supabase
        .from('user_active_devices')
        .select('*')
        .eq('user_id', userId)
        .order('last_active_at', { ascending: false })

      if (error || !data) return []
      return data
    } catch {
      return []
    }
  },

  async revokeUserActiveDevice(
    supabase: SupabaseClient,
    deviceId: string
  ): Promise<void> {
    if (!deviceId) return
    const { error } = await supabase
      .from('user_active_devices')
      .delete()
      .eq('id', deviceId)

    if (error) throw error
  }
}
