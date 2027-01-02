export const MAX_PORTFOLIO_ITEMS = 12
export const DEFAULT_RENDERS_NEEDED = 3
export const RENDERS_NEEDED_RANGE = { min: 2, max: MAX_PORTFOLIO_ITEMS }
export const HANDLE_REGEX = /^[a-z0-9][a-z0-9-]{2,29}$/

export interface PortfolioRow {
  handle: string
  headline: string
  bio: string
  is_public: boolean
}

export interface QuestStep {
  id: string
  title: string
  current: number
  target: number
  done: boolean
}

export function buildPortfolioQuest(input: {
  portfolio: PortfolioRow | null
  /** Renders an admin has not hidden. */
  itemCount: number
  badgeIds: string[]
  rendersNeeded: number
  /** An admin took the whole portfolio off the website. */
  isHidden: boolean
}): { steps: QuestStep[]; completed: boolean } {
  const { portfolio, itemCount, badgeIds, rendersNeeded, isHidden } = input
  // A finished quest stays finished when an admin changes the rules later.
  const finishedBefore = badgeIds.includes("portfolio-ready")
  const hasIntro = Boolean(portfolio?.headline.trim() && portfolio.bio.trim())
  const raw: [id: string, title: string, current: number, target: number][] = [
    ["intro", "Write your headline and bio", hasIntro ? 1 : 0, 1],
    ["first-render", "Add your first render", itemCount, 1],
    ["three-renders", `Add ${rendersNeeded} renders`, itemCount, rendersNeeded],
    ["badge", "Earn a badge", badgeIds.length, 1],
    ["publish", "Publish your portfolio", portfolio?.is_public && !isHidden ? 1 : 0, 1],
  ]
  const steps = raw.map(([id, title, current, target]) => ({
    id,
    title,
    current: Math.min(current, target),
    target,
    done: finishedBefore || current >= target,
  }))
  return { steps, completed: steps.every((s) => s.done) }
}

/** Accepts only files the student uploaded into their own folder in our storage bucket. */
export function isOwnUpload(url: unknown, userId: string, supabaseUrl: string): url is string {
  if (typeof url !== "string") return false
  const prefix = `${supabaseUrl.replace(/\/$/, "")}/storage/v1/object/public/student-uploads/${userId}/`
  return url.startsWith(prefix) && /^[A-Za-z0-9._-]+$/.test(url.slice(prefix.length))
}
