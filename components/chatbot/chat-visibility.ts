// Pages with their own fixed bars or a task the chat button would get in the way of:
// admin, checkout, the student dashboard, and everything inside the classroom (/courses/<slug>/...).
const HIDDEN = [/^\/admin(\/|$)/, /^\/checkout(\/|$)/, /^\/dashboard(\/|$)/, /^\/courses\/[^/]+\/.+/]

export function isChatHidden(pathname: string): boolean {
  return HIDDEN.some((pattern) => pattern.test(pathname))
}

/** The course slug when the visitor is on a course page. */
export function getPageCourse(pathname: string): string | undefined {
  return /^\/courses\/([a-z0-9-]{1,120})\/?$/i.exec(pathname)?.[1]
}
