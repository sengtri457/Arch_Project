import { getLessonCoverImage, type CourseModule } from "@/lib/courses-data"
import { resolveRequiredChapterHref } from "@/components/gamification/StageQuestBar"
import {
  XP_REWARDS,
  type CourseProgressionResult,
  type GamificationSummary,
  type ModuleProgressionStatus,
  type XpEventRecord,
} from "./types"

export type PathNodeKind = "lesson" | "exercise" | "quiz" | "milestone"
export type PathNodeState = "completed" | "current" | "available" | "locked"

export interface LearningPathNode {
  id: string
  kind: PathNodeKind
  state: PathNodeState
  moduleId: string
  moduleIndex: number
  title: string
  subtitle: string
  nodeCode: string
  thumbnailUrl: string
  xpReward: number | null
  href: string
  lockReason?: string
  blockingHref?: string
  offsetPx: number
  isPreview?: boolean
  durationMinutes?: number
  stepNumber?: number
}

export interface LearningPathUnit {
  moduleId: string
  orderIndex: number
  unitLabel: string
  title: string
  description: string
  coverImage: string
  durationMinutes: number
  lessonCount: number
  completedLessonCount: number
  unlocked: boolean
  completed: boolean
  isActiveUnit: boolean
  guidebookHref: string
  lockReason?: string
  nodes: LearningPathNode[]
}

export interface LearningPathModel {
  units: LearningPathUnit[]
  activeNodeId: string | null
  activeUnitIndex: number
  completedStagesCount: number
  totalStagesCount: number
  completedNodesCount: number
  totalNodesCount: number
  overallProgressPct: number
}

export interface DailyStageQuest {
  id: string
  icon: "xp" | "lessons" | "milestone"
  title: string
  current: number
  target: number
  unitLabel: string
  progressPct: number
  completed: boolean
}

export interface BuildLearningPathInput {
  slug: string
  modules: CourseModule[]
  progression: CourseProgressionResult | null | undefined
  completedLessonIds: Set<string>
  hasAccess: boolean
  isAuthenticated: boolean
  isStaffOrAdmin: boolean
}

export const S_CURVE_OFFSETS = [0, -46, -72, -46, 0, 46, 72, 46] as const
export const DAILY_XP_GOAL = 40
const PHNOM_PENH_TZ = "Asia/Phnom_Penh"

export function getPopoverSide(offsetPx: number): "left" | "right" {
  return offsetPx > 0 ? "left" : "right"
}

export function extractStageWatermark(
  title: string,
  orderIndex: number
): { num: string; word: string } {
  const num = String(Math.max(1, orderIndex)).padStart(2, "0")
  const stripped = (title || "").replace(
    /^\s*(?:(?:module|stage)\s*)?\d+\s*[-.:\u2013\u2014]?\s*/i,
    ""
  )
  const wordMatch = stripped.match(/[A-Za-z]+/)
  const word = wordMatch ? wordMatch[0].toUpperCase().slice(0, 12) : "STAGE"
  return { num, word }
}

export function toPhnomPenhDayKey(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: PHNOM_PENH_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date)
}

export function computeTodayXpInPhnomPenh(
  events: XpEventRecord[],
  now: Date = new Date()
): number {
  if (!events.length) return 0
  const todayKey = toPhnomPenhDayKey(now)
  let sum = 0

  for (const event of events) {
    const xp = Number(event.xp_amount)
    if (!Number.isFinite(xp) || xp <= 0) continue
    const created = new Date(event.created_at)
    if (Number.isNaN(created.getTime())) continue
    if (toPhnomPenhDayKey(created) === todayKey) {
      sum += Math.floor(xp)
    }
  }

  return sum
}

function clampPct(current: number, target: number): number {
  if (target <= 0) return 100
  return Math.max(0, Math.min(100, Math.round((current / target) * 100)))
}

function resolveBlockingHref(
  slug: string,
  prereqLocked: boolean,
  progression: CourseProgressionResult | null | undefined,
  status: ModuleProgressionStatus | null,
  modules: CourseModule[],
  effectiveAccess: boolean
): string | undefined {
  if (prereqLocked && progression?.prerequisiteCourse?.slug) {
    return `/courses/${progression.prerequisiteCourse.slug}`
  }
  if (!effectiveAccess) {
    return `/courses/${slug}`
  }
  if (status && status.missingRequirements.length > 0) {
    return resolveRequiredChapterHref(slug, status.missingRequirements, progression, modules, "module")
  }
  return `/courses/${slug}`
}

