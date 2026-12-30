import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { describe, expect, it } from "vitest"
import {
  buildDailyAndStageQuests,
  buildLearningPathUnits,
  computeTodayXpInPhnomPenh,
  DAILY_XP_GOAL,
  extractStageWatermark,
  getPopoverSide,
} from "@/lib/gamification/learning-path"
import type { CourseModule } from "@/lib/courses-data"
import type {
  CourseProgressionResult,
  GamificationSummary,
  XpEventRecord,
} from "@/lib/gamification/types"

const baseModules: CourseModule[] = [
  {
    module_id: "mod-1",
    order_index: 1,
    module_number: "Module 01",
    title: "Lighting Foundations",
    cover_image: "/assets/images/D5_class_img/M1.jpg",
    description: "Interior and exterior daylight.",
    duration_minutes: 30,
    is_preview: true,
    lessons: [
      {
        lesson_id: "les-1",
        module_id: "mod-1",
        order_index: 1,
        title: "HDRI Setup",
        duration_minutes: 15,
        is_preview: true,
      },
      {
        lesson_id: "les-2",
        module_id: "mod-1",
        order_index: 2,
        title: "Sun & Sky Balance",
        duration_minutes: 15,
        is_preview: false,
      },
    ],
  },
  {
    module_id: "mod-2",
    order_index: 2,
    module_number: "Module 02",
    title: "Materials & Reflections",
    cover_image: "/assets/images/D5_class_img/M2.jpg",
    description: "PBR textures and glass.",
    duration_minutes: 25,
    is_preview: false,
    lessons: [
      {
        lesson_id: "les-3",
        module_id: "mod-2",
        order_index: 1,
        title: "Glass & Metals",
        duration_minutes: 25,
        is_preview: false,
      },
    ],
  },
]

const baseProgression: CourseProgressionResult = {
  courseId: "course-1",
  prerequisiteLocked: false,
  prerequisiteCourse: null,
  courseCompleted: false,
  modules: [
    {
      moduleId: "mod-1",
      title: "Lighting Foundations",
      orderIndex: 1,
      unlocked: true,
      completed: false,
      missingRequirements: [],
      ownMissingRequirements: [
        { type: "lesson", label: "Complete Sun & Sky Balance", targetId: "les-2" },
      ],
      lessonCount: 2,
      completedLessonCount: 1,
      exerciseCount: 1,
      submittedExerciseCount: 0,
      hasPublishedQuiz: true,
      quizPassed: false,
    },
    {
      moduleId: "mod-2",
      title: "Materials & Reflections",
      orderIndex: 2,
      unlocked: false,
      completed: false,
      missingRequirements: [
        { type: "lesson", label: "Complete Stage 01 first", targetId: "les-2" },
      ],
      ownMissingRequirements: [],
      lessonCount: 1,
      completedLessonCount: 0,
      exerciseCount: 0,
      submittedExerciseCount: 0,
      hasPublishedQuiz: false,
      quizPassed: false,
    },
  ],
}

