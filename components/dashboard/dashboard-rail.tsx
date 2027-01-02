"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { BookOpen, Gamepad2, GraduationCap, Images, LayoutDashboard, Lock, LogOut, Network, Settings } from "lucide-react"
import { usePlayAccess } from "@/components/play/use-play-access"
import { cn } from "@/lib/utils"
import { HelpBox } from "./help-box"

const LINKS = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/dashboard#my-courses", label: "My courses", icon: BookOpen },
  { href: "/courses", label: "All courses", icon: GraduationCap },
  { href: "/play", label: "Play", icon: Gamepad2 },
  { href: "/skill-tree", label: "Skill tree", icon: Network },
  { href: "/student-work", label: "Student work", icon: Images },
  { href: "/account", label: "Account settings", icon: Settings },
]

const itemClass =
  "flex min-h-11 shrink-0 cursor-pointer items-center gap-3 whitespace-nowrap rounded-[6px] px-3 text-[15px] font-medium transition-colors duration-200 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#9ACD32]"

/** Student menu for the dashboard and account pages: a side column on large screens, a scrolling row on small ones. */
export function DashboardRail({ onSignOut }: { onSignOut: () => void }) {
  const pathname = usePathname()
  const { unlocked, isLoading } = usePlayAccess()
  const playLocked = !unlocked && !isLoading

  return (
    <aside className="z-20 flex shrink-0 flex-col border-b border-white/10 bg-[#090612] lg:sticky lg:top-0 lg:h-screen lg:w-60 lg:overflow-y-auto lg:[scrollbar-color:rgba(255,255,255,0.15)_transparent] lg:[scrollbar-width:thin] lg:border-b-0 lg:border-r lg:px-4 lg:py-6">
      <Link
        href="/"
        aria-label="ArchTipsBox home"
        className="mx-4 mt-3 w-fit rounded-[6px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9ACD32] lg:mx-2 lg:mt-0"
      >
        <img src="/projects/Tipsbox%20logo%20png.png" alt="" className="h-12 w-auto object-contain lg:h-16" />
      </Link>

      <nav
        aria-label="Student menu"
        className="relative flex gap-1 overflow-x-auto px-3 py-2 [scrollbar-width:none] lg:mt-8 lg:flex-col lg:overflow-visible lg:p-0"
      >
        {LINKS.map(({ href, label, icon: Icon }) => {
          const active = href === pathname
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(itemClass, active ? "bg-white/[0.07] text-white" : "text-zinc-400 hover:bg-white/[0.04] hover:text-white")}
            >
              <Icon className={cn("size-5 shrink-0", active && "text-[#9ACD32]")} aria-hidden="true" />
              {label}
              {(href === "/play" || href === "/skill-tree") && playLocked && (
                <>
                  <Lock className="size-4 shrink-0 lg:ml-auto" aria-hidden="true" />
                  <span className="sr-only">(locked until you finish a chapter)</span>
                </>
              )}
            </Link>
          )
        })}
        <button type="button" onClick={onSignOut} className={cn(itemClass, "text-zinc-400 hover:bg-red-500/10 hover:text-red-300")}>
          <LogOut className="size-5 shrink-0" aria-hidden="true" />
          Sign out
        </button>
      </nav>

      <div className="mt-auto hidden pt-8 lg:block">
        <HelpBox />
      </div>
    </aside>
  )
}
