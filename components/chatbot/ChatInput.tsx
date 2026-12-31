import { useLayoutEffect, type RefObject } from "react"
import { SendHorizontal } from "lucide-react"
import { MAX_MESSAGE_LENGTH } from "@/lib/chatbot/types"

interface ChatInputProps {
  value: string
  busy: boolean
  inputRef: RefObject<HTMLTextAreaElement | null>
  onChange: (value: string) => void
  onSend: () => void
}

export function ChatInput({ value, busy, inputRef, onChange, onSend }: ChatInputProps) {
  const canSend = !busy && value.trim().length > 0

  useLayoutEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = "auto"
    el.style.height = `${Math.min(el.scrollHeight + 2, 120)}px`
  }, [value, inputRef])

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (canSend) onSend()
      }}
      className="border-t border-zinc-800 px-3 pb-[max(0.625rem,env(safe-area-inset-bottom))] pt-3"
    >
      <div className="flex items-end gap-2">
        <textarea
          ref={inputRef}
          value={value}
          rows={1}
          maxLength={MAX_MESSAGE_LENGTH}
          aria-label="Your question"
          placeholder="Ask about a course"
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            // isComposing: Enter can confirm a word while typing with some keyboards.
            if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return
            e.preventDefault()
            if (canSend) onSend()
          }}
          className="min-h-11 flex-1 resize-none rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-base text-white placeholder:text-zinc-500 focus:border-[#9ACD32] focus:outline-none sm:text-sm"
        />
        <button
          type="submit"
          disabled={!canSend}
          aria-label="Send question"
          className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-[#9ACD32] text-[#0A0E04] transition-colors hover:bg-[#a6d93f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9ACD32] disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-500"
        >
          <SendHorizontal className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
      <p className="mt-2 text-center text-xs text-zinc-500">AI can make mistakes. Do not share private information.</p>
    </form>
  )
}
