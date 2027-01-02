export interface CourseGroup {
  courseId: string
  title: string
  url: string
}

/** Returns a clean https://t.me link, or null when the text is not a Telegram link. */
export function parseTelegramLink(value: unknown): string | null {
  const match = /^(?:https?:\/\/)?(?:t|telegram)\.me\/(\+[\w-]{8,64}|joinchat\/[\w-]{8,64}|[a-z]\w{3,31})\/?$/i.exec(
    String(value ?? "").trim()
  )
  return match ? `https://t.me/${match[1]}` : null
}
