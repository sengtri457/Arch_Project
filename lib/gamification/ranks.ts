import { CareerRank, DailyStreakResult, RankProgress } from './types'

export const CAREER_RANKS: CareerRank[] = [
  { id: 'apprentice', title: 'Apprentice', minXp: 0 },
  { id: 'junior_visualizer', title: 'Junior Visualizer', minXp: 150 },
  { id: '3d_artist', title: '3D Artist', minXp: 400 },
  { id: 'senior_archviz_artist', title: 'Senior ArchViz Artist', minXp: 800 },
  { id: 'studio_director', title: 'Studio Director', minXp: 1500 },
]

export function computeRankProgress(rawXp: number): RankProgress {
  const safeXp = Number.isFinite(rawXp) ? rawXp : 0
  const totalXp = Math.max(0, Math.floor(safeXp))

  let currentIdx = 0
  for (let i = 0; i < CAREER_RANKS.length; i++) {
    if (totalXp >= CAREER_RANKS[i].minXp) currentIdx = i
  }

  const current = CAREER_RANKS[currentIdx]
  const next = CAREER_RANKS[currentIdx + 1] ?? null

  if (!next) {
    return {
      totalXp,
      current,
      next: null,
      xpIntoRank: totalXp - current.minXp,
      xpToNext: 0,
      progressPct: 100,
    }
  }

  const span = next.minXp - current.minXp
  const xpIntoRank = totalXp - current.minXp
  return {
    totalXp,
    current,
    next,
    xpIntoRank,
    xpToNext: Math.max(0, next.minXp - totalXp),
    progressPct: Math.min(100, Math.round((xpIntoRank / span) * 100)),
  }
}

export function toDayKey(date: Date, timeZone: string = 'Asia/Phnom_Penh'): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date)
}

function dayKeyToEpochDay(dayKey: string): number {
  const [y, m, d] = dayKey.split('-').map(Number)
  return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000)
}

/** The separate days found in a list of timestamps, in the order given. */
export function listActiveDays(timestamps: string[]): string[] {
  const dates = timestamps.map((ts) => new Date(ts)).filter((d) => !Number.isNaN(d.getTime()))
  return Array.from(new Set(dates.map((d) => toDayKey(d))))
}

export function computeDailyStreak(
  timestamps: string[],
  now: Date = new Date(),
  timeZone: string = 'Asia/Phnom_Penh'
): DailyStreakResult {
  if (!timestamps.length) {
    return { currentStreak: 0, longestStreak: 0, activeToday: false }
  }

  const uniqueDays = Array.from(
    new Set(
      timestamps
        .map((ts) => new Date(ts))
        .filter((d) => !Number.isNaN(d.getTime()))
        .map((d) => dayKeyToEpochDay(toDayKey(d, timeZone)))
    )
  ).sort((a, b) => a - b)

  if (!uniqueDays.length) {
    return { currentStreak: 0, longestStreak: 0, activeToday: false }
  }

  let longestStreak = 1
  let run = 1
  for (let i = 1; i < uniqueDays.length; i++) {
    if (uniqueDays[i] === uniqueDays[i - 1] + 1) {
      run += 1
      if (run > longestStreak) longestStreak = run
    } else {
      run = 1
    }
  }

  const today = dayKeyToEpochDay(toDayKey(now, timeZone))
  const daySet = new Set(uniqueDays)
  const activeToday = daySet.has(today)

  // Keep the streak alive through the end of today when the student was active yesterday.
  let cursor = activeToday ? today : daySet.has(today - 1) ? today - 1 : null
  let currentStreak = 0
  while (cursor !== null && daySet.has(cursor)) {
    currentStreak += 1
    cursor -= 1
  }

  return { currentStreak, longestStreak, activeToday }
}