describe("buildLearningPathUnits", () => {
  it("orders lesson, exercise, quiz, and milestone nodes with exact deep links", () => {
    const model = buildLearningPathUnits({
      slug: "d5-masterclass",
      modules: baseModules,
      progression: baseProgression,
      completedLessonIds: new Set(["les-1"]),
      hasAccess: true,
      isAuthenticated: true,
      isStaffOrAdmin: false,
    })

    expect(model.units).toHaveLength(2)
    expect(model.units[0].nodes.map((n) => n.kind)).toEqual([
      "lesson",
      "lesson",
      "exercise",
      "quiz",
      "milestone",
    ])
    expect(model.units[0].nodes[0].href).toBe(
      "/courses/d5-masterclass/modules/mod-1?lesson=les-1"
    )
    expect(model.units[0].nodes[2].href).toBe(
      "/courses/d5-masterclass/modules/mod-1?lesson=les-1#module-exercise-section"
    )
    expect(model.units[0].nodes[3].href).toBe(
      "/courses/d5-masterclass/modules/mod-1#module-quiz-section"
    )
    expect(model.units[0].nodes[4].href).toBe("/courses/d5-masterclass/modules/mod-1")
  })

  it("marks only the first unlocked incomplete node as current", () => {
    const model = buildLearningPathUnits({
      slug: "d5-masterclass",
      modules: baseModules,
      progression: baseProgression,
      completedLessonIds: new Set(["les-1"]),
      hasAccess: true,
      isAuthenticated: true,
      isStaffOrAdmin: false,
    })

    const allNodes = model.units.flatMap((u) => u.nodes)
    const currentNodes = allNodes.filter((n) => n.state === "current")
    expect(currentNodes).toHaveLength(1)
    expect(currentNodes[0].id).toBe("lesson-les-2")
    expect(model.activeNodeId).toBe("lesson-les-2")
    expect(model.units[0].nodes[0].state).toBe("completed")
    expect(model.units[0].nodes[2].state).toBe("available")
    expect(model.units[0].nodes[3].state).toBe("available")
    expect(model.units[1].nodes.every((n) => n.state === "locked")).toBe(true)
    expect(model.units[1].nodes[0].lockReason).toBe("Complete Stage 01 first")
    expect(model.units[1].nodes[0].blockingHref).toBe(
      "/courses/d5-masterclass/modules/mod-1?lesson=les-2"
    )
  })

  it("locks all nodes when a prerequisite course is incomplete", () => {
    const prereqProgression: CourseProgressionResult = {
      ...baseProgression,
      prerequisiteLocked: true,
      prerequisiteCourse: {
        courseId: "prereq-1",
        title: "SketchUp Essentials",
        slug: "sketchup-essentials",
        completed: false,
      },
    }

    const model = buildLearningPathUnits({
      slug: "d5-masterclass",
      modules: baseModules,
      progression: prereqProgression,
      completedLessonIds: new Set(),
      hasAccess: true,
      isAuthenticated: true,
      isStaffOrAdmin: false,
    })

    const allNodes = model.units.flatMap((u) => u.nodes)
    expect(allNodes.every((n) => n.state === "locked")).toBe(true)
    expect(allNodes[0].lockReason).toContain("SketchUp Essentials")
    expect(allNodes[0].blockingHref).toBe("/courses/sketchup-essentials")
  })

  it("unlocks preview lessons for guests while locking paid lessons, and allows staff bypass", () => {
    const guestModel = buildLearningPathUnits({
      slug: "d5-masterclass",
      modules: baseModules,
      progression: null,
      completedLessonIds: new Set(),
      hasAccess: false,
      isAuthenticated: false,
      isStaffOrAdmin: false,
    })

    expect(guestModel.units[0].nodes[0].state).toBe("current")
    expect(guestModel.units[0].nodes[1].state).toBe("locked")
    expect(guestModel.units[0].nodes[1].lockReason).toBe(
      "Enroll in this course to unlock this stage."
    )
    expect(guestModel.units[0].nodes[1].blockingHref).toBe("/courses/d5-masterclass")

    const staffModel = buildLearningPathUnits({
      slug: "d5-masterclass",
      modules: baseModules,
      progression: null,
      completedLessonIds: new Set(),
      hasAccess: false,
      isAuthenticated: true,
      isStaffOrAdmin: true,
    })

    expect(staffModel.units[0].nodes[1].state).toBe("available")
    expect(staffModel.units[1].nodes[0].state).toBe("available")
  })

  it("keeps milestone trophy nodes centered at offset 0 and curve offsets within [-72, 72]", () => {
    const model = buildLearningPathUnits({
      slug: "d5-masterclass",
      modules: baseModules,
      progression: baseProgression,
      completedLessonIds: new Set(),
      hasAccess: true,
      isAuthenticated: true,
      isStaffOrAdmin: false,
    })

    for (const unit of model.units) {
      for (const node of unit.nodes) {
        expect(node.offsetPx).toBeGreaterThanOrEqual(-72)
        expect(node.offsetPx).toBeLessThanOrEqual(72)
        if (node.kind === "milestone") {
          expect(node.offsetPx).toBe(0)
        }
      }
    }
  })

  it("populates lesson thumbnailUrl with fallback to module cover and resolves popover side", () => {
    const modulesWithThumb: CourseModule[] = [
      {
        ...baseModules[0],
        cover_image: "/assets/images/D5_class_img/M1.jpg",
        lessons: [
          {
            ...baseModules[0].lessons![0],
            thumbnail_url: "/assets/images/custom-lesson-1.jpg",
          },
          baseModules[0].lessons![1],
        ],
      },
      baseModules[1],
    ]

    const model = buildLearningPathUnits({
      slug: "d5-masterclass",
      modules: modulesWithThumb,
      progression: baseProgression,
      completedLessonIds: new Set(),
      hasAccess: true,
      isAuthenticated: true,
      isStaffOrAdmin: false,
    })

    const unit0Nodes = model.units[0].nodes
    expect(unit0Nodes[0].thumbnailUrl).toBe("/assets/images/custom-lesson-1.jpg")
    expect(unit0Nodes[1].thumbnailUrl).toBe("/assets/images/D5_class_img/M1.jpg")
    expect(unit0Nodes[2].thumbnailUrl).toBe("/assets/images/D5_class_img/M1.jpg")
    expect(unit0Nodes[3].thumbnailUrl).toBe("/assets/images/D5_class_img/M1.jpg")
    expect(unit0Nodes[4].thumbnailUrl).toBe("/assets/images/D5_class_img/M1.jpg")

    expect(getPopoverSide(-72)).toBe("right")
    expect(getPopoverSide(0)).toBe("right")
    expect(getPopoverSide(46)).toBe("left")
    expect(getPopoverSide(72)).toBe("left")
  })

  it("populates etched architectural nodeCodes and extracts stage watermarks", () => {
    const model = buildLearningPathUnits({
      slug: "d5-masterclass",
      modules: baseModules,
      progression: baseProgression,
      completedLessonIds: new Set(),
      hasAccess: true,
      isAuthenticated: true,
      isStaffOrAdmin: false,
    })

    expect(model.units[0].nodes.map((n) => n.nodeCode)).toEqual([
      "01.1",
      "01.2",
      "01.LAB",
      "01.QZ",
      "EL+01",
    ])
    expect(model.units[1].nodes.map((n) => n.nodeCode)).toEqual(["02.1", "EL+02"])

    expect(extractStageWatermark("Module 01-Introduction", 1)).toEqual({
      num: "01",
      word: "INTRODUCTION",
    })
    expect(extractStageWatermark("04. Materials & Reflections", 4)).toEqual({
      num: "04",
      word: "MATERIALS",
    })
    expect(extractStageWatermark("Lighting Foundations", 2)).toEqual({
      num: "02",
      word: "LIGHTING",
    })
    expect(extractStageWatermark("03 - 123", 3)).toEqual({
      num: "03",
      word: "STAGE",
    })
  })
})

