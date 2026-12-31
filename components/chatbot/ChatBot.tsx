import Image from "next/image"
import full from "@/components/chatbot/bot-full.webp"
import head from "@/components/chatbot/bot-head.webp"
import "@/components/chatbot/chat.css"

interface ChatBotProps {
  part?: "full" | "head"
  size: number
  className?: string
}

/** The chat robot. Decoration only: the text beside it carries the meaning. */
export function ChatBot({ part = "full", size, className }: ChatBotProps) {
  return <Image src={part === "full" ? full : head} alt="" width={size} height={size} draggable={false} className={className} />
}
