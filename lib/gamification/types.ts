export type CoreXpEventType =
  | 'lesson_completed'
  | 'exercise_submitted'
  | 'exercise_graded'
  | 'quiz_passed'
  | 'course_completed'

export type XpEventType = CoreXpEventType | (string & {})

export const XP_REWARDS: Record<CoreXpEventType, number> = {
  lesson_completed: 20,
  exercise_submitted: 40,
  exercise_graded: 60,
  quiz_passed: 50,
  course_completed: 150,
}

export const PLAY_XP = {
  hotkey_drill: 15,
  jam_entered: 50,
  jam_won: 100,
  portfolio_quest_completed: 100,
} as const

export interface QuizQuestion {
  id: string
  prompt: string
  options: string[]
  correctIndex: number
  explanation?: string
}

export type PublicQuizQuestion = Omit<QuizQuestion, 'correctIndex' | 'explanation'>

export interface ModuleQuizRecord {
  quiz_id: string
  module_id: string
  title: string
  pass_score_pct: number
  xp_reward: number
  is_published: boolean
  questions_json: QuizQuestion[]
  created_at?: string
  updated_at?: string
}

export interface PublicModuleQuiz {
  quizId: string
  moduleId: string
  title: string
  passScorePct: number
  xpReward: number
  questions: PublicQuizQuestion[]
}

export interface QuizAttemptSummary {
  attemptCount: number
  bestScorePct: number | null
  passed: boolean
}

export interface QuizFeedbackItem {
  questionId: string
  correct: boolean
  explanation?: string
}

export interface QuizSubmitResult {
  scorePct: number
  passed: boolean
  passScorePct: number
  xpAwarded: number
  nextModuleUnlocked: boolean
  unlockedModuleId: string | null
  feedback: QuizFeedbackItem[]
}

export interface MissingRequirement {
  type: 'lesson' | 'exercise' | 'quiz' | 'prerequisite_course'
  label: string
  targetId?: string
}

export interface ModuleProgressionInput {
  moduleId: string
  title: string
  orderIndex: number
  lessonIds: string[]
  exerciseIds: string[]
  hasPublishedQuiz: boolean
}

export interface ModuleProgressionStatus {
  moduleId: string
  title: string
  orderIndex: number
  unlocked: boolean
  completed: boolean
  missingRequirements: MissingRequirement[]
  ownMissingRequirements: MissingRequirement[]
  lessonCount: number
  completedLessonCount: number
  exerciseCount: number
  submittedExerciseCount: number
  hasPublishedQuiz: boolean
  quizPassed: boolean
}

export interface PrerequisiteCourseState {
  courseId: string
  title: string
  slug: string
  completed: boolean
}

export interface CourseProgressionResult {
  courseId: string
  prerequisiteLocked: boolean
  prerequisiteCourse: PrerequisiteCourseState | null
  courseCompleted: boolean
  modules: ModuleProgressionStatus[]
}

export interface CareerRank {
  id: string
  title: string
  minXp: number
}

export interface RankProgress {
  totalXp: number
  current: CareerRank
  next: CareerRank | null
  xpIntoRank: number
  xpToNext: number
  progressPct: number
}

export interface DailyStreakResult {
  currentStreak: number
  longestStreak: number
  activeToday: boolean
}

export interface XpEventRecord {
  event_id: string
  event_type: string
  source_id: string
  xp_amount: number
  created_at: string
}

export interface GamificationSummary {
  rank: RankProgress
  streak: DailyStreakResult
  recentEvents: XpEventRecord[]
  /** Days with XP as YYYY-MM-DD in Phnom Penh time, newest first. */
  activeDays?: string[]
}
