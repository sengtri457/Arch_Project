"use client"

import * as React from "react"
import { useState, useEffect, useRef, use } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"
import { useAuth } from "@/components/auth-provider"
import { Navigation } from "@/components/navigation"
import { Footer } from "@/components/footer"
import { createClient } from "@/lib/supabase/client"
import { db } from "@/lib/supabase/db"
import { SecureVideoPlayer } from "@/components/secure-video-player"
import { LessonComments } from "@/components/lesson-comments"
import { CourseModulesAccordionSidebar } from "@/components/course-modules-accordion-sidebar"
import { LessonResourceDrawer } from "@/components/lesson-resource-drawer"
import { ChapterQuizCard } from "@/components/gamification/ChapterQuizCard"
import { StageQuestBar, resolveRequiredChapterHref } from "@/components/gamification/StageQuestBar"
import { UnlockCelebrationBanner } from "@/components/gamification/UnlockCelebrationBanner"
import { Button } from "@/components/ui/button"
import { getMediaUrl } from "@/lib/utils"
import {
  CheckCircle,
  Circle,
  Play,
  Loader2,
  Lock,
  ArrowLeft,
  ChevronRight,
  Send,
  Award,
  RotateCcw,
  ShieldAlert,
} from "lucide-react"
import {
  useClassroomCourse,
  useClassroomModules,
  useClassroomProgress,
  useClassroomCertificate,
  useVideoUrl,
  useClassroomAccess,
  useLessonExercise,
  useLessonResources,
  useUpdateProgress,
} from "@/lib/react-query/hooks/use-classroom"
import { useCourseProgression } from "@/lib/react-query/hooks/use-gamification"
import type {
  MissingRequirement,
  ModuleProgressionStatus,
  QuizSubmitResult,
} from "@/lib/gamification/types"
import {
  d5Modules,
  getLessonCoverImage,
  resolveCourseUuid,
  type CourseModule,
  type Lesson,
} from "@/lib/courses-data"

interface PageProps {
  params: Promise<{ slug: string; moduleId: string }>
}

