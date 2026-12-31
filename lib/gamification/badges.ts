export interface BadgeStats {
  /** How many XP events of each type the student has. */
  counts: Record<string, number>
  longestStreak: number
}

export interface BadgeDefinition {
  id: string
  title: string
  description: string
  target: number
  progress: (stats: BadgeStats) => number
}

const count = (type: string) => (stats: BadgeStats) => stats.counts[type] ?? 0

export const BADGES: BadgeDefinition[] = [
  { id: "first-lesson", title: "First Sketch", description: "Completed a first lesson.", target: 1, progress: count("lesson_completed") },
  { id: "quiz-ace", title: "Quiz Ace", description: "Passed 5 chapter quizzes.", target: 5, progress: count("quiz_passed") },
  { id: "studio-reviewed", title: "Studio Reviewed", description: "Had a studio lab graded by an instructor.", target: 1, progress: count("exercise_graded") },
  { id: "streak-7", title: "Seven-Day Streak", description: "Learned 7 days in a row.", target: 7, progress: (s) => s.longestStreak },
  { id: "hotkey-hero", title: "Hotkey Hero", description: "Passed 5 daily shortcut drills.", target: 5, progress: count("hotkey_drill") },
  { id: "jam-entry", title: "Jam Artist", description: "Entered a 48-hour Render Jam.", target: 1, progress: count("jam_entered") },
  { id: "jam-winner", title: "Jam Champion", description: "Won a 48-hour Render Jam.", target: 1, progress: count("jam_won") },
  { id: "portfolio-ready", title: "Portfolio Ready", description: "Finished the Portfolio Quest.", target: 1, progress: count("portfolio_quest_completed") },
]

export interface EarnedBadge {
  badge_id: string
  title: string
  description: string
}

export function evaluateBadges(
  stats: BadgeStats,
  completedCourses: { id: string; title: string }[]
): EarnedBadge[] {
  const general = BADGES.filter((b) => b.progress(stats) >= b.target).map((b) => ({
    badge_id: b.id,
    title: b.title,
    description: b.description,
  }))
  const skills = completedCourses.map((c) => ({
    badge_id: `skill:${c.id}`,
    title: `${c.title} Skill Badge`,
    description: `Completed every chapter, lab and quiz in ${c.title}.`,
  }))
  return [...skills, ...general]
}
