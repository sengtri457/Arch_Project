export const MAX_PORTFOLIO_ITEMS = 12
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
  itemCount: number
  badgeCount: number
}): { steps: QuestStep[]; completed: boolean } {
  const { portfolio, itemCount, badgeCount } = input
  const hasIntro = Boolean(portfolio?.headline.trim() && portfolio.bio.trim())
  const raw: [id: string, title: string, current: number, target: number][] = [
    ["intro", "Write your headline and bio", hasIntro ? 1 : 0, 1],
    ["first-render", "Add your first render", itemCount, 1],
    ["three-renders", "Add three renders", itemCount, 3],
    ["badge", "Earn a badge", badgeCount, 1],
    ["publish", "Publish your portfolio", portfolio?.is_public ? 1 : 0, 1],
  ]
  const steps = raw.map(([id, title, current, target]) => ({
    id,
    title,
    current: Math.min(current, target),
    target,
    done: current >= target,
  }))
  return { steps, completed: steps.every((s) => s.done) }
}

/** Accepts only files the student uploaded into their own folder in our storage bucket. */
export function isOwnUpload(url: unknown, userId: string, supabaseUrl: string): url is string {
  if (typeof url !== "string") return false
  const prefix = `${supabaseUrl.replace(/\/$/, "")}/storage/v1/object/public/student-uploads/${userId}/`
  return url.startsWith(prefix) && /^[A-Za-z0-9._-]+$/.test(url.slice(prefix.length))
}
