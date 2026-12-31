import { ChatBot } from "@/components/chatbot/ChatBot"

export function ChatLoading() {
  return (
    <div className="flex items-end gap-2" role="status" aria-live="polite" aria-atomic="true">
      <span className="sr-only">The assistant is writing an answer</span>
      <ChatBot part="head" size={40} className="chat-bot-think" />
      <span className="flex items-center gap-1.5 rounded-2xl border border-zinc-800 bg-zinc-900/70 px-4 py-3.5" aria-hidden="true">
        {[0, 150, 300].map((delay) => (
          <span
            key={delay}
            className="h-2 w-2 animate-bounce rounded-full bg-[#9ACD32] motion-reduce:animate-none"
            style={{ animationDelay: `${delay}ms` }}
          />
        ))}
      </span>
    </div>
  )
}