export function buildLearningPathUnits(input: BuildLearningPathInput): LearningPathModel {
  const {
    slug,
    modules,
    progression,
    completedLessonIds,
    hasAccess,
    isAuthenticated,
    isStaffOrAdmin,
  } = input

  const effectiveAccess = Boolean(hasAccess || isStaffOrAdmin)
  const prereqLocked = Boolean(
    progression?.prerequisiteLocked && progression.prerequisiteCourse && !isStaffOrAdmin
  )

  let foundCurrent = false
  let activeNodeId: string | null = null
  let totalNodesCount = 0
  let completedNodesCount = 0

  const units: LearningPathUnit[] = modules.map((mod, idx) => {
    const orderIndex = mod.order_index || idx + 1
    const unitLabel = `Stage ${String(orderIndex).padStart(2, "0")}`
    const moduleId = mod.module_id || String(orderIndex)
    const moduleCover = getLessonCoverImage(slug, mod, idx)
    const status = progression?.modules.find((m) => m.moduleId === mod.module_id) ?? null
    const lessons = mod.lessons || []

    let moduleUnlocked: boolean
    if (prereqLocked) {
      moduleUnlocked = false
    } else if (status) {
      moduleUnlocked = status.unlocked
    } else if (!isAuthenticated || !effectiveAccess) {
      moduleUnlocked = Boolean(mod.is_preview)
    } else {
      moduleUnlocked = true
    }

    const lockReason = prereqLocked
      ? `Complete ${progression?.prerequisiteCourse?.title || "the prerequisite course"} first to unlock this course.`
      : !isAuthenticated || !effectiveAccess
      ? "Enroll in this course to unlock this stage."
      : status?.missingRequirements[0]?.label || "Complete the previous stage to unlock."

    const blockingHref = resolveBlockingHref(
      slug,
      prereqLocked,
      progression,
      status,
      modules,
      effectiveAccess
    )

    const nodes: LearningPathNode[] = []
    let nodeIdx = 0

    lessons.forEach((lesson, lessonIdx) => {
      const isCompleted = completedLessonIds.has(lesson.lesson_id)
      const isPreviewOpen = Boolean(lesson.is_preview && !prereqLocked)
      const nodeUnlocked = (moduleUnlocked && effectiveAccess) || isPreviewOpen

      let state: PathNodeState
      if (isCompleted) {
        state = "completed"
      } else if (!nodeUnlocked) {
        state = "locked"
      } else if (!foundCurrent) {
        state = "current"
        foundCurrent = true
        activeNodeId = `lesson-${lesson.lesson_id}`
      } else {
        state = "available"
      }

      const durationMinutes = lesson.duration_minutes || 0
      const subtitleParts: string[] = []
      if (durationMinutes > 0) subtitleParts.push(`${durationMinutes} min`)
      if (isPreviewOpen && !effectiveAccess) subtitleParts.push("Free preview")
      if (isCompleted) subtitleParts.push("Completed")

      nodes.push({
        id: `lesson-${lesson.lesson_id}`,
        kind: "lesson",
        state,
        moduleId,
        moduleIndex: idx,
        title: lesson.title,
        subtitle: subtitleParts.join(" · ") || "Video lesson",
        nodeCode: `${String(orderIndex).padStart(2, "0")}.${lessonIdx + 1}`,
        thumbnailUrl: getLessonCoverImage(slug, lesson, lessonIdx, moduleCover),
        xpReward: XP_REWARDS.lesson_completed,
        href: `/courses/${slug}/modules/${moduleId}?lesson=${lesson.lesson_id}`,
        lockReason: nodeUnlocked ? undefined : lockReason,
        blockingHref: nodeUnlocked ? undefined : blockingHref,
        offsetPx: S_CURVE_OFFSETS[nodeIdx % S_CURVE_OFFSETS.length],
        isPreview: Boolean(lesson.is_preview),
        durationMinutes,
      })
      nodeIdx += 1
    })

    if (status && status.exerciseCount > 0) {
      const isCompleted = status.submittedExerciseCount >= status.exerciseCount
      const nodeUnlocked = moduleUnlocked && effectiveAccess

      let state: PathNodeState
      if (isCompleted) {
        state = "completed"
      } else if (!nodeUnlocked) {
        state = "locked"
      } else if (!foundCurrent) {
        state = "current"
        foundCurrent = true
        activeNodeId = `exercise-${moduleId}`
      } else {
        state = "available"
      }

      const firstLessonId = lessons[0]?.lesson_id
      const exerciseHref = firstLessonId
        ? `/courses/${slug}/modules/${moduleId}?lesson=${firstLessonId}#module-exercise-section`
        : `/courses/${slug}/modules/${moduleId}#module-exercise-section`

      nodes.push({
        id: `exercise-${moduleId}`,
        kind: "exercise",
        state,
        moduleId,
        moduleIndex: idx,
        title: "Studio Lab Exercise",
        subtitle: `${status.submittedExerciseCount}/${status.exerciseCount} submitted`,
        nodeCode: `${String(orderIndex).padStart(2, "0")}.LAB`,
        thumbnailUrl: moduleCover,
        xpReward: XP_REWARDS.exercise_submitted,
        href: exerciseHref,
        lockReason: nodeUnlocked ? undefined : lockReason,
        blockingHref: nodeUnlocked ? undefined : blockingHref,
        offsetPx: S_CURVE_OFFSETS[nodeIdx % S_CURVE_OFFSETS.length],
      })
      nodeIdx += 1
    }

    if (status && status.hasPublishedQuiz) {
      const isCompleted = status.quizPassed
      const nodeUnlocked = moduleUnlocked && effectiveAccess

      let state: PathNodeState
      if (isCompleted) {
        state = "completed"
      } else if (!nodeUnlocked) {
        state = "locked"
      } else if (!foundCurrent) {
        state = "current"
        foundCurrent = true
        activeNodeId = `quiz-${moduleId}`
      } else {
        state = "available"
      }

      nodes.push({
        id: `quiz-${moduleId}`,
        kind: "quiz",
        state,
        moduleId,
        moduleIndex: idx,
        title: "Chapter Quiz Check",
        subtitle: status.quizPassed ? "Passed" : "Pass quiz to unlock next stage",
        nodeCode: `${String(orderIndex).padStart(2, "0")}.QZ`,
        thumbnailUrl: moduleCover,
        xpReward: XP_REWARDS.quiz_passed,
        href: `/courses/${slug}/modules/${moduleId}#module-quiz-section`,
        lockReason: nodeUnlocked ? undefined : lockReason,
        blockingHref: nodeUnlocked ? undefined : blockingHref,
        offsetPx: S_CURVE_OFFSETS[nodeIdx % S_CURVE_OFFSETS.length],
      })
      nodeIdx += 1
    }

    const allLessonsDone =
      lessons.length > 0 && lessons.every((lesson) => completedLessonIds.has(lesson.lesson_id))
    const stageCompleted = status ? status.completed : effectiveAccess && allLessonsDone
    const milestoneUnlocked = moduleUnlocked && effectiveAccess

    nodes.push({
      id: `milestone-${moduleId}`,
      kind: "milestone",
      state: stageCompleted ? "completed" : milestoneUnlocked ? "available" : "locked",
      moduleId,
      moduleIndex: idx,
      title: `${unitLabel} Trophy`,
      subtitle: stageCompleted ? "Stage cleared" : "Complete all items in this stage to claim",
      nodeCode: `EL+${String(orderIndex).padStart(2, "0")}`,
      thumbnailUrl: moduleCover,
      xpReward: null,
      href: `/courses/${slug}/modules/${moduleId}`,
      lockReason: milestoneUnlocked ? undefined : lockReason,
      blockingHref: milestoneUnlocked ? undefined : blockingHref,
      offsetPx: 0,
      stepNumber: orderIndex,
    })

    for (const node of nodes) {
      if (node.kind === "milestone") continue
      totalNodesCount += 1
      if (node.state === "completed") completedNodesCount += 1
    }

    const completedLessonCount = status
      ? status.completedLessonCount
      : lessons.filter((l) => completedLessonIds.has(l.lesson_id)).length
    const lessonCount = status ? status.lessonCount : lessons.length

    return {
      moduleId,
      orderIndex,
      unitLabel,
      title: mod.title,
      description: mod.description || "",
      coverImage: moduleCover,
      durationMinutes: mod.duration_minutes || 0,
      lessonCount,
      completedLessonCount,
      unlocked: moduleUnlocked,
      completed: stageCompleted,
      isActiveUnit: false,
      guidebookHref: `/courses/${slug}/modules/${moduleId}`,
      lockReason: moduleUnlocked ? undefined : lockReason,
      nodes,
    }
  })

  let activeUnitIndex = 0
  if (activeNodeId) {
    const ownerIdx = units.findIndex((u) => u.nodes.some((n) => n.id === activeNodeId))
    if (ownerIdx >= 0) activeUnitIndex = ownerIdx
  } else {
    const firstIncomplete = units.findIndex((u) => u.unlocked && !u.completed)
    if (firstIncomplete >= 0) activeUnitIndex = firstIncomplete
  }

  if (units[activeUnitIndex]) {
    units[activeUnitIndex].isActiveUnit = true
  }

  const completedStagesCount = units.filter((u) => u.completed).length
  const totalStagesCount = units.length

  return {
    units,
    activeNodeId,
    activeUnitIndex,
    completedStagesCount,
    totalStagesCount,
    completedNodesCount,
    totalNodesCount,
    overallProgressPct: clampPct(completedNodesCount, totalNodesCount),
  }
}

