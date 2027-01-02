import type { ReactNode } from "react"
import { AlertCircle, CheckCircle2 } from "lucide-react"
import { cn } from "@/lib/utils"

export type Feedback = { kind: "ok" | "error"; text: string } | null

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9ACD32]"
const buttonBase = cn(
  "inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-[6px] px-5 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50",
  FOCUS
)
export const primaryClass = cn(buttonBase, "bg-[#9ACD32] text-[#0A0E04] hover:bg-[#a6d93f]")
export const outlineClass = cn(buttonBase, "border border-white/20 text-white hover:border-white/40")
export const dangerClass = cn(buttonBase, "border border-red-400/40 text-red-300 hover:border-red-400/80 hover:bg-red-500/10")

/** One settings block: title and explanation on the left, controls on the right. */
export function SettingsSection({ id, title, text, children }: { id: string; title: string; text: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="grid scroll-mt-6 gap-5 py-8 md:grid-cols-[15rem_minmax(0,1fr)] md:gap-10">
      <div>
        <h2 id={`${id}-title`} className="font-semibold text-white">{title}</h2>
        <p className="mt-1 text-sm leading-relaxed text-zinc-400">{text}</p>
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  )
}

/** Result of the last action, shown beside the control that caused it. */
export function FeedbackText({ feedback }: { feedback: Feedback }) {
  return (
    <div role="status" aria-live="polite">
      {feedback && (
        <p
          className={cn(
            "mt-3 flex items-start gap-2 text-sm duration-200 animate-in fade-in motion-reduce:animate-none",
            feedback.kind === "ok" ? "text-[#9ACD32]" : "text-red-300"
          )}
        >
          {feedback.kind === "ok" ? (
            <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          ) : (
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          )}
          {feedback.text}
        </p>
      )}
    </div>
  )
}
