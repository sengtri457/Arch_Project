import { cn } from "@/lib/utils"

/** `open` pages need no finished chapter. */
export const PLAY_PAGES: { href: string; label: string; text: string; open?: boolean }[] = [
  { href: "/skill-tree", label: "Skill Tree", text: "See how your courses connect and collect files from finished chapters.", open: true },
  { href: "/arcade", label: "Hotkey Arcade", text: "Name shortcuts against the clock. Pass a drill each day for XP." },
  { href: "/jams", label: "Render Jams", text: "One brief, 48 hours. Submit a render, then vote for a favorite.", open: true },
  { href: "/quest", label: "Portfolio Quest", text: "Build a public portfolio and share the badges you earn." },
]

export const cardClass = "rounded-2xl border border-zinc-800 bg-zinc-950/60"
export const inputClass =
  "w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-[#9ACD32] focus:outline-none"
const buttonBase =
  "inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold transition duration-200 active:translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9ACD32] disabled:cursor-not-allowed disabled:opacity-50"
export const primaryButton = cn(buttonBase, "bg-[#9ACD32] text-[#0A0E04] hover:bg-[#a6d93f]")
export const secondaryButton = cn(buttonBase, "border border-zinc-700 text-zinc-200 hover:border-zinc-500 hover:text-white")
