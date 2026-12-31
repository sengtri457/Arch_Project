import Link from "next/link"
import { ArrowUpRight } from "lucide-react"
import type { ChatSource } from "@/lib/chatbot/types"
import { cn } from "@/lib/utils"

const ALLOWED_SITE_PATHS = new Set([
  "/about",
  "/courses",
  "/projects",
  "/pricing",
  "/student-work",
  "/play",
  "/arcade",
  "/jams",
  "/quest",
  "/skill-tree",
  "/media",
  "/terms",
  "/privacy",
  "/#contact",
])

const COURSE_OR_PROJECT_SLUG_PATTERN = /^\/(?:courses|projects)\/[a-z0-9-]+$/i

/** Allows only relative canonical course links and blocks traversal or external schemes. */
export function isSafeCourseSourceUrl(url: string): boolean {
  return url.startsWith("/courses/") && !url.includes("..")
}

/** Allows verified public ArchTipsBox internal links (courses, projects, and site pages). */
export function isSafeChatSourceUrl(url: string): boolean {
  if (!url || !url.startsWith("/") || url.includes("..") || url.includes("\\")) return false
  return ALLOWED_SITE_PATHS.has(url) || COURSE_OR_PROJECT_SLUG_PATTERN.test(url)
}

interface ChatMessageProps {
  role: "user" | "assistant"
  content: string
  sources?: ChatSource[]
  onOpenSource?: () => void
}

export function ChatMessage({ role, content, sources = [], onOpenSource }: ChatMessageProps) {
  const mine = role === "user"
  const safeSources = sources.filter((source) => isSafeChatSourceUrl(source.url))

  return (
    <div className={cn("flex min-w-0 flex-col gap-2", mine ? "items-end" : "items-start")}>
      <p
        className={cn(
          "max-w-[88%] whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed",
          mine ? "bg-[#9ACD32] text-[#0A0E04]" : "border border-zinc-800 bg-zinc-900/70 text-zinc-100"
        )}
      >
        <span className="sr-only">{mine ? "You: " : "Assistant: "}</span>
        {content}
      </p>
      {safeSources.length > 0 && (
        <ul className="flex max-w-full flex-wrap gap-2" aria-label="Relevant ArchTipsBox links">
          {safeSources.map((source) => (
            <li key={source.id} className="max-w-full">
              <Link
                href={source.url}
                onClick={onOpenSource}
                className="inline-flex min-h-9 max-w-full items-center gap-1.5 rounded-full border border-[#9ACD32]/40 px-3 py-1.5 text-xs font-medium text-[#9ACD32] transition-colors hover:border-[#9ACD32] hover:bg-[#9ACD32]/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9ACD32]"
              >
                <span className="truncate">{source.title}</span>
                <ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
