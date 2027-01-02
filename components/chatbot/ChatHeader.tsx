import { RotateCcw, X } from "lucide-react"
import { ChatBot } from "@/components/chatbot/ChatBot"

const iconButton =
  "inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl text-zinc-400 transition-colors hover:bg-zinc-900 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9ACD32]"

export function formatCourseContextLabel(slug: string): string {
  return slug
    .split("-")
    .filter(Boolean)
    .map((part) => (part.length <= 2 ? part.toUpperCase() : part[0].toUpperCase() + part.slice(1).toLowerCase()))
    .join(" ")
}

interface ChatHeaderProps {
  canReset: boolean
  courseSlug?: string
  onReset: () => void
  onClose: () => void
}

export function ChatHeader({ canReset, courseSlug, onReset, onClose }: ChatHeaderProps) {
  const subtitle = courseSlug
    ? `Viewing: ${formatCourseContextLabel(courseSlug)}`
    : "Courses, studio info, pricing & contact (EN / ខ្មែរ)"

  return (
    <header className="flex items-center gap-3 border-b border-zinc-800 py-2.5 pl-4 pr-2">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#9ACD32]/60 bg-zinc-900">
        <ChatBot part="head" size={40} />
      </span>
      <div className="min-w-0 flex-1">
        <h2 id="chat-title" className="truncate text-sm font-semibold text-white">
          ArchTipsBox Course Assistant
        </h2>
        <p id="chat-subtitle" className="truncate text-xs text-zinc-400">
          {subtitle}
        </p>
      </div>
      {canReset && (
        <button
          type="button"
          onClick={onReset}
          className={iconButton}
          aria-label="Clear conversation"
          title="Clear conversation"
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
      <button type="button" onClick={onClose} className={iconButton} aria-label="Close chat">
        <X className="h-5 w-5" aria-hidden="true" />
      </button>
    </header>
  )
}