function getEmbedUrl(rawUrl: string | undefined | null): string | null {
  if (!rawUrl) return null
  const url = rawUrl.trim()
  if (!url) return null

  if (/^\d+[\/:][0-9a-f-]{36}$/i.test(url)) {
    const formatted = url.replace(":", "/")
    return `https://iframe.mediadelivery.net/embed/${formatted}?autoplay=1`
  }

  if (url.includes("mediadelivery.net") || url.includes("iframe.mediadelivery.net")) {
    return url.includes("?") ? `${url}&autoplay=1` : `${url}?autoplay=1`
  }

  if (/^[0-9A-Za-z_-]{11}$/.test(url)) {
    return `https://www.youtube.com/embed/${url}?autoplay=1`
  }

  if (url.includes("youtube.com") || url.includes("youtu.be")) {
    let videoId = ""
    if (url.includes("youtube.com/watch")) {
      const match = url.match(/[?&]v=([^&#]+)/)
      videoId = match ? match[1] : ""
    } else if (url.includes("youtu.be/")) {
      const parts = url.split("youtu.be/")
      videoId = parts[parts.length - 1].split(/[?#]/)[0]
    } else if (url.includes("youtube.com/embed/")) {
      const parts = url.split("youtube.com/embed/")
      videoId = parts[parts.length - 1].split(/[?#]/)[0]
    }
    return videoId ? `https://www.youtube.com/embed/${videoId}?autoplay=1` : null
  }

  if (url.includes("vimeo.com") || /^\d+$/.test(url)) {
    const match = url.match(/vimeo\.com\/(\d+)/)
    const videoId = match ? match[1] : (/^\d+$/.test(url) ? url : "")
    return videoId ? `https://player.vimeo.com/video/${videoId}?autoplay=1` : null
  }

  return null
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default function SpecificModuleClassroomPage({ params }: PageProps) {
  const { slug, moduleId } = use(params)
  const { user, profile, loading } = useAuth()
  const router = useRouter()
  const queryClient = useQueryClient()
  const supabase = createClient()

  const { data: course } = useClassroomCourse(slug)
  const courseId = course?.course_id || resolveCourseUuid(slug)
  const courseIdentifier = courseId || slug
  const { data: modules = [], isLoading: loadingModules } = useClassroomModules(courseIdentifier)
  const { data: progressList = [] } = useClassroomProgress(user?.id, courseId)
  const { data: hasAccessRaw, isLoading: loadingAccess } = useClassroomAccess(user?.id, courseId)
  const hasAccess = hasAccessRaw ?? null
  const { data: existingCert } = useClassroomCertificate(user?.id, courseId)
  const { data: progression } = useCourseProgression(user?.id, courseId, Boolean(hasAccess))

  const candidateModules = modules.length > 0
    ? modules
    : (slug.includes("d5") || slug === "d5-masterclass" || course?.title?.toLowerCase().includes("d5"))
    ? d5Modules
    : []

  const decodedModuleId = decodeURIComponent(moduleId || "")
  const mod: CourseModule | undefined = candidateModules.find(
    (m, idx) =>
      m.module_id === moduleId ||
      m.lesson_id === moduleId ||
      String(m.order_index) === moduleId ||
      String(idx + 1) === moduleId ||
      m.module_id === decodedModuleId
  ) || candidateModules[0]

  const lessons: Lesson[] = mod?.lessons || []

  const [selectedLesson, setSelectedLesson] = useState<Lesson | null>(null)
  const [celebration, setCelebration] = useState<{
    xpAwarded: number
    unlockedModuleId: string | null
  } | null>(null)
  const [lockedNotice, setLockedNotice] = useState<ModuleProgressionStatus | null>(null)

  // Restore ?lesson=<id> from URL after hydration without requiring a Suspense boundary.
  useEffect(() => {
    if (typeof window === "undefined" || lessons.length === 0 || selectedLesson) return
    const queryLessonId = new URLSearchParams(window.location.search).get("lesson")
    if (!queryLessonId) return
    const match = lessons.find((l) => l.lesson_id === queryLessonId)
    if (match) {
      queueMicrotask(() => setSelectedLesson(match))
    }
  }, [lessons, selectedLesson])

  useEffect(() => {
    if (!loading && !user) {
      router.push(`/login?next=/courses/${slug}/modules/${moduleId}`)
    }
  }, [user, loading, router, slug, moduleId])

  const currentLesson = selectedLesson || lessons[0] || null
  const activeLessonId = currentLesson?.lesson_id
  const activeModuleOwner =
    candidateModules.find((m) =>
      (m.lessons || []).some((l) => l.lesson_id === activeLessonId)
    ) || mod
  const activeModuleId =
    activeModuleOwner?.module_id && UUID_REGEX.test(activeModuleOwner.module_id)
      ? activeModuleOwner.module_id
      : undefined
  const activeModuleProgression = activeModuleId
    ? progression?.modules.find((m) => m.moduleId === activeModuleId) ?? null
    : null
  const isActiveModuleUnlocked = activeModuleProgression ? activeModuleProgression.unlocked : true
  const canViewLessonBody = isActiveModuleUnlocked || Boolean(currentLesson?.is_preview)

  const { data: dbResources = [] } = useLessonResources(activeLessonId)
  const lessonResources =
    dbResources && dbResources.length > 0
      ? dbResources
      : currentLesson?.downloadable_asset_url
      ? null
      : currentLesson?.resources || null

  const canAccessVideo = Boolean(
    currentLesson?.is_preview ||
      profile?.role === "admin" ||
      profile?.role === "instructor" ||
      hasAccess
  )
  const { data: videoData, isLoading: loadingVideo, error: videoError } = useVideoUrl(
    activeLessonId,
    canAccessVideo
  )
  const updateProgress = useUpdateProgress()

  const { data: exerciseData } = useLessonExercise(activeLessonId)
  const [exercise, setExercise] = useState<any | null>(null)
  const [submissionStatus, setSubmissionStatus] = useState<string | null>(null)
  const [submissionScore, setSubmissionScore] = useState<number | null>(null)
  const [submissionFeedback, setSubmissionFeedback] = useState<string | null>(null)
  const [submissionUrl, setSubmissionUrl] = useState("")
  const [submissionNotes, setSubmissionNotes] = useState("")
  const [isSubmittingExercise, setIsSubmittingExercise] = useState(false)

  const lastLoggedTime = useRef<number>(0)
  const isUpdatingProgress = useRef<boolean>(false)

  useEffect(() => {
    setExercise(exerciseData ?? null)
  }, [exerciseData])

  useEffect(() => {
    let cancelled = false
    async function loadSubmission() {
      if (!user || !activeLessonId) return
      try {
        let activeEx = exerciseData ?? null
        if (!activeEx) {
          activeEx = await db.getLessonExercise(supabase, activeLessonId)
          if (!cancelled) setExercise(activeEx)
        }
        if (activeEx?.exercise_id) {
          const { data: subData } = await supabase
            .from("exercise_submissions")
            .select("status, score, instructor_feedback")
            .eq("exercise_id", activeEx.exercise_id)
            .eq("student_id", user.id)
            .order("submitted_at", { ascending: false })
            .limit(1)
            .maybeSingle()

          if (cancelled) return
          if (subData) {
            setSubmissionStatus(subData.status)
            setSubmissionScore(subData.score)
            setSubmissionFeedback(subData.instructor_feedback)
          } else {
            setSubmissionStatus(null)
            setSubmissionScore(null)
            setSubmissionFeedback(null)
          }
        } else if (!cancelled) {
          setSubmissionStatus(null)
          setSubmissionScore(null)
          setSubmissionFeedback(null)
        }
      } catch (err) {
        console.error("Error loading lesson submission:", err)
      }
    }

    void loadSubmission()
    setSubmissionUrl("")
    setSubmissionNotes("")
    return () => {
      cancelled = true
    }
  }, [user, activeLessonId, supabase, exerciseData])

  const targetLessonId = currentLesson?.lesson_id || (currentLesson as any)?.id
  const currentProgressRecord = progressList.find((p: any) => p.lesson_id === targetLessonId)
  const isCurrentLessonCompleted = Boolean(currentProgressRecord?.is_completed)
  const [isTogglingComplete, setIsTogglingComplete] = useState(false)

  const handleToggleComplete = async () => {
    if (!user || !course || !currentLesson || isTogglingComplete || !canViewLessonBody) return
    setIsTogglingComplete(true)
    const activeCourseId = course.course_id || course.id
    const newCompleted = !isCurrentLessonCompleted
    const watched = newCompleted
      ? currentLesson.duration_minutes
        ? currentLesson.duration_minutes * 60
        : 120
      : currentProgressRecord?.watched_seconds || 0

    try {
      const result = await updateProgress.mutateAsync({
        userId: user.id,
        courseId: activeCourseId,
        lessonId: targetLessonId,
        watchedSeconds: watched,
        isCompleted: newCompleted,
      })

      if (newCompleted && ((result.xpAwarded && result.xpAwarded > 0) || result.unlockedNextModuleId)) {
        setCelebration({
          xpAwarded: result.xpAwarded || 0,
          unlockedModuleId: result.unlockedNextModuleId ?? null,
        })
        queryClient.invalidateQueries({ queryKey: ["gamification"] })
      }
    } catch (err) {
      console.error("Failed to toggle completion:", err)
    } finally {
      setIsTogglingComplete(false)
    }
  }

  const handleTimeUpdate = async (currentTime: number, duration: number) => {
    if (!user || !course || !currentLesson || isUpdatingProgress.current || !canViewLessonBody) return
    const activeCourseId = course.course_id || course.id
    const timeDiff = currentTime - lastLoggedTime.current
    const isFinished = duration > 0 && currentTime >= duration * 0.9

    if (lastLoggedTime.current === 0 || timeDiff >= 10 || isFinished) {
      isUpdatingProgress.current = true
      lastLoggedTime.current = currentTime

      const isCompleted =
        isFinished ||
        progressList.some(
          (p: any) =>
            (p.lesson_id === targetLessonId || p.lesson_id === currentLesson.lesson_id) &&
            p.is_completed
        )

      try {
        const result = await updateProgress.mutateAsync({
          userId: user.id,
          courseId: activeCourseId,
          lessonId: targetLessonId,
          watchedSeconds: currentTime,
          isCompleted,
        })

        if ((result.xpAwarded && result.xpAwarded > 0) || result.unlockedNextModuleId) {
          setCelebration({
            xpAwarded: result.xpAwarded || 0,
            unlockedModuleId: result.unlockedNextModuleId ?? null,
          })
          queryClient.invalidateQueries({ queryKey: ["gamification"] })
        }
      } catch (err) {
        console.error("Progress update error:", err)
      } finally {
        isUpdatingProgress.current = false
      }
    }
  }

  const handleSubmission = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user || !currentLesson || !submissionUrl || !canViewLessonBody) return
    setIsSubmittingExercise(true)
    try {
      let activeExerciseId = exercise?.exercise_id
      if (!activeExerciseId) {
        const { data: ensuredExercise, error: exerciseError } = await supabase.rpc(
          "ensure_lesson_exercise",
          {
            p_lesson_id: currentLesson.lesson_id,
            p_title: `Practice Task for ${currentLesson.title}`,
          }
        )
        if (exerciseError) throw new Error(exerciseError.message)
        activeExerciseId = (ensuredExercise as any).exercise_id
        setExercise(ensuredExercise as any)
      }

      const result = await db.submitExercise(supabase, {
        exerciseId: activeExerciseId,
        studentId: user.id,
        files: [{ url: submissionUrl, notes: submissionNotes }],
      })

      if (result.success) {
        setSubmissionStatus("submitted")
        queryClient.invalidateQueries({ queryKey: ["gamification"] })
        if ((result.xpAwarded && result.xpAwarded > 0) || result.unlockedNextModuleId) {
          setCelebration({
            xpAwarded: result.xpAwarded || 0,
            unlockedModuleId: result.unlockedNextModuleId ?? null,
          })
        }
      } else {
        alert(`Failed to submit: ${result.error}`)
      }
    } catch (err: any) {
      alert(`Error: ${err.message || err}`)
    } finally {
      setIsSubmittingExercise(false)
    }
  }

  // Playback strictly uses the gated server API response so locked URLs cannot leak.
  const activeVideo = videoData
    ? {
        url: videoData.url,
        format: (videoData.format as "hls" | "direct") || "direct",
      }
    : null

  const moduleCover =
    mod?.cover_image ||
    (mod as any)?.cover_image_url ||
    getLessonCoverImage(slug, null, (mod?.order_index || 1) - 1)
  const currentCoverUrl = getLessonCoverImage(
    slug,
    currentLesson,
    (currentLesson?.order_index || 1) - 1,
    moduleCover
  )

  if (loading || loadingAccess) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-zinc-950 text-white gap-3">
        <Loader2 className="w-8 h-8 animate-spin" style={{ color: "#9ACD32" }} />
        <span>Loading module classroom...</span>
      </div>
    )
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-zinc-950 text-white gap-3">
        <Loader2 className="w-8 h-8 animate-spin" style={{ color: "#9ACD32" }} />
        <span>Redirecting to login...</span>
      </div>
    )
  }

  if (hasAccess === false) {
    return (
      <main className="min-h-screen flex flex-col justify-between" style={{ backgroundColor: "#060010" }}>
        <Navigation />
        <div className="flex-grow flex items-center justify-center py-32 px-6">
          <div className="max-w-md w-full bg-zinc-900/60 border border-zinc-800 p-8 rounded-2xl text-center space-y-6 backdrop-blur-sm">
            <div className="w-16 h-16 bg-red-950/30 text-red-500 rounded-full flex items-center justify-center mx-auto border border-red-900/30">
              <Lock className="w-8 h-8" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-white">Course Locked</h1>
              <p className="text-sm text-zinc-400 mt-2 leading-relaxed">
                Purchase this course or subscribe to unlock module lessons, downloads, and quizzes.
              </p>
            </div>
            <div className="flex flex-col gap-3">
              {course?.course_id && (
                <Link href={`/checkout?courseId=${course.course_id}`}>
                  <Button
                    className="w-full font-bold py-6 rounded-xl"
                    style={{ backgroundColor: "#9ACD32", color: "#000" }}
                  >
                    Unlock Course via KHQR
                  </Button>
                </Link>
              )}
              <Link href="/courses">
                <Button variant="outline" className="w-full border-zinc-800 text-zinc-300 py-6 rounded-xl">
                  Browse Other Courses
                </Button>
              </Link>
            </div>
          </div>
        </div>
        <Footer />
      </main>
    )
  }

  const renderPlayer = () => {
    if (loadingVideo || loadingModules) {
      return (
        <div className="aspect-video w-full bg-black rounded-xl overflow-hidden relative border border-zinc-850 flex flex-col items-center justify-center gap-3">
          <img
            src={getMediaUrl(currentCoverUrl)}
            alt=""
            className="absolute inset-0 w-full h-full object-cover opacity-20"
          />
          <div className="relative z-10 flex flex-col items-center gap-3">
            <Loader2 className="w-8 h-8 animate-spin text-[#9ACD32]" aria-hidden="true" />
            <p className="text-xs text-zinc-300 font-medium drop-shadow">Loading stream...</p>
          </div>
        </div>
      )
    }

    if ((videoError as any)?.code === "COURSE_PREREQUISITE_LOCKED") {
      const prereq = (videoError as any)?.prerequisiteCourse
      return (
        <div className="aspect-video w-full bg-black rounded-xl overflow-hidden relative border border-amber-500/40 flex flex-col items-center justify-center p-6 text-center">
          <div className="relative z-10 max-w-md space-y-4">
            <div className="w-12 h-12 rounded-full bg-amber-500/10 border border-amber-500/30 flex items-center justify-center mx-auto text-amber-400">
              <Lock className="w-6 h-6" aria-hidden="true" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-base font-bold text-white">Prerequisite Course Required</h3>
              <p className="text-xs text-zinc-300 leading-relaxed">
                Complete {prereq?.title || "the prerequisite course"} first to unlock lessons in this course.
              </p>
            </div>
            <Link href={prereq?.slug ? `/courses/${prereq.slug}` : "/dashboard"}>
              <Button
                size="sm"
                className="min-h-[44px] px-5 font-semibold text-xs cursor-pointer"
                style={{ backgroundColor: "#9ACD32", color: "#000" }}
              >
                {prereq?.title ? `Go to ${prereq.title}` : "Back to Dashboard"}
              </Button>
            </Link>
          </div>
        </div>
      )
    }

    if ((videoError as any)?.code === "MODULE_LOCKED") {
      const missing: MissingRequirement[] = Array.isArray((videoError as any)?.missingRequirements)
        ? (videoError as any).missingRequirements
        : []
      const requiredHref = resolveRequiredChapterHref(
        slug,
        missing,
        progression,
        candidateModules,
        "module"
      )
      return (
        <div className="aspect-video w-full bg-black rounded-xl overflow-hidden relative border border-zinc-700 flex flex-col items-center justify-center p-6 text-center">
          <div className="relative z-10 max-w-md space-y-4">
            <div className="w-12 h-12 rounded-full bg-zinc-900 border border-zinc-700 flex items-center justify-center mx-auto text-[#9ACD32]">
              <Lock className="w-6 h-6" aria-hidden="true" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-base font-bold text-white">Chapter Locked</h3>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Finish the previous chapter requirements to unlock this video:
              </p>
            </div>
            {missing.length > 0 && (
              <ul className="text-left text-xs text-zinc-200 bg-zinc-900/70 border border-zinc-800 rounded-xl p-3.5 space-y-1.5">
                {missing.map((req, idx) => (
                  <li key={`${req.type}-${idx}`}>{req.label}</li>
                ))}
              </ul>
            )}
            <Link href={requiredHref}>
              <Button
                size="sm"
                className="min-h-[44px] px-5 font-semibold text-xs cursor-pointer"
                style={{ backgroundColor: "#9ACD32", color: "#000" }}
              >
                Go to Required Chapter
              </Button>
            </Link>
          </div>
        </div>
      )
    }

    if ((videoError as any)?.code === "DEVICE_LIMIT_EXCEEDED") {
      return (
        <div className="aspect-video w-full bg-black rounded-xl overflow-hidden relative border border-amber-500/40 flex flex-col items-center justify-center p-6 text-center">
          <div className="relative z-10 max-w-md space-y-4">
            <div className="w-12 h-12 rounded-full bg-amber-500/10 border border-amber-500/30 flex items-center justify-center mx-auto text-amber-400">
              <ShieldAlert className="w-6 h-6" aria-hidden="true" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">Device Limit Reached</h3>
              <p className="text-xs text-zinc-400 mt-1.5 leading-relaxed">
                You have reached the maximum allowed active devices (2 devices) for this account. Manage active sessions in Account Settings to continue watching.
              </p>
            </div>
            <Link href="/account#devices">
              <button
                type="button"
                className="px-4 py-2 rounded-lg font-semibold text-xs cursor-pointer"
                style={{ backgroundColor: "#9ACD32", color: "#000" }}
              >
                Manage Active Devices
              </button>
            </Link>
          </div>
        </div>
      )
    }

    const streamUrl = activeVideo?.url
    const embedUrl = getEmbedUrl(streamUrl)

    if (embedUrl) {
      return (
        <div className="relative w-full aspect-video bg-black rounded-xl overflow-hidden border border-zinc-800">
          <div className="absolute top-3 right-3 z-20 pointer-events-none select-none text-white/20 text-xs font-mono bg-black/40 px-2.5 py-1 rounded">
            {user?.email || "student"}
          </div>
          <iframe
            src={embedUrl}
            className="w-full h-full border-0"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        </div>
      )
    }

    if (streamUrl) {
      return (
        <SecureVideoPlayer
          videoUrl={streamUrl}
          userEmail={user?.email || "student@archtipsbox.com"}
          userId={user?.id || ""}
          format={activeVideo?.format || "direct"}
          poster={getMediaUrl(currentCoverUrl)}
          onTimeUpdate={handleTimeUpdate}
        />
      )
    }

    return (
      <div className="aspect-video w-full bg-black rounded-xl overflow-hidden relative border border-zinc-850 flex flex-col items-center justify-center p-6 text-center">
        <img
          src={getMediaUrl(currentCoverUrl)}
          alt=""
          className="absolute inset-0 w-full h-full object-cover opacity-25"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black via-black/70 to-transparent" />
        <div className="relative z-10 max-w-md space-y-3">
          <div className="w-12 h-12 rounded-full bg-zinc-900/90 border border-zinc-700 flex items-center justify-center mx-auto text-[#9ACD32]">
            <Play className="w-5 h-5 ml-0.5 fill-current" aria-hidden="true" />
          </div>
          <h3 className="text-base font-bold text-white drop-shadow">
            {currentLesson?.title || "Module Video Player"}
          </h3>
          <p className="text-xs text-zinc-400 leading-relaxed">
            Video stream for this module lesson is being prepared. Follow along using attached resources and exercises below.
          </p>
        </div>
      </div>
    )
  }

  const unlockedModuleInfo = celebration?.unlockedModuleId
    ? progression?.modules.find((m) => m.moduleId === celebration.unlockedModuleId) ?? null
    : null

  const handleQuizPassed = (result: QuizSubmitResult) => {
    setCelebration({
      xpAwarded: result.xpAwarded,
      unlockedModuleId: result.unlockedModuleId,
    })
  }

  return (
    <main className="min-h-screen flex flex-col justify-between" style={{ backgroundColor: "#060010" }}>
      <Navigation />

      <div className="flex-grow w-full mx-auto px-4 sm:px-6 lg:px-10 py-16 md:py-24 max-w-[1700px] relative z-10">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-8 gap-4">
          <div className="flex items-center gap-2 flex-wrap text-xs sm:text-sm">
            <Link
              href={`/courses/${slug}/modules`}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-xl border border-[#9ACD32]/40 bg-[#9ACD32]/10 text-[#9ACD32] hover:bg-[#9ACD32] hover:text-[#0A0E04] text-xs font-bold transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              Learning Path
            </Link>
            <ChevronRight className="w-3.5 h-3.5 text-zinc-600" aria-hidden="true" />
            <Link href={`/courses/${slug}/modules`} className="text-zinc-400 hover:text-white transition-colors">
              {course?.title || "Course"}
            </Link>
            <ChevronRight className="w-3.5 h-3.5 text-zinc-600" aria-hidden="true" />
            <span className="font-semibold text-[#9ACD32]">
              {activeModuleOwner?.module_number || `Module ${String(activeModuleOwner?.order_index || 1).padStart(2, "0")}`}: {activeModuleOwner?.title}
            </span>
          </div>

          {existingCert && (
            <Link href={`/certificates/${existingCert.certificate_id}`} target="_blank">
              <button
                type="button"
                className="bg-[#9ACD32]/10 hover:bg-[#9ACD32]/20 text-[#9ACD32] border border-[#9ACD32]/30 rounded-lg flex items-center gap-1.5 text-xs font-semibold px-3 py-2 cursor-pointer"
              >
                <Award className="w-3.5 h-3.5" aria-hidden="true" />
                View Certificate
              </button>
            </Link>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2 space-y-6">
            <UnlockCelebrationBanner
              visible={Boolean(celebration)}
              xpAwarded={celebration?.xpAwarded ?? 0}
              unlockedModuleTitle={unlockedModuleInfo?.title ?? null}
              onContinueNext={
                celebration?.unlockedModuleId
                  ? () => {
                      const nextId = celebration.unlockedModuleId
                      setCelebration(null)
                      router.push(`/courses/${slug}/modules/${nextId}`)
                    }
                  : undefined
              }
              onDismiss={() => setCelebration(null)}
            />

            {lockedNotice && (
              <div
                role="status"
                className="bg-zinc-900/70 border border-zinc-700 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <p className="text-xs font-bold text-white flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-[#9ACD32]" aria-hidden="true" />
                    {lockedNotice.title} is locked
                  </p>
                  <p className="text-xs text-zinc-300">
                    {lockedNotice.missingRequirements[0]?.label ||
                      "Finish the previous chapter requirements first."}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setLockedNotice(null)}
                  className="text-xs font-semibold text-zinc-300 hover:text-white self-end sm:self-center cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            )}

            {renderPlayer()}

            {activeModuleProgression && (
              <StageQuestBar moduleStatus={activeModuleProgression} />
            )}

            <div className="bg-zinc-900/30 border border-zinc-850 p-6 rounded-2xl space-y-4">
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-xs font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[#9ACD32]/10 text-[#9ACD32] border border-[#9ACD32]/20 font-mono">
                    {activeModuleOwner?.module_number || `Module ${String(activeModuleOwner?.order_index || 1).padStart(2, "0")}`}
                  </span>
                  <span className="text-xs text-zinc-500">&bull;</span>
                  <span className="text-xs text-zinc-400 font-medium">{course?.title}</span>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <h1 className="text-2xl font-bold text-white">
                    {currentLesson?.title || "Module Lesson"}
                  </h1>
                  {currentLesson && canViewLessonBody && (
                    <button
                      type="button"
                      onClick={handleToggleComplete}
                      disabled={isTogglingComplete}
                      className={`inline-flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-xl text-xs font-bold transition-all shrink-0 border cursor-pointer disabled:cursor-not-allowed ${
                        isCurrentLessonCompleted
                          ? "bg-[#9ACD32]/15 text-[#9ACD32] border-[#9ACD32]/40 hover:bg-[#9ACD32]/25"
                          : "bg-zinc-800/90 text-zinc-200 border-zinc-700 hover:bg-[#9ACD32] hover:text-black hover:border-[#9ACD32]"
                      }`}
                    >
                      {isTogglingComplete ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : isCurrentLessonCompleted ? (
                        <CheckCircle className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <Circle className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>{isCurrentLessonCompleted ? "Lesson Completed" : "Mark as Completed"}</span>
                    </button>
                  )}
                </div>
                <p className="text-zinc-400 text-sm mt-2 leading-relaxed">
                  {currentLesson?.description ||
                    activeModuleOwner?.description ||
                    "Welcome to this module lesson. Learn the core visualization concepts, lighting setups, and material techniques."}
                </p>
              </div>

              {!canViewLessonBody ? (
                <div className="border-t border-zinc-850 pt-5">
                  <div className="p-4 rounded-xl bg-zinc-950/70 border border-zinc-800 flex items-start gap-3 text-xs text-zinc-300">
                    <Lock className="w-4 h-4 text-[#9ACD32] shrink-0 mt-0.5" aria-hidden="true" />
                    <p>
                      Downloads, homework submission, and the chapter quiz unlock once you complete the previous chapter requirements.
                    </p>
                  </div>
                </div>
              ) : (
                <>
                  <LessonResourceDrawer
                    resources={lessonResources}
                    fallbackUrl={
                      currentLesson?.downloadable_asset_url ||
                      (activeModuleOwner as any)?.downloadable_asset_url
                    }
                    lessonTitle={currentLesson?.title || activeModuleOwner?.title}
                  />

                  <div id="module-exercise-section" className="scroll-mt-24 border-t border-zinc-850 pt-5 space-y-4">
                    <div className="flex items-center gap-2">
                      <Send className="w-4 h-4 text-[#9ACD32]" aria-hidden="true" />
                      <h3 className="text-sm font-bold uppercase tracking-wider text-zinc-300">
                        Submit Homework Exercise
                      </h3>
                    </div>

                    {submissionStatus === "graded" ? (
                      <div className="p-5 bg-green-950/10 border border-green-900/30 rounded-xl space-y-3">
                        <div className="flex items-center gap-2 text-green-400 font-semibold text-sm">
                          <CheckCircle className="w-5 h-5 text-green-400" aria-hidden="true" />
                          Assignment Reviewed &amp; Graded
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-zinc-950 p-3.5 rounded-lg border border-zinc-850/40 text-center">
                          <div className="col-span-1 border-b sm:border-b-0 sm:border-r border-zinc-850/40 pb-2 sm:pb-0">
                            <p className="text-[10px] text-zinc-500 uppercase font-bold tracking-wider">Score</p>
                            <p className="text-xl font-bold text-[#9ACD32] mt-1">{submissionScore} / 100</p>
                          </div>
                          <div className="col-span-1 sm:col-span-2 text-left sm:pl-3 flex flex-col justify-center">
                            <p className="text-[10px] text-zinc-500 uppercase font-bold tracking-wider">Instructor Feedback</p>
                            <p className="text-xs text-zinc-300 italic mt-1 leading-relaxed">
                              &ldquo;{submissionFeedback || "Great job!"}&rdquo;
                            </p>
                          </div>
                        </div>
                      </div>
                    ) : submissionStatus === "revision_requested" ? (
                      <div className="p-4 bg-orange-950/10 border border-orange-900/30 rounded-xl space-y-2">
                        <div className="flex items-center gap-2 text-orange-400 font-semibold text-sm">
                          <RotateCcw className="w-4 h-4" aria-hidden="true" />
                          Revision Requested
                        </div>
                        {submissionFeedback && (
                          <p className="text-xs text-orange-200 italic">&ldquo;{submissionFeedback}&rdquo;</p>
                        )}
                      </div>
                    ) : submissionStatus === "submitted" || submissionStatus === "in_review" ? (
                      <div className="p-4 bg-[#9ACD32]/10 border border-[#9ACD32]/20 rounded-xl text-center space-y-2">
                        <CheckCircle className="w-7 h-7 text-[#9ACD32] mx-auto" aria-hidden="true" />
                        <p className="text-sm font-semibold text-white">Assignment Submitted</p>
                        <p className="text-xs text-zinc-400">
                          Your work is under review by the instructor.
                        </p>
                      </div>
                    ) : null}

                    {(submissionStatus === null || submissionStatus === "revision_requested") && (
                      <form onSubmit={handleSubmission} className="space-y-3 bg-zinc-950/60 p-4 rounded-xl border border-zinc-850">
                        <div>
                          <label htmlFor="module-submission-url" className="block text-xs font-semibold text-zinc-400 mb-1">
                            Render Image URL / Portfolio Link
                          </label>
                          <input
                            id="module-submission-url"
                            type="url"
                            required
                            value={submissionUrl}
                            onChange={(e) => setSubmissionUrl(e.target.value)}
                            placeholder="https://drive.google.com/... or image link"
                            className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3.5 py-2 text-xs text-white focus:outline-none focus:border-zinc-700"
                          />
                        </div>

                        <div>
                          <label htmlFor="module-submission-notes" className="block text-xs font-semibold text-zinc-400 mb-1">
                            Notes / Software Used (Optional)
                          </label>
                          <input
                            id="module-submission-notes"
                            type="text"
                            value={submissionNotes}
                            onChange={(e) => setSubmissionNotes(e.target.value)}
                            placeholder="e.g. Rendered in D5 2.0 with custom HDRI lighting"
                            className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3.5 py-2 text-xs text-white focus:outline-none focus:border-zinc-700"
                          />
                        </div>

                        <button
                          type="submit"
                          disabled={isSubmittingExercise}
                          className="w-full min-h-[44px] bg-[#9ACD32] text-black font-bold text-xs py-2.5 rounded-lg hover:bg-[#8ab82b] transition-all flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
                        >
                          {isSubmittingExercise ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                              Submitting...
                            </>
                          ) : (
                            "Submit Exercise to Instructor"
                          )}
                        </button>
                      </form>
                    )}
                  </div>

                  <div id="module-quiz-section" className="scroll-mt-24">
                    <ChapterQuizCard
                      key={activeModuleId || "no-module"}
                      userId={user?.id}
                      moduleId={activeModuleId}
                      unlocked={isActiveModuleUnlocked}
                      onQuizPassed={handleQuizPassed}
                    />
                  </div>
                </>
              )}
            </div>

            {activeLessonId && (
              <div className="bg-zinc-900/30 border border-zinc-850 p-6 rounded-2xl">
                <LessonComments lessonId={activeLessonId} />
              </div>
            )}
          </div>

          <div className="lg:col-span-1 space-y-4 sticky top-24">
            <CourseModulesAccordionSidebar
              modules={candidateModules}
              currentLessonId={activeLessonId}
              currentModuleId={moduleId}
              onSelectLesson={(lesson, parentModule) => {
                setLockedNotice(null)
                setSelectedLesson(lesson)
                const targetModId = parentModule.module_id || String(parentModule.order_index)
                if (targetModId) {
                  window.history.replaceState(
                    null,
                    "",
                    `/courses/${slug}/modules/${targetModId}?lesson=${lesson.lesson_id}`
                  )
                }
              }}
              progressList={progressList}
              slug={slug}
              courseTitle={course?.title}
              moduleProgression={progression?.modules}
              onLockedModuleClick={(status) => setLockedNotice(status)}
            />
          </div>
        </div>
      </div>

      <Footer />
    </main>
  )
}
