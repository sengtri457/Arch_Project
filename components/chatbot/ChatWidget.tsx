"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { usePathname } from "next/navigation"
import { getPageCourse, isChatHidden } from "@/components/chatbot/chat-visibility"
import { ChatBot } from "@/components/chatbot/ChatBot"
import { ChatHeader } from "@/components/chatbot/ChatHeader"
import { ChatInput } from "@/components/chatbot/ChatInput"
import { ChatLoading } from "@/components/chatbot/ChatLoading"
import { ChatMessage } from "@/components/chatbot/ChatMessage"
import { ChatSuggestions } from "@/components/chatbot/ChatSuggestions"
import { MAX_HISTORY_LENGTH, MAX_HISTORY_MESSAGES, type ChatResponse, type ChatSource } from "@/lib/chatbot/types"

interface Message {
  id: number
  role: "user" | "assistant"
  content: string
  sources?: ChatSource[]
}

const WELCOME =
  "Hello! I'm the ArchTipsBox Course Assistant. I can help you explore available courses, check prices, understand course content, and compare learning options in English or Khmer.\n\nWhat would you like to know?"
const NETWORK_ERROR = "Could not reach the assistant. Check your connection and try again."

export interface ChatWidgetProps {
  defaultOpen?: boolean
}

export function ChatWidget({ defaultOpen = false }: ChatWidgetProps) {
  const pathname = usePathname()
  const [open, setOpen] = useState(defaultOpen)
  const [messages, setMessages] = useState<Message[]>([])
  const [draft, setDraft] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const inputRef = useRef<HTMLTextAreaElement>(null)
  const launcherRef = useRef<HTMLButtonElement>(null)
  const logRef = useRef<HTMLDivElement>(null)
  const requestRef = useRef<AbortController | null>(null)
  const nextId = useRef(1)

  const hidden = isChatHidden(pathname)
  const pageCourse = getPageCourse(pathname)

  useEffect(() => () => requestRef.current?.abort(), [])

  useEffect(() => {
    if (open && !hidden) inputRef.current?.focus()
  }, [open, hidden])

  useEffect(() => {
    const log = logRef.current
    if (open && log && messages.length > 0) log.scrollTop = log.scrollHeight
  }, [open, messages, busy, error])

  const close = useCallback(() => {
    setOpen(false)
    // The launcher is back on the page after this render.
    requestAnimationFrame(() => launcherRef.current?.focus())
  }, [])

  useEffect(() => {
    if (!open || hidden) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close()
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [open, hidden, close])

  /** Sends the last message of `thread`; the ones before it are the history. */
  const ask = async (thread: Message[]) => {
    const controller = new AbortController()
    requestRef.current = controller
    setBusy(true)
    setError(null)
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          message: thread[thread.length - 1].content,
          history: thread
            .slice(0, -1)
            .slice(-MAX_HISTORY_MESSAGES)
            .map(({ role, content }) => ({ role, content: content.slice(0, MAX_HISTORY_LENGTH) })),
          pageCourse,
        }),
      })
      const json: ChatResponse | null = await res.json().catch(() => null)
      if (controller.signal.aborted) return
      if (json?.success && json.data) {
        const { answer, sources } = json.data
        setMessages([...thread, { id: nextId.current++, role: "assistant", content: answer, sources }])
      } else {
        setError(json?.error?.message ?? "Something went wrong. Please try again.")
      }
    } catch {
      if (!controller.signal.aborted) setError(NETWORK_ERROR)
    } finally {
      if (requestRef.current === controller) setBusy(false)
    }
  }

  const send = (text: string) => {
    const content = text.trim()
    if (!content || busy) return
    // After a failed question, a new question replaces it.
    const answered = messages.at(-1)?.role === "user" ? messages.slice(0, -1) : messages
    const thread: Message[] = [...answered, { id: nextId.current++, role: "user", content }]
    setMessages(thread)
    setDraft("")
    void ask(thread)
    inputRef.current?.focus()
  }

  const reset = () => {
    requestRef.current?.abort()
    requestRef.current = null
    setMessages([])
    setError(null)
    setBusy(false)
    inputRef.current?.focus()
  }

  if (hidden) return null

  if (!open) {
    return (
      <button
        ref={launcherRef}
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Ask about our courses"
        aria-expanded={false}
        aria-controls="course-chatbot-dialog"
        className="group fixed bottom-4 right-4 z-50 inline-flex cursor-pointer items-center gap-1 rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9ACD32]"
      >
        <span className="hidden rounded-2xl bg-[#9ACD32] px-4 py-2.5 text-sm font-semibold text-[#0A0E04] shadow-lg shadow-black/40 transition-colors group-hover:bg-[#a6d93f] sm:inline">
          Ask about courses
        </span>
        <span className="chat-bot-float drop-shadow-[0_6px_10px_rgba(0,0,0,0.6)]">
          <ChatBot size={76} className="transition-transform duration-200 group-hover:-rotate-6 group-hover:scale-105" />
        </span>
      </button>
    )
  }

  return (
    <section
      id="course-chatbot-dialog"
      role="dialog"
      aria-labelledby="chat-title"
      aria-describedby="chat-subtitle"
      onKeyDown={(e) => e.key === "Escape" && close()}
      className="fixed inset-x-0 bottom-0 z-[60] flex h-[85dvh] max-w-full flex-col overflow-hidden rounded-t-2xl border border-zinc-800 bg-[#0B0714] shadow-2xl shadow-black/60 duration-200 animate-in fade-in slide-in-from-bottom-4 motion-reduce:animate-none sm:inset-x-auto sm:bottom-6 sm:right-6 sm:h-[min(680px,calc(100dvh-3rem))] sm:w-[400px] sm:max-w-[calc(100vw-3rem)] sm:rounded-2xl"
    >
      <ChatHeader canReset={messages.length > 0} courseSlug={pageCourse} onReset={reset} onClose={close} />
      <div
        ref={logRef}
        role="log"
        aria-live="polite"
        tabIndex={0}
        aria-label="Chat messages"
        className="flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-4 focus-visible:outline-none"
      >
        {messages.length === 0 && <ChatBot size={88} className="chat-bot-float mx-auto" />}
        <ChatMessage role="assistant" content={WELCOME} />
        {messages.length === 0 && <ChatSuggestions onCoursePage={Boolean(pageCourse)} disabled={busy} onPick={send} />}
        {messages.map((m) => (
          <ChatMessage
            key={m.id}
            role={m.role}
            content={m.content}
            sources={m.sources}
            // On a phone the chat covers the page, so close it to show the course.
            onOpenSource={() => window.innerWidth < 640 && setOpen(false)}
          />
        ))}
        {busy && <ChatLoading />}
        {error && (
          <div role="alert" className="rounded-2xl border border-red-500/40 bg-red-500/10 px-3.5 py-3 text-sm text-red-200">
            <p>{error}</p>
            <button
              type="button"
              onClick={() => {
                // This button goes away, so keep the keyboard focus inside the chat.
                inputRef.current?.focus()
                void ask(messages)
              }}
              className="mt-2 inline-flex min-h-11 cursor-pointer items-center rounded-xl border border-red-400/50 px-4 font-semibold text-white transition-colors hover:bg-red-500/20 focus-visible:outline-2 focus-visible:outline-red-300"
            >
              Try again
            </button>
          </div>
        )}
      </div>
      <ChatInput value={draft} busy={busy} inputRef={inputRef} onChange={setDraft} onSend={() => send(draft)} />
    </section>
  )
}
