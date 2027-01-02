"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { useAuth } from "@/components/auth-provider"
import { StudentDashboardView, type DashboardCourse } from "@/components/dashboard/student-dashboard-view"
import { useEnrolledCourses, useDashboardProgress, useDashboardStats, useSubscription, useCertificates } from "@/lib/react-query/hooks/use-dashboard"
import { useCoursePrerequisiteLocks, useGamificationSummary } from "@/lib/react-query/hooks/use-gamification"

export default function StudentDashboard() {
  const { user, profile, loading, signOut } = useAuth()
  const router = useRouter()
  const userId = user?.id

  const { data: enrolledCourses = [], isLoading: loadingCourses } = useEnrolledCourses(userId)
  const courseIds = enrolledCourses.map((c) => c.course_id || c.id).filter(Boolean) as string[]
  const { data: progressData, isLoading: loadingProgress } = useDashboardProgress(userId, courseIds)
  const { data: stats } = useDashboardStats(userId)
  const { data: subscriptionName = "Free Student" } = useSubscription(userId, user?.email, profile?.role)
  const { data: certificates = [] } = useCertificates(userId)
  const {
    data: gamificationSummary,
    isLoading: loadingGamification,
    error: gamificationError,
    refetch: refetchGamification,
  } = useGamificationSummary(userId)
  const prerequisiteLocks = useCoursePrerequisiteLocks(
    userId,
    enrolledCourses.map((c) => ({
      courseId: c.course_id || c.id,
      prerequisiteCourseId: c.prerequisite_course_id,
    }))
  )

  useEffect(() => {
    if (loading) return
    if (!user) router.push("/login")
    else if (profile?.role === "admin") router.push("/admin")
  }, [user, profile, loading, router])

  const handleSignOut = async () => {
    await signOut()
    router.push("/")
  }

  if (loading) {
    return (
      <div role="status" className="min-h-screen bg-[#060010] lg:flex">
        <span className="sr-only">Loading your dashboard</span>
        <div className="h-28 border-b border-white/10 bg-[#090612] lg:h-screen lg:w-60 lg:border-b-0 lg:border-r" />
        <div className="flex-1 animate-pulse space-y-4 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <div className="mt-14 h-48 rounded-[6px] bg-white/5" />
          <div className="h-20 rounded-[6px] bg-white/5" />
          <div className="h-80 rounded-[6px] bg-white/5" />
        </div>
        <div className="hidden w-80 border-l border-white/10 bg-[#090612] xl:block" />
      </div>
    )
  }

  if (!user) return null

  const enrolledSlugs = new Set(enrolledCourses.map((c) => c.slug || c.id))
  const courses = enrolledCourses.map((course): DashboardCourse => {
    const courseId = course.course_id || course.id
    const courseSlug = course.slug || course.id
    const percent = progressData?.courseProgress[courseId] ?? 0
    const lock = prerequisiteLocks[courseId]
    const base = {
      id: courseId,
      title: course.title,
      category: course.category,
      image: course.image,
      percent,
      labs: progressData?.labProgress[courseId],
      infoHref: `/courses/${courseSlug}`,
    }
    if (lock) {
      return {
        ...base,
        lockedBy: lock.title,
        href: enrolledSlugs.has(lock.slug) ? `/courses/${lock.slug}/modules` : `/courses/${lock.slug}`,
        actionLabel: "Go to required course",
      }
    }
    return {
      ...base,
      href: `/courses/${courseSlug}/modules`,
      actionLabel: percent > 0 ? "Continue Path" : "Start Path",
    }
  })

  return (
    <StudentDashboardView
      name={profile?.full_name || "Student"}
      email={user.email ?? ""}
      avatarUrl={profile?.avatar_url}
      plan={subscriptionName}
      courses={courses}
      loadingCourses={loadingCourses || loadingProgress}
      stats={stats}
      certificates={certificates.map((cert: any) => ({
        id: cert.certificate_id,
        number: cert.certificate_number,
        title: cert.courses?.title || "Course completed",
      }))}
      summary={gamificationSummary}
      loadingSummary={loadingGamification}
      summaryError={gamificationError as Error | null}
      onRetrySummary={() => {
        void refetchGamification()
      }}
      onSignOut={handleSignOut}
    />
  )
}
