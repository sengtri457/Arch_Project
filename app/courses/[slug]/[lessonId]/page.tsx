"use client"

import * as React from "react"
import { useState, useEffect, useRef, use } from "react"
import { useAuth } from "@/components/auth-provider"
import { Navigation } from "@/components/navigation"
import { Footer } from "@/components/footer"
import { createClient } from "@/lib/supabase/client"
import { db } from "@/lib/supabase/db"
import { SecureVideoPlayer } from "@/components/secure-video-player"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { motion, useReducedMotion } from "framer-motion"
import { SMOOTH_EASE } from "@/components/reveal"
import { Button } from "@/components/ui/button"
import { 
  CheckCircle, 
  Circle, 
  Play, 
  Download, 
  Loader2, 
  Lock, 
  ArrowLeft, 
  ChevronRight,
  BookOpen,
  Send,
  Award,
  ArrowRight,
  RotateCcw,
  ShieldAlert
} from "lucide-react"

import { useQueryClient } from "@tanstack/react-query"
import { useClassroomCourse, useClassroomLessons, useClassroomModules, useClassroomProgress, useClassroomCertificate, useVideoUrl, useClassroomAccess, useUpdateProgress, useLessonResources } from "@/lib/react-query/hooks/use-classroom"
import { useCourseProgression } from "@/lib/react-query/hooks/use-gamification"
import { LessonComments } from "@/components/lesson-comments"
import { LessonResourceDrawer } from "@/components/lesson-resource-drawer"
import { CourseModulesAccordionSidebar } from "@/components/course-modules-accordion-sidebar"
import { ChapterQuizCard } from "@/components/gamification/ChapterQuizCard"
import { StageQuestBar, resolveRequiredChapterHref } from "@/components/gamification/StageQuestBar"
import { UnlockCelebrationBanner } from "@/components/gamification/UnlockCelebrationBanner"
import type { MissingRequirement, ModuleProgressionStatus, QuizSubmitResult } from "@/lib/gamification/types"
import { d5Modules, getLessonCoverImage, resolveLessonId, resolveCourseUuid } from "@/lib/courses-data"
import { TELEGRAM_URL } from "@/lib/seo"
import { getMediaUrl } from "@/lib/utils"