export function buildDailyAndStageQuests(
  summary: GamificationSummary | undefined,
  progression: CourseProgressionResult | null | undefined,
  pathModel: LearningPathModel,
  now: Date = new Date()
): DailyStageQuest[] {
  const todayXp = computeTodayXpInPhnomPenh(summary?.recentEvents ?? [], now)
  const xpCurrent = Math.min(todayXp, DAILY_XP_GOAL)

  const activeUnit = pathModel.units[pathModel.activeUnitIndex]
  const activeStatus = activeUnit
    ? progression?.modules.find((m) => m.moduleId === activeUnit.moduleId) ?? null
    : null

  const totalCourseLessons = pathModel.units.reduce((sum, u) => sum + u.lessonCount, 0)
  const totalCourseCompletedLessons = pathModel.units.reduce(
    (sum, u) => sum + u.completedLessonCount,
    0
  )

  const useUnitLessons = Boolean(activeUnit && activeUnit.lessonCount > 0)
  const lessonsCurrent = useUnitLessons
    ? activeUnit!.completedLessonCount
    : totalCourseCompletedLessons
  const lessonsTarget = useUnitLessons
    ? activeUnit!.lessonCount
    : Math.max(1, totalCourseLessons)
  const lessonsTitle = useUnitLessons
    ? `Complete ${activeUnit!.unitLabel} lessons`
    : "Complete course lessons"

  let milestoneQuest: DailyStageQuest
  if (activeUnit && activeStatus?.hasPublishedQuiz) {
    const done = activeStatus.quizPassed ? 1 : 0
    milestoneQuest = {
      id: "stage-milestone",
      icon: "milestone",
      title: `Pass ${activeUnit.unitLabel} Quiz`,
      current: done,
      target: 1,
      unitLabel: `${done} / 1`,
      progressPct: clampPct(done, 1),
      completed: done >= 1,
    }
  } else if (activeUnit && activeStatus && activeStatus.exerciseCount > 0) {
    const target = activeStatus.exerciseCount
    const current = Math.min(activeStatus.submittedExerciseCount, target)
    milestoneQuest = {
      id: "stage-milestone",
      icon: "milestone",
      title: `Submit ${activeUnit.unitLabel} Lab`,
      current,
      target,
      unitLabel: `${current} / ${target}`,
      progressPct: clampPct(current, target),
      completed: current >= target,
    }
  } else {
    const target = Math.max(1, pathModel.totalStagesCount)
    const current = Math.min(pathModel.completedStagesCount, target)
    milestoneQuest = {
      id: "stage-milestone",
      icon: "milestone",
      title: "Clear course stages",
      current,
      target,
      unitLabel: `${current} / ${target}`,
      progressPct: clampPct(current, target),
      completed: pathModel.totalStagesCount > 0 && current >= target,
    }
  }

  return [
    {
      id: "daily-xp",
      icon: "xp",
      title: `Earn ${DAILY_XP_GOAL} XP today`,
      current: xpCurrent,
      target: DAILY_XP_GOAL,
      unitLabel: `${todayXp} / ${DAILY_XP_GOAL} XP`,
      progressPct: clampPct(xpCurrent, DAILY_XP_GOAL),
      completed: todayXp >= DAILY_XP_GOAL,
    },
    {
      id: "stage-lessons",
      icon: "lessons",
      title: lessonsTitle,
      current: Math.min(lessonsCurrent, lessonsTarget),
      target: lessonsTarget,
      unitLabel: `${lessonsCurrent} / ${lessonsTarget}`,
      progressPct: clampPct(lessonsCurrent, lessonsTarget),
      completed: totalCourseLessons > 0 && lessonsCurrent >= lessonsTarget,
    },
    milestoneQuest,
  ]
}