describe("computeTodayXpInPhnomPenh", () => {
  it("respects UTC+7 midnight boundary for Asia/Phnom_Penh", () => {
    // 2026-12-30 12:00 ICT (05:00 UTC)
    const now = new Date("2026-12-30T05:00:00.000Z")
    const events: XpEventRecord[] = [
      // 2026-12-29 17:30 UTC == 2026-12-30 00:30 ICT (counts for today)
      {
        event_id: "e1",
        event_type: "lesson_completed",
        source_id: "l1",
        xp_amount: 20,
        created_at: "2026-12-29T17:30:00.000Z",
      },
      // 2026-12-29 16:30 UTC == 2026-12-29 23:30 ICT (yesterday)
      {
        event_id: "e2",
        event_type: "lesson_completed",
        source_id: "l2",
        xp_amount: 50,
        created_at: "2026-12-29T16:30:00.000Z",
      },
      // Same ICT day afternoon
      {
        event_id: "e3",
        event_type: "exercise_submitted",
        source_id: "ex1",
        xp_amount: 40,
        created_at: "2026-12-30T04:00:00.000Z",
      },
    ]

    expect(computeTodayXpInPhnomPenh(events, now)).toBe(60)
  })
})

describe("buildDailyAndStageQuests", () => {
  const now = new Date("2026-12-30T05:00:00.000Z")

  const summary: GamificationSummary = {
    rank: {
      totalXp: 120,
      current: { id: "apprentice", title: "Apprentice", minXp: 0 },
      next: { id: "junior_visualizer", title: "Junior Visualizer", minXp: 150 },
      xpIntoRank: 120,
      xpToNext: 30,
      progressPct: 80,
    },
    streak: { currentStreak: 2, longestStreak: 4, activeToday: true },
    recentEvents: [
      {
        event_id: "e1",
        event_type: "lesson_completed",
        source_id: "l1",
        xp_amount: 60,
        created_at: "2026-12-30T02:00:00.000Z",
      },
    ],
  }

  it("returns 3 clamped quests and targets chapter quiz when active unit has one", () => {
    const model = buildLearningPathUnits({
      slug: "d5-masterclass",
      modules: baseModules,
      progression: baseProgression,
      completedLessonIds: new Set(["les-1"]),
      hasAccess: true,
      isAuthenticated: true,
      isStaffOrAdmin: false,
    })

    const quests = buildDailyAndStageQuests(summary, baseProgression, model, now)
    expect(quests).toHaveLength(3)
    expect(quests[0].progressPct).toBe(100)
    expect(quests[0].current).toBe(DAILY_XP_GOAL)
    expect(quests[0].unitLabel).toBe(`60 / ${DAILY_XP_GOAL} XP`)
    expect(quests[0].completed).toBe(true)

    expect(quests[1].title).toBe("Complete Stage 01 lessons")
    expect(quests[1].unitLabel).toBe("1 / 2")
    expect(quests[1].progressPct).toBe(50)

    expect(quests[2].title).toBe("Pass Stage 01 Quiz")
    expect(quests[2].unitLabel).toBe("0 / 1")
    expect(quests[2].completed).toBe(false)
  })

  it("adapts Quest 3 to lab submission when there is no published quiz", () => {
    const noQuizProgression: CourseProgressionResult = {
      ...baseProgression,
      modules: [
        {
          ...baseProgression.modules[0],
          hasPublishedQuiz: false,
          exerciseCount: 2,
          submittedExerciseCount: 1,
        },
        baseProgression.modules[1],
      ],
    }

    const model = buildLearningPathUnits({
      slug: "d5-masterclass",
      modules: baseModules,
      progression: noQuizProgression,
      completedLessonIds: new Set(["les-1"]),
      hasAccess: true,
      isAuthenticated: true,
      isStaffOrAdmin: false,
    })

    const quests = buildDailyAndStageQuests(summary, noQuizProgression, model, now)
    expect(quests[2].title).toBe("Submit Stage 01 Lab")
    expect(quests[2].unitLabel).toBe("1 / 2")
    expect(quests[2].progressPct).toBe(50)
  })

  it("adapts Quest 3 to overall course stages when active unit has neither quiz nor lab", () => {
    const stagesOnlyProgression: CourseProgressionResult = {
      ...baseProgression,
      modules: [
        {
          ...baseProgression.modules[0],
          hasPublishedQuiz: false,
          exerciseCount: 0,
          submittedExerciseCount: 0,
        },
        {
          ...baseProgression.modules[1],
          completed: true,
        },
      ],
    }

    const model = buildLearningPathUnits({
      slug: "d5-masterclass",
      modules: baseModules,
      progression: stagesOnlyProgression,
      completedLessonIds: new Set(["les-1"]),
      hasAccess: true,
      isAuthenticated: true,
      isStaffOrAdmin: false,
    })

    const quests = buildDailyAndStageQuests(summary, stagesOnlyProgression, model, now)
    expect(quests[2].title).toBe("Clear course stages")
    expect(quests[2].unitLabel).toBe("1 / 2")
    expect(quests[2].progressPct).toBe(50)
  })
})

