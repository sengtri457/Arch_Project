import { describe, it, expect } from 'vitest'
import { computeRankProgress, computeDailyStreak } from '@/lib/gamification/ranks'

describe('Career Ranks (lib/gamification/ranks.ts)', () => {
  it('starts at Apprentice at 0 XP and handles negative or NaN input', () => {
    const zero = computeRankProgress(0)
    expect(zero.current.title).toBe('Apprentice')
    expect(zero.next?.title).toBe('Junior Visualizer')
    expect(zero.xpIntoRank).toBe(0)
    expect(zero.xpToNext).toBe(150)
    expect(zero.progressPct).toBe(0)

    expect(computeRankProgress(-50).totalXp).toBe(0)
    expect(computeRankProgress(Number.NaN).totalXp).toBe(0)
  })

  it('promotes at exact rank thresholds and computes mid-rank progress', () => {
    const atJunior = computeRankProgress(150)
    expect(atJunior.current.title).toBe('Junior Visualizer')
    expect(atJunior.next?.title).toBe('3D Artist')
    expect(atJunior.progressPct).toBe(0)

    const midJunior = computeRankProgress(275)
    expect(midJunior.current.title).toBe('Junior Visualizer')
    expect(midJunior.xpIntoRank).toBe(125)
    expect(midJunior.xpToNext).toBe(125)
    expect(midJunior.progressPct).toBe(50)

    expect(computeRankProgress(400).current.title).toBe('3D Artist')
    expect(computeRankProgress(800).current.title).toBe('Senior ArchViz Artist')
    expect(computeRankProgress(1500).current.title).toBe('Studio Director')
  })

  it('caps cleanly at Studio Director above 1500 XP', () => {
    const max = computeRankProgress(2400)
    expect(max.current.title).toBe('Studio Director')
    expect(max.next).toBeNull()
    expect(max.xpToNext).toBe(0)
    expect(max.progressPct).toBe(100)
    expect(max.xpIntoRank).toBe(900)
  })
})

describe('Daily Streaks (UTC+7 Asia/Phnom_Penh)', () => {
  it('returns zeroes for empty or invalid timestamps', () => {
    expect(computeDailyStreak([])).toEqual({ currentStreak: 0, longestStreak: 0, activeToday: false })
    expect(computeDailyStreak(['not-a-date'])).toEqual({
      currentStreak: 0,
      longestStreak: 0,
      activeToday: false,
    })
  })

  it('counts consecutive days and deduplicates same-day events', () => {
    const now = new Date('2026-12-30T10:00:00+07:00')
    const events = [
      '2026-12-30T08:00:00+07:00',
      '2026-12-30T09:00:00+07:00',
      '2026-12-29T23:30:00+07:00',
      '2026-12-28T01:00:00+07:00',
    ]
    expect(computeDailyStreak(events, now)).toEqual({
      currentStreak: 3,
      longestStreak: 3,
      activeToday: true,
    })
  })

  it('respects UTC+7 midnight boundaries rather than UTC', () => {
    // 2026-12-29T17:30:00Z is 2026-12-30T00:30:00+07:00; 16:30Z is 2026-12-29T23:30:00+07:00.
    const now = new Date('2026-12-30T01:00:00+07:00')
    const events = ['2026-12-29T17:30:00Z', '2026-12-29T16:30:00Z']
    expect(computeDailyStreak(events, now)).toEqual({
      currentStreak: 2,
      longestStreak: 2,
      activeToday: true,
    })
  })

  it('keeps streak alive when active yesterday but not yet today', () => {
    const now = new Date('2026-12-30T10:00:00+07:00')
    const events = ['2026-12-29T18:00:00+07:00', '2026-12-28T18:00:00+07:00']
    expect(computeDailyStreak(events, now)).toEqual({
      currentStreak: 2,
      longestStreak: 2,
      activeToday: false,
    })
  })

  it('resets currentStreak to 0 after missing a full day while keeping longestStreak', () => {
    const now = new Date('2026-12-30T10:00:00+07:00')
    const events = [
      '2026-12-28T18:00:00+07:00',
      '2026-12-27T18:00:00+07:00',
      '2026-12-26T18:00:00+07:00',
    ]
    expect(computeDailyStreak(events, now)).toEqual({
      currentStreak: 0,
      longestStreak: 3,
      activeToday: false,
    })
  })
})