function getEmbedUrl(rawUrl: string | undefined | null): string | null {
  if (!rawUrl) return null
  const url = rawUrl.trim()
  if (!url) return null

  // Auto-detect LIBRARY_ID/VIDEO_ID or LIBRARY_ID:VIDEO_ID (e.g. "377317/2530823a-af0d-4431-9ca3-0a9156894f76")
  if (/^\d+[\/:][0-9a-f-]{36}$/i.test(url)) {
    const formatted = url.replace(':', '/')
    return `https://iframe.mediadelivery.net/embed/${formatted}?autoplay=1`
  }

  if (url.includes("mediadelivery.net") || url.includes("iframe.mediadelivery.net")) {
    return url.includes("?") ? `${url}&autoplay=1` : `${url}?autoplay=1`
  }

  if (url.includes("youtube.com") || url.includes("youtu.be")) {
    let videoId = ""
    if (url.includes("youtube.com/watch")) {
      const match = url.match(/[?&]v=([^&#]+)/)
      videoId = match ? match[1] : ""
    } else if (url.includes("youtu.be/")) {
      const parts = url.split("youtu.be/")
      const lastPart = parts[parts.length - 1]
      videoId = lastPart.split(/[?#]/)[0]
    } else if (url.includes("youtube.com/embed/")) {
      const parts = url.split("youtube.com/embed/")
      const lastPart = parts[parts.length - 1]
      videoId = lastPart.split(/[?#]/)[0]
    }
    return videoId ? `https://www.youtube.com/embed/${videoId}?autoplay=1` : null
  }
  if (url.includes("vimeo.com")) {
    const match = url.match(/vimeo\.com\/(\d+)/)
    const videoId = match ? match[1] : ""
    return videoId ? `https://player.vimeo.com/video/${videoId}?autoplay=1` : null
  }
  return null
}

interface LessonPageProps {
  params: Promise<{ slug: string; lessonId: string }>
}

export default function CourseLessonClassroom({ params }: LessonPageProps) {
  const { slug, lessonId } = use(params)
  const { user, profile, loading } = useAuth()
  const reduceMotion = useReducedMotion()
  const router = useRouter()
  const queryClient = useQueryClient()

  const { data: course } = useClassroomCourse(slug)
  const courseId = course?.course_id || resolveCourseUuid(slug)
  const courseIdentifier = courseId || slug
  const { data: rawLessons = [], isLoading: loadingLessons } = useClassroomLessons(courseIdentifier)
  const { data: modulesList = [] } = useClassroomModules(courseIdentifier)
  const { data: progressList = [], isLoading: loadingProgress } = useClassroomProgress(user?.id, courseId)
  const { data: hasAccessRaw, isLoading: loadingAccess } = useClassroomAccess(user?.id, courseId)
  const hasAccess = hasAccessRaw ?? null
  const { data: existingCert } = useClassroomCertificate(user?.id, courseId)
  const { data: progression } = useCourseProgression(user?.id, courseId, Boolean(hasAccess))

  // Fallback to modules lessons or rawLessons
  const moduleLessons = (modulesList.length > 0 ? modulesList : d5Modules).flatMap((m: any) => (m.lessons || []).map((l: any) => ({
    lesson_id: l.lesson_id,
    course_id: courseId,
    title: l.title,
    video_url: l.video_url || null,
    duration: (l.duration_minutes || 0) * 60,
    is_preview: l.is_preview,
    order_index: l.order_index,
    downloadable_asset_url: l.downloadable_asset_url || null,
    thumbnail_url: l.thumbnail_url || l.cover_image || m.cover_image || (m as any).cover_image_url || null,
    cover_image: l.cover_image || l.thumbnail_url || m.cover_image || (m as any).cover_image_url || null,
    module_title: m.title,
    module_number: m.module_number || `Module ${String(m.order_index).padStart(2, '0')}`
  })))

  const candidateLessons = rawLessons.length > 0
    ? rawLessons
    : moduleLessons.length > 0
      ? moduleLessons
      : []

  // Deduplicate lessons by order_index and sort ascending
  const lessons = Array.from(
    new Map(candidateLessons.map((l: any) => [l.order_index ?? l.lesson_id, l])).values()
  ).sort((a: any, b: any) => (a.order_index || 0) - (b.order_index || 0))

  const resolvedParamLessonId = resolveLessonId(lessonId)

  const currentLesson = lessons.find((l: any) => 
    l.lesson_id === resolvedParamLessonId || 
    l.lesson_id === lessonId || 
    l.id === resolvedParamLessonId || 
    l.id === lessonId
  ) || lessons[0] || null
  const currentLessonIdx = lessons.findIndex((l: any) => (l.lesson_id || l.id) === (currentLesson?.lesson_id || currentLesson?.id))
  const courseFallbackCover = course?.thumbnail_url || (course as any)?.image || null
  const currentCoverUrl = getLessonCoverImage(course?.slug || course?.title || slug, currentLesson, currentLessonIdx, courseFallbackCover)

  const rawActiveLessonId = currentLesson 
    ? (currentLesson.lesson_id || currentLesson.id) 
    : (resolvedParamLessonId !== "start" ? resolvedParamLessonId : undefined)
  const activeLessonId = rawActiveLessonId && /^[0-9a-f-]{36}$/i.test(rawActiveLessonId) ? rawActiveLessonId : undefined

  const effectiveModulesList = modulesList.length > 0 ? modulesList : d5Modules
  const activeSidebarModule = effectiveModulesList.find((m: any) =>
    (m.lessons || []).some(
      (l: any) => l.lesson_id === activeLessonId || l.id === activeLessonId
    )
  ) || effectiveModulesList[0] || null
  const activeModuleId =
    activeSidebarModule?.module_id && /^[0-9a-f-]{36}$/i.test(activeSidebarModule.module_id)
      ? activeSidebarModule.module_id
      : undefined
  const activeModuleProgression = activeModuleId
    ? progression?.modules.find((m) => m.moduleId === activeModuleId) ?? null
    : null
  const isActiveModuleUnlocked = activeModuleProgression ? activeModuleProgression.unlocked : true
  const canViewLessonBody = isActiveModuleUnlocked || Boolean(currentLesson?.is_preview)
  const [isTogglingComplete, setIsTogglingComplete] = useState(false)

  const [celebration, setCelebration] = useState<{
    xpAwarded: number
    unlockedModuleId: string | null
  } | null>(null)
  const [lockedNotice, setLockedNotice] = useState<ModuleProgressionStatus | null>(null)

  // Secure video delivery state
  const canAccessVideo = Boolean(currentLesson?.is_preview || profile?.role === 'admin' || profile?.role === 'instructor' || hasAccess)
  const { data: videoData, isLoading: loadingVideo, error: videoError } = useVideoUrl(activeLessonId, canAccessVideo)
  const activeVideo = videoData ? { source: videoData.source as string, format: videoData.format as 'hls' | 'direct', url: videoData.url } : null

  // Lesson Multi-Resource attachments state
  const { data: dbResources = [] } = useLessonResources(activeLessonId)
  const lessonResources = (dbResources && dbResources.length > 0)
    ? dbResources
    : (currentLesson?.downloadable_asset_url ? null : (currentLesson?.resources || null))

  // Certificate modal state
  const [showCertModal, setShowCertModal] = useState(false)
  const [generatedCertId, setGeneratedCertId] = useState<string | null>(null)
  const [generatingCert, setGeneratingCert] = useState(false)
  const [certBlock, setCertBlock] = useState<{ labsGraded: number; labsRequired: number } | null>(null)

  // Heartbeat progress locks
  const lastLoggedTime = useRef<number>(0)
  const isUpdatingProgress = useRef<boolean>(false)
  const autoCertAttempted = useRef<boolean>(false)

  // Exercise States
  const supabase = createClient()
  const [exercise, setExercise] = useState<any | null>(null)
  const [submissionUrl, setSubmissionUrl] = useState("")
  const [submissionNotes, setSubmissionNotes] = useState("")
  const [isSubmittingExercise, setIsSubmittingExercise] = useState(false)
  const [submissionStatus, setSubmissionStatus] = useState<string | null>(null)
  const [submissionScore, setSubmissionScore] = useState<number | null>(null)
  const [submissionFeedback, setSubmissionFeedback] = useState<string | null>(null)

  const updateProgress = useUpdateProgress()

  // Redirect guests to login
  useEffect(() => {
    if (!loading && !user) {
      router.push(`/login?next=/courses/${slug}/${lessonId}`)
    }
  }, [user, loading, router, slug, lessonId])

  // Auto-redirect /courses/[slug]/start to first lesson UUID once lessons load
  useEffect(() => {
    if (lessonId === "start" && lessons.length > 0) {
      const firstLesson = lessons[0]
      const targetId = firstLesson?.lesson_id || firstLesson?.id
      if (targetId && targetId !== "start") {
        router.replace(`/courses/${slug}/${targetId}`)
      }
    }
  }, [lessonId, lessons, slug, router])

  // Auto-certificate check when all videos watched
  useEffect(() => {
    if (existingCert) {
      setGeneratedCertId(existingCert.certificate_id)
      return
    }
    if (!course || !courseId || lessons.length === 0 || progressList.length === 0 || autoCertAttempted.current) return
    const allWatched =
      lessons.length > 0 &&
      lessons.every(
        (lesson: any) => progressList.some((p: any) => p.lesson_id === lesson.lesson_id && p.is_completed)
      )
    if (allWatched) {
      autoCertAttempted.current = true
      setTimeout(() => triggerCertGeneration(courseId), 600)
    }
  }, [course, courseId, lessons, progressList, existingCert])

  // Load Exercise & Submissions Details on Lesson Change
  useEffect(() => {
    if (!user || !currentLesson) return
    const userId = user.id

    async function loadExerciseAndSubmission() {
      try {
        const activeLessonId = currentLesson.lesson_id || currentLesson.id
        const activeExercise = await db.getLessonExercise(supabase, activeLessonId)
        setExercise(activeExercise)

        if (activeExercise) {
          const { data: existingSub, error: subError } = await supabase
            .from("exercise_submissions")
            .select("status, score, instructor_feedback")
            .eq("exercise_id", activeExercise.exercise_id)
            .eq("student_id", userId)
            .order("submitted_at", { ascending: false })
            .limit(1)
            .maybeSingle()

          if (!subError && existingSub) {
            setSubmissionStatus(existingSub.status)
            setSubmissionScore(existingSub.score)
            setSubmissionFeedback(existingSub.instructor_feedback)
          } else {
            setSubmissionStatus(null)
            setSubmissionScore(null)
            setSubmissionFeedback(null)
          }
        } else {
          setSubmissionStatus(null)
          setSubmissionScore(null)
          setSubmissionFeedback(null)
        }
      } catch (err) {
        console.error("Error loading lesson exercise:", err)
      }
    }

    loadExerciseAndSubmission()
    setSubmissionUrl("")
    setSubmissionNotes("")
  }, [user, currentLesson])

  // Handle lesson navigation in sidebar
  const handleSelectLesson = (targetLesson: any) => {
    router.push(`/courses/${slug}/${targetLesson.lesson_id || targetLesson.id}`)
  }

  // Handle watch time updates & periodic heartbeats (every 10 seconds)
  const handleTimeUpdate = async (currentTime: number, duration: number) => {
    if (!user || !course || !currentLesson || isUpdatingProgress.current) return

    const activeCourseId = course.course_id || course.id
    const timeDiff = currentTime - lastLoggedTime.current
    const isFinished = duration > 0 && currentTime >= duration * 0.90

    if (lastLoggedTime.current === 0 || timeDiff >= 10 || isFinished) {
      isUpdatingProgress.current = true
      lastLoggedTime.current = currentTime

      const isLessonCompleted = isFinished || progressList.some((p: any) => p.lesson_id === currentLesson.lesson_id && p.is_completed)

      try {
        const result = await updateProgress.mutateAsync({
          userId: user.id,
          courseId: activeCourseId,
          lessonId: currentLesson.lesson_id || currentLesson.id,
          watchedSeconds: currentTime,
          isCompleted: isLessonCompleted
        })

        if ((result.xpAwarded && result.xpAwarded > 0) || result.unlockedNextModuleId) {
          setCelebration({
            xpAwarded: result.xpAwarded || 0,
            unlockedModuleId: result.unlockedNextModuleId ?? null,
          })
          queryClient.invalidateQueries({ queryKey: ["gamification"] })
        }

        if (isLessonCompleted && lessons.length > 0) {
          const allCompleted = lessons.every((l: any) => 
            l.lesson_id === currentLesson.lesson_id || 
            progressList.some((p: any) => p.lesson_id === l.lesson_id && p.is_completed)
          )
          if (allCompleted) {
            triggerCertGeneration(activeCourseId)
          }
        }
      } catch (err) {
        console.error("Error updating progress heartbeat:", err)
      } finally {
        isUpdatingProgress.current = false
      }
    }
  }

  const triggerCertGeneration = async (cId: string) => {
    if (generatingCert || generatedCertId) return
    try {
      setGeneratingCert(true)
      setCertBlock(null)

      const res = await fetch("/api/certificates/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ courseId: cId })
      })

      if (res.ok) {
        const data = await res.json()
        if (data.success && data.certificateId) {
          setGeneratedCertId(data.certificateId)
          setCertBlock(null)
          if (data.isNew) {
            setShowCertModal(true)
          }
        }
      } else {
        const errData = await res.json().catch(() => null)
        if (errData && typeof errData.labsGraded === "number" && typeof errData.labsRequired === "number") {
          setCertBlock({ labsGraded: errData.labsGraded, labsRequired: errData.labsRequired })
        }
      }
    } catch (err) {
      console.error("Failed to generate certificate:", err)
    } finally {
      setGeneratingCert(false)
    }
  }

  const isCurrentLessonCompleted = Boolean(
    activeLessonId &&
      progressList.some((p: any) => p.lesson_id === activeLessonId && p.is_completed)
  )

  const handleToggleComplete = async () => {
    if (!user || !course || !currentLesson || isTogglingComplete || !canViewLessonBody) return
    const targetLessonId = currentLesson.lesson_id || currentLesson.id
    const activeCourseId = course.course_id || course.id
    const newCompleted = !isCurrentLessonCompleted
    const currentRecord = progressList.find((p: any) => p.lesson_id === targetLessonId)
    const watched = newCompleted
      ? (currentLesson.duration || (currentLesson.duration_minutes ? currentLesson.duration_minutes * 60 : 120))
      : (currentRecord?.watched_seconds || 0)

    setIsTogglingComplete(true)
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

  const handleVideoEnded = () => {
    if (currentLesson?.duration) {
      handleTimeUpdate(currentLesson.duration, currentLesson.duration)
    }
  }

  const handleSubmission = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user || !currentLesson || !submissionUrl) return

    setIsSubmittingExercise(true)
    const activeLessonId = currentLesson.lesson_id || currentLesson.id

    try {
      let activeExerciseId = exercise?.exercise_id
      if (!activeExerciseId) {
        const { data: ensuredExercise, error: exerciseError } = await supabase.rpc("ensure_lesson_exercise", {
          p_lesson_id: activeLessonId,
          p_title: `Practice Task for ${currentLesson.title}`
        })
        if (exerciseError) throw new Error(exerciseError.message)
        activeExerciseId = (ensuredExercise as any).exercise_id
        setExercise(ensuredExercise as any)
      }

      const payloadFiles = [{ url: submissionUrl, notes: submissionNotes }]
      const result = await db.submitExercise(supabase, {
        exerciseId: activeExerciseId,
        studentId: user.id,
        files: payloadFiles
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

  const handleTelegramSubmit = async () => {
    if (!user || !currentLesson) return

    const telegramChatUrl = TELEGRAM_URL
    const newWindow = window.open("", "_blank")
    if (newWindow) {
      newWindow.document.write(`
        <html>
          <head>
            <title>Redirecting to Telegram...</title>
            <style>
              body {
                background-color: #09090b;
                color: #ffffff;
                font-family: sans-serif;
                display: flex;
                flex-direction: column;
                align-items: center;
                justify-content: center;
                height: 100vh;
                margin: 0;
              }
              .spinner {
                border: 4px solid rgba(255, 255, 255, 0.1);
                width: 36px;
                height: 36px;
                border-radius: 50%;
                border-left-color: #0088cc;
                animation: spin 1s linear infinite;
                margin-bottom: 16px;
              }
              @keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }
            </style>
          </head>
          <body>
            <div class="spinner"></div>
            <p>Recording your submission and opening Telegram...</p>
          </body>
        </html>
      `)
    }

    setIsSubmittingExercise(true)
    const activeLessonId = currentLesson.lesson_id || currentLesson.id

    try {
      let activeExerciseId = exercise?.exercise_id
      if (!activeExerciseId) {
        const { data: ensuredExercise, error: exerciseError } = await supabase.rpc("ensure_lesson_exercise", {
          p_lesson_id: activeLessonId,
          p_title: `Practice Task for ${currentLesson.title}`
        })
        if (exerciseError) throw new Error(exerciseError.message)
        activeExerciseId = (ensuredExercise as any).exercise_id
        setExercise(ensuredExercise as any)
      }

      const payloadFiles = [{ url: telegramChatUrl, notes: "Large files submitted directly via Telegram message." }]
      const result = await db.submitExercise(supabase, {
        exerciseId: activeExerciseId,
        studentId: user.id,
        files: payloadFiles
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
        const studentName = profile?.full_name || user.email || 'Student'
        const courseTitle = course?.title || 'ArchViz Course'
        const lessonTitle = currentLesson?.title || 'Visualization Lesson'
        const messageText = `Student Name: ${studentName}\n` +
          `Student Email: ${user.email || ''}\n` +
          `Project/Course: ${courseTitle}\n` +
          `Lesson Module: ${lessonTitle}\n\n` +
          `Hi Instructor! Here are my render files and source documents for review:`
        try { await navigator.clipboard.writeText(messageText) } catch {}
        const telegramLink = `${telegramChatUrl}?text=${encodeURIComponent(messageText)}`
        if (newWindow) { newWindow.location.href = telegramLink }
        else { window.open(telegramLink, "_blank") }
      } else {
        if (newWindow) newWindow.close()
        alert(`Failed to submit: ${result.error}`)
      }
    } catch (err: any) {
      if (newWindow) newWindow.close()
      alert(`Error: ${err.message || err}`)
    } finally {
      setIsSubmittingExercise(false)
    }
  }

  const loadingCatalog = loading || loadingAccess || loadingProgress
  if (loadingCatalog || hasAccess === null) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-zinc-950 text-white gap-3">
        <Loader2 className="w-8 h-8 animate-spin" style={{ color: '#9ACD32' }} />
        <span>Entering video classroom...</span>
      </div>
    )
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-zinc-950 text-white gap-3">
        <Loader2 className="w-8 h-8 animate-spin" style={{ color: '#9ACD32' }} />
        <span>Redirecting to login...</span>
      </div>
    )
  }

  if (hasAccess === false) {
    return (
      <main className="min-h-screen flex flex-col justify-between" style={{ backgroundColor: '#060010' }}>
        <Navigation />
        <div className="flex-grow flex items-center justify-center py-32 px-6">
          <div className="max-w-md w-full bg-zinc-900/60 border border-zinc-800 p-8 rounded-2xl text-center space-y-6 backdrop-blur-sm">
            <div className="w-16 h-16 bg-red-950/30 text-red-500 rounded-full flex items-center justify-center mx-auto border border-red-900/30">
              <Lock className="w-8 h-8" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">Course Locked</h1>
              <p className="text-sm text-zinc-400 mt-2 leading-relaxed">
                You are not enrolled in this course yet. Please subscribe or buy this course to unlock access to the rendering guides and downloads.
              </p>
            </div>
            <div className="flex flex-col gap-3">
              {course?.course_id && (
                <Link href={`/checkout?courseId=${course.course_id}`}>
                  <Button className="w-full bg-primary text-black hover:bg-primary/90 font-bold py-6 rounded-xl flex items-center justify-center gap-2" style={{ backgroundColor: '#9ACD32', color: '#000' }}>
                    <Lock className="w-4 h-4" />
                    Unlock Course via KHQR ({course?.price ? `$${parseFloat(course.price.toString()).toFixed(2)}` : '$49.99'})
                  </Button>
                </Link>
              )}
              <Link href="/courses">
                <Button variant="outline" className="w-full border-zinc-800 text-zinc-300 hover:bg-zinc-900/50 py-6 rounded-xl">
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

  const formatSidebarDuration = (seconds: number) => {
    if (!seconds) return "0m"
    const mins = Math.floor(seconds / 60)
    return `${mins}m`
  }

  const renderPlayer = () => {
    if (!loadingLessons && lessons.length === 0) {
      return (
        <div className="aspect-video w-full bg-black rounded-xl overflow-hidden relative border border-white/10 flex flex-col items-center justify-center p-6 text-center">
          <div className="relative z-10 max-w-md space-y-3">
            <div className="w-12 h-12 rounded-full bg-zinc-900/90 border border-zinc-700 flex items-center justify-center mx-auto text-zinc-500">
              <BookOpen className="w-5 h-5" />
            </div>
            <h3 className="text-base font-bold text-white drop-shadow">No Lessons Available Yet</h3>
            <p className="text-xs text-zinc-400 leading-relaxed">
              The instructor is currently preparing curriculum modules for this course. Please check back soon.
            </p>
          </div>
        </div>
      )
    }

    if (loadingVideo || loadingLessons) {
      return (
        <div className="aspect-video w-full bg-black rounded-xl overflow-hidden relative border border-white/10 flex flex-col items-center justify-center gap-3">
          <img src={getMediaUrl(currentCoverUrl)} alt="" className="absolute inset-0 w-full h-full object-cover opacity-20" />
          <div className="relative z-10 flex flex-col items-center gap-3">
            <Loader2 className="w-8 h-8 animate-spin" style={{ color: '#9ACD32' }} />
            <p className="text-xs text-zinc-300 font-medium drop-shadow">Preparing stream...</p>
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
            {prereq?.slug ? (
              <Link href={`/courses/${prereq.slug}`}>
                <Button size="sm" className="min-h-[44px] px-5 font-semibold text-xs cursor-pointer" style={{ backgroundColor: "#9ACD32", color: "#000" }}>
                  Go to {prereq.title}
                </Button>
              </Link>
            ) : (
              <Link href="/dashboard">
                <Button size="sm" className="min-h-[44px] px-5 font-semibold text-xs cursor-pointer" style={{ backgroundColor: "#9ACD32", color: "#000" }}>
                  Back to Dashboard
                </Button>
              </Link>
            )}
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
        effectiveModulesList,
        "lesson"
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
              <Button size="sm" className="min-h-[44px] px-5 font-semibold text-xs cursor-pointer" style={{ backgroundColor: "#9ACD32", color: "#000" }}>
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
              <ShieldAlert className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">Device Limit Reached</h3>
              <p className="text-xs text-zinc-400 mt-1.5 leading-relaxed">
                You have reached the maximum allowed active devices (2 devices) for this account. Please manage your active sessions in Account Settings to continue watching.
              </p>
            </div>
            <Link href="/account#devices">
              <Button size="sm" className="font-semibold text-xs" style={{ backgroundColor: "#9ACD32", color: "#000" }}>
                Manage Active Devices
              </Button>
            </Link>
          </div>
        </div>
      )
    }
    if (!activeVideo) {
      return (
        <div className="aspect-video w-full bg-black rounded-xl overflow-hidden relative border border-white/10 flex flex-col items-center justify-center p-6 text-center">
          <img src={getMediaUrl(currentCoverUrl)} alt="" className="absolute inset-0 w-full h-full object-cover opacity-25" />
          <div className="absolute inset-0 bg-gradient-to-t from-black via-black/70 to-transparent" />
          <div className="relative z-10 max-w-md space-y-3">
            <div className="w-12 h-12 rounded-full bg-zinc-900/90 border border-zinc-700 flex items-center justify-center mx-auto" style={{ color: '#9ACD32' }}>
              <Play className="w-5 h-5 ml-0.5 fill-current" />
            </div>
            <h3 className="text-base font-bold text-white drop-shadow">{currentLesson?.title || "Lesson Module"}</h3>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Video stream for this module is being processed. You can review the attached exercise and module resources below.
            </p>
          </div>
        </div>
      )
    }

    const embedUrl = getEmbedUrl(activeVideo.url)
    if (embedUrl) {
      return (
        <div className="relative w-full aspect-video bg-black rounded-xl overflow-hidden border border-zinc-800">
          <div className="absolute top-3 right-3 z-20 pointer-events-none select-none text-white/20 text-xs bg-black/40 px-2.5 py-1 rounded">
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

    return (
      <SecureVideoPlayer
        videoUrl={activeVideo.url}
        userEmail={user?.email || "student@archtipsbox.com"}
        userId={user?.id || ""}
        format={activeVideo.format}
        poster={getMediaUrl(currentCoverUrl)}
        onTimeUpdate={handleTimeUpdate}
        onEnded={handleVideoEnded}
      />
    )
  }

  const unlockedModuleInfo = celebration?.unlockedModuleId
    ? progression?.modules.find((m) => m.moduleId === celebration.unlockedModuleId) ?? null
    : null
  const unlockedSidebarModule = celebration?.unlockedModuleId
    ? effectiveModulesList.find((m: any) => m.module_id === celebration.unlockedModuleId) ?? null
    : null
  const nextChapterFirstLessonId = unlockedSidebarModule?.lessons?.[0]?.lesson_id || null

  const handleQuizPassed = (result: QuizSubmitResult) => {
    setCelebration({
      xpAwarded: result.xpAwarded,
      unlockedModuleId: result.unlockedModuleId,
    })
  }

  return (
    <main className="min-h-screen flex flex-col justify-between" style={{ backgroundColor: '#060010' }}>
      <Navigation />

      <div className="flex-grow w-full mx-auto px-4 sm:px-6 lg:px-10 py-16 md:py-24 max-w-[1700px] relative z-10">
        
        {/* Course Directory Breadcrumb */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-8 gap-4">
          <div className="flex items-center gap-2 flex-wrap">
            <Link href="/dashboard" className="text-zinc-400 hover:text-white text-sm flex items-center gap-1.5 transition-colors">
              <ArrowLeft className="w-4 h-4" />
              Dashboard
            </Link>
            <ChevronRight className="w-3.5 h-3.5 text-zinc-600" />
            <Link href={`/courses/${slug}/modules`} className="text-zinc-400 hover:text-white text-sm transition-colors">
              Learning Path
            </Link>
            <ChevronRight className="w-3.5 h-3.5 text-zinc-600" />
            <span className="text-sm font-semibold text-primary" style={{ color: '#9ACD32' }}>{course?.title}</span>
          </div>
          
          {generatedCertId ? (
            <Link href={`/certificates/${generatedCertId}`} target="_blank">
              <Button size="sm" className="bg-[#9ACD32]/10 hover:bg-[#9ACD32]/20 text-[#9ACD32] border border-[#9ACD32]/30 rounded-lg flex items-center gap-1.5 text-xs font-semibold py-4">
                <Award className="w-3.5 h-3.5" />
                View Certificate
              </Button>
            </Link>
          ) : certBlock ? (
            <Button
              size="sm"
              onClick={() => setShowCertModal(true)}
              className="bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 border border-amber-500/30 rounded-lg flex items-center gap-1.5 text-xs font-semibold py-4"
            >
              <Award className="w-3.5 h-3.5" />
              Certificate Progress
            </Button>
          ) : null}
        </div>

        {/* Dynamic Split Screen Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          
          {/* Main Classroom Panel (Left) */}
          <div className="lg:col-span-2 space-y-6">
            <UnlockCelebrationBanner
              visible={Boolean(celebration)}
              xpAwarded={celebration?.xpAwarded ?? 0}
              unlockedModuleTitle={unlockedModuleInfo?.title ?? null}
              onContinueNext={
                nextChapterFirstLessonId
                  ? () => {
                      setCelebration(null)
                      router.push(`/courses/${slug}/${nextChapterFirstLessonId}`)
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

            {/* Lesson Title and Descriptions */}
            <div className="bg-zinc-950/70 border border-white/10 p-5 sm:p-7 rounded-2xl space-y-6">
              <motion.div
                key={currentLesson?.lesson_id || currentLesson?.id || "lesson"}
                initial={{ opacity: 0, y: reduceMotion ? 0 : 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, ease: SMOOTH_EASE }}
              >
                <p className="mb-2 text-sm text-zinc-400">
                  <span className="font-semibold text-primary">Module {String(currentLesson?.order_index || currentLessonIdx + 1).padStart(2, '0')}</span>
                  {course?.title ? ` in ${course.title}` : ""}
                </p>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">{currentLesson?.title || "Loading Lesson..."}</h1>
                  {currentLesson && canViewLessonBody && (
                    <button
                      type="button"
                      onClick={handleToggleComplete}
                      disabled={isTogglingComplete}
                      className={`inline-flex items-center justify-center gap-2 min-h-11 px-5 py-2 rounded-xl text-sm font-semibold transition duration-200 active:scale-[0.97] shrink-0 border cursor-pointer disabled:cursor-not-allowed ${
                        isCurrentLessonCompleted
                          ? "bg-[#9ACD32]/15 text-[#9ACD32] border-[#9ACD32]/40 hover:bg-[#9ACD32]/25"
                          : "bg-zinc-900 text-zinc-200 border-zinc-700 hover:bg-[#9ACD32] hover:text-black hover:border-[#9ACD32]"
                      }`}
                    >
                      {isTogglingComplete ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : isCurrentLessonCompleted ? (
                        <CheckCircle className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <Circle className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>{isCurrentLessonCompleted ? "Completed" : "Mark as complete"}</span>
                    </button>
                  )}
                </div>
                <p className="mt-3 max-w-[70ch] text-base leading-relaxed text-zinc-300">
                  Welcome to this lesson module. In this visualization tutorial, we cover the lighting configurations, material setups, and composition techniques required to produce high-end architectural renders. Follow along using the assets attached.
                </p>
              </motion.div>

              {!canViewLessonBody ? (
                <div className="border-t border-white/10 pt-5">
                  <div className="p-4 rounded-xl bg-zinc-950/70 border border-zinc-800 flex items-start gap-3 text-xs text-zinc-300">
                    <Lock className="w-4 h-4 text-[#9ACD32] shrink-0 mt-0.5" aria-hidden="true" />
                    <p>
                      Downloads, homework submission, and the chapter quiz unlock once you complete the previous chapter requirements.
                    </p>
                  </div>
                </div>
              ) : (
              <>
              {/* Multi-Resource Downloads Drawer */}
              <LessonResourceDrawer 
                resources={lessonResources}
                fallbackUrl={currentLesson?.downloadable_asset_url}
                lessonTitle={currentLesson?.title}
              />

              {/* Homework / Exercise Submission Box */}
              <div className="border-t border-white/10 pt-5 space-y-4">
                <div className="flex items-center gap-2">
                  <Send className="w-4 h-4 text-primary" style={{ color: '#9ACD32' }} />
                  <h3 className="text-base font-semibold text-white">
                    Submit your exercise
                  </h3>
                </div>

                {submissionStatus === "graded" ? (
                  <div className="p-5 bg-green-950/10 border border-green-900/30 rounded-xl space-y-3">
                    <div className="flex items-center gap-2 text-green-400 font-semibold text-sm">
                      <CheckCircle className="w-5 h-5 text-green-400" />
                      Assignment Reviewed & Graded
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-zinc-950 p-3.5 rounded-lg border border-white/10 text-center">
                      <div className="col-span-1 border-b sm:border-b-0 sm:border-r border-white/10 pb-2 sm:pb-0">
                        <p className="text-xs text-zinc-500 font-bold">Score</p>
                        <p className="text-xl font-bold text-primary mt-1" style={{ color: '#9ACD32' }}>{submissionScore} / 100</p>
                      </div>
                      <div className="col-span-1 sm:col-span-2 text-left sm:pl-3 flex flex-col justify-center">
                        <p className="text-xs text-zinc-500 font-bold">Instructor Feedback</p>
                        <p className="text-xs text-zinc-300 italic mt-1 leading-relaxed">"{submissionFeedback || "Excellent work!"}"</p>
                      </div>
                    </div>
                  </div>
                ) : submissionStatus === "revision_requested" ? (
                  <div className="p-4 bg-orange-950/10 border border-orange-900/30 rounded-xl space-y-2.5">
                    <div className="flex items-center gap-2 text-orange-400 font-semibold text-sm">
                      <RotateCcw className="w-5 h-5" />
                      Revision Requested
                    </div>
                    <p className="text-xs text-zinc-300 leading-relaxed">
                      The instructor reviewed your submission and asked for changes before it can be graded.
                    </p>
                    {submissionFeedback && (
                      <p className="text-xs text-orange-300/90 italic bg-zinc-950/40 border border-orange-900/20 rounded-lg p-3">
                        "{submissionFeedback}"
                      </p>
                    )}
                    <p className="text-xs text-zinc-500">Update your work and resubmit below.</p>
                  </div>
                ) : submissionStatus === "submitted" || submissionStatus === "in_review" ? (
                  <div className="p-4 bg-primary/10 border border-primary/20 rounded-xl text-center space-y-2">
                    <CheckCircle className="w-8 h-8 text-primary mx-auto" style={{ color: '#9ACD32' }} />
                    <h4 className="text-sm font-semibold text-white">Assignment Submitted!</h4>
                    <p className="text-xs text-zinc-400">
                      Your work has been submitted successfully and is currently under review by the instructor.
                    </p>
                  </div>
                ) : null}

                {(submissionStatus === null || submissionStatus === "revision_requested") && (
                  <>
                    <form onSubmit={handleSubmission} className="space-y-3.5">
                      {submissionStatus === "revision_requested" && (
                        <p className="text-xs text-orange-400 font-semibold">
                          Resubmit your updated work below:
                        </p>
                      )}
                      <p className="text-xs text-zinc-400 leading-relaxed">
                        Recreate the lighting and material setups from this lesson. Upload your render outputs to Google Drive, Dropbox, or OneDrive, and paste the public link below for review:
                      </p>
                      <div className="space-y-2">
                        <input
                          type="url"
                          required
                          placeholder="Paste your submission link here (e.g. https://drive.google.com/...)"
                          value={submissionUrl}
                          onChange={(e) => setSubmissionUrl(e.target.value)}
                          className="w-full bg-zinc-900/50 border border-zinc-800 rounded-xl px-4 py-3 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-primary/80 transition-colors"
                        />
                        <textarea
                          placeholder="Add optional notes or questions for the instructor..."
                          value={submissionNotes}
                          onChange={(e) => setSubmissionNotes(e.target.value)}
                          rows={2}
                          className="w-full bg-zinc-900/50 border border-white/10 rounded-xl px-4 py-3 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-primary/80 transition-colors resize-none"
                        />
                      </div>
                      <Button 
                        type="submit" 
                        disabled={isSubmittingExercise}
                        className="w-full bg-primary text-black hover:bg-primary/90 text-xs font-semibold py-5 rounded-xl transition-all"
                        style={{ backgroundColor: '#9ACD32', color: '#000' }}
                      >
                        {isSubmittingExercise ? (
                          <>
                            <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                            Submitting Assignment...
                          </>
                        ) : (
                          "Submit Assignment"
                        )}
                      </Button>
                    </form>
                    
                    <div className="space-y-3.5 mt-4">
                      <div className="relative flex py-2 items-center">
                        <div className="flex-grow border-t border-white/10"></div>
                        <span className="flex-shrink mx-4 text-xs text-zinc-500 font-semibold">Or</span>
                        <div className="flex-grow border-t border-white/10"></div>
                      </div>

                      <p className="text-xs text-zinc-400 leading-relaxed text-center">
                        Have large renders, workspace files, or video screencasts? Submit them directly to the instructor via Telegram:
                      </p>

                      <Button 
                        type="button" 
                        onClick={handleTelegramSubmit}
                        disabled={isSubmittingExercise}
                        className="w-full bg-[#0088cc] hover:bg-[#0088cc]/95 text-white text-xs font-semibold py-5 rounded-xl transition-all flex items-center justify-center gap-2"
                        style={{ backgroundColor: '#0088cc', color: '#fff' }}
                      >
                        <Send className="w-4 h-4 fill-current text-white" />
                        Submit Homework via Telegram
                      </Button>
                    </div>
                  </>
                )}
              </div>

              <ChapterQuizCard
                key={activeModuleId || "no-module"}
                userId={user?.id}
                moduleId={activeModuleId}
                unlocked={isActiveModuleUnlocked}
                onQuizPassed={handleQuizPassed}
              />
              </>
              )}

            </div>

            {/* Q&A & Discussion Section */}
            {currentLesson && (
              <LessonComments lessonId={currentLesson.lesson_id || currentLesson.id} />
            )}
          </div>

          {/* Dynamic Sidebar Curriculum (Right) */}
          <div className="lg:col-span-1">
            <CourseModulesAccordionSidebar
              modules={effectiveModulesList}
              currentLessonId={activeLessonId}
              onSelectLesson={(targetLesson) => {
                setLockedNotice(null)
                const targetLessonId = targetLesson.lesson_id || (targetLesson as any).id
                handleSelectLesson({ ...targetLesson, lesson_id: targetLessonId })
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

      {showCertModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-md flex items-center justify-center z-50 p-4">
          <div className="bg-zinc-900 border border-zinc-800 p-8 rounded-3xl max-w-md w-full text-center space-y-6 animate-in fade-in zoom-in-95 duration-200">
            <div className="w-20 h-20 bg-primary/10 text-primary rounded-full flex items-center justify-center mx-auto border border-primary/20" style={{ color: '#9ACD32', borderColor: 'rgba(154, 205, 50, 0.2)' }}>
              <Award className="w-10 h-10 animate-bounce" />
            </div>
            <div className="space-y-2">
              <h2 className="text-3xl font-extrabold text-white">
                {certBlock ? "Almost There!" : "Course Completed!"}
              </h2>
              {certBlock ? (
                <div className="text-zinc-400 text-sm leading-relaxed space-y-3">
                  <p>All videos in **{course?.title || "this course"}** are watched. Your certificate unlocks once the instructor verifies your labs:</p>
                  {certBlock.labsRequired === 0 ? (
                    <div className="p-4 rounded-xl bg-zinc-950/60 border border-zinc-800 text-left text-xs text-amber-400">
                      This course has no labs attached yet. Please contact your instructor - certificates require at least one graded lab.
                    </div>
                  ) : (
                    <div className="p-4 rounded-xl bg-zinc-950/60 border border-zinc-800 text-left">
                      <div className="flex items-center justify-between text-xs font-semibold mb-2">
                        <span className="text-zinc-300">Labs verified by instructor</span>
                        <span style={{ color: '#9ACD32' }}>{certBlock.labsGraded} / {certBlock.labsRequired}</span>
                      </div>
                      <div className="h-2 rounded-full bg-zinc-800 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{ width: `${Math.min(100, Math.round((certBlock.labsGraded / certBlock.labsRequired) * 100))}%`, backgroundColor: '#9ACD32' }}
                        />
                      </div>
                      <p className="mt-3 text-xs text-zinc-500 leading-relaxed">
                        Submit every lab below its lesson, then wait for instructor grading. Reopen this course after grading to claim your certificate automatically.
                      </p>
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-zinc-400 text-sm leading-relaxed">
                  Congratulations! You have completed all lesson modules and verified labs in **{course?.title || "this course"}**. Your certification has been successfully generated.
                </p>
              )}
            </div>
            
            <div className="space-y-3 pt-2">
              {generatingCert ? (
                <Button disabled className="w-full bg-zinc-850 text-zinc-500 py-6 rounded-xl font-bold flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Generating Certificate...
                </Button>
              ) : generatedCertId ? (
                <Link href={`/certificates/${generatedCertId}`} target="_blank">
                  <Button className="w-full bg-primary text-black hover:bg-primary/90 py-6 rounded-xl font-bold flex items-center justify-center gap-2" style={{ backgroundColor: '#9ACD32', color: '#000' }}>
                    Claim Certificate
                    <ArrowRight className="w-4 h-4" />
                  </Button>
                </Link>
              ) : (
                <Button onClick={() => course && triggerCertGeneration(course.course_id || course.id)} className="w-full bg-zinc-800 text-zinc-300 py-6 rounded-xl font-bold">
                  Retry Generation
                </Button>
              )}
              
              <Button 
                onClick={() => setShowCertModal(false)} 
                variant="ghost" 
                className="w-full text-zinc-500 hover:text-zinc-300"
              >
                Back to Classroom
              </Button>
            </div>
          </div>
        </div>
      )}

      <Footer />
    </main>
  )
}