describe("Learning Path student UX navigation flow", () => {
  const readSource = (relativePath: string) =>
    readFileSync(resolve(process.cwd(), relativePath), "utf8")

  it("routes enrolled entry points directly to /courses/<slug>/modules", () => {
    const dashboard = readSource("app/dashboard/page.tsx")
    const catalog = readSource("app/courses/page.tsx")
    const enrollCta = readSource("components/course-enroll-cta.tsx")
    const moduleClassroom = readSource("app/courses/[slug]/modules/[moduleId]/page.tsx")
    const lessonClassroom = readSource("app/courses/[slug]/[lessonId]/page.tsx")
    const checkoutPage = readSource("app/checkout/page.tsx")

    expect(dashboard).toContain("/courses/${courseSlug}/modules")
    expect(dashboard).toContain("Continue Path")
    expect(dashboard).toContain("Start Path")
    expect(catalog).toContain("/courses/${courseTargetSlug}/modules")
    expect(catalog).toContain("Open Learning Path")
    expect(enrollCta).toContain("/courses/${slug}/modules")
    expect(enrollCta).toContain("Open Learning Path")
    expect(moduleClassroom).toContain("Learning Path")
    expect(lessonClassroom).toContain("/courses/${slug}/modules")
    expect(checkoutPage).toContain("/courses/${targetSlug}/modules")
    expect(checkoutPage).toContain("/courses/${resData.courseSlug}/modules")
  })
})
