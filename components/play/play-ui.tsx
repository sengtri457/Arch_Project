"use client"

import type { ReactNode } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { Lock } from "lucide-react"
import { Navigation } from "@/components/navigation"
import { Footer } from "@/components/footer"
import { MotionPreferences } from "@/components/reveal"
import { cn } from "@/lib/utils"
import { PLAY_PAGES } from "./play-config"
import { PlayGate } from "./play-gate"
import { usePlayAccess } from "./use-play-access"
import "./play.css"

interface PlayPageProps {
  title: string
  intro: string
  /** Set for pages that stay open before the student finishes a chapter. */
  alwaysOpen?: boolean
  children: ReactNode
}

export function PlayPage({ title, intro, alwaysOpen = false, children }: PlayPageProps) {
  const pathname = usePathname()
  const { unlocked, isLoading } = usePlayAccess()
  return (
    <main className="flex min-h-screen flex-col bg-[#060010] text-white">
      <Navigation />
      <div className="container mx-auto w-full max-w-6xl flex-1 px-4 pb-20 pt-28 sm:px-6 md:pt-36">
        <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">{title}</h1>
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-zinc-300">{intro}</p>
        <nav aria-label="Play sections" className="mb-10 mt-8 horizontal-scroll flex gap-2 overflow-x-auto overflow-y-hidden border-b border-zinc-800">
          {PLAY_PAGES.map((page) => {
            const active = pathname === page.href || pathname.startsWith(`${page.href}/`)
            return (
              <Link
                key={page.href}
                href={page.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative whitespace-nowrap px-3 py-3 text-sm font-medium transition-colors after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:origin-left after:bg-[#9ACD32] after:transition-transform after:duration-300 motion-reduce:after:transition-none",
                  active ? "text-[#9ACD32]" : "text-zinc-400 after:scale-x-0 hover:text-white hover:after:scale-x-100"
                )}
              >
                {page.label}
                {!unlocked && !isLoading && !page.open && (
                  <>
                    <Lock className="ml-1.5 inline h-3.5 w-3.5" aria-hidden="true" />
                    <span className="sr-only"> (locked)</span>
                  </>
                )}
              </Link>
            )
          })}
        </nav>
        <MotionPreferences>{alwaysOpen ? children : <PlayGate>{children}</PlayGate>}</MotionPreferences>
      </div>
      <Footer />
    </main>
  )
}

export function Notice({ children, tone = "info" }: { children: ReactNode; tone?: "info" | "error" | "success" }) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "rounded-xl border px-4 py-3 text-sm leading-relaxed",
        tone === "error" && "border-red-500/40 bg-red-500/10 text-red-200",
        tone === "success" && "border-[#9ACD32]/40 bg-[#9ACD32]/10 text-[#e7f8c3]",
        tone === "info" && "border-zinc-800 bg-zinc-950/60 text-zinc-300"
      )}
    >
      {children}
    </div>
  )
}

export function SignInNotice({ children }: { children: ReactNode }) {
  return (
    <Notice>
      {children}{" "}
      <Link href="/login" className="font-semibold text-[#9ACD32] underline underline-offset-4">
        Sign in
      </Link>
    </Notice>
  )
}

export function LoadingBlock({ className }: { className?: string }) {
  return <div aria-label="Loading" role="status" className={cn("h-48 animate-pulse rounded-2xl bg-zinc-900/60", className)} />
}
