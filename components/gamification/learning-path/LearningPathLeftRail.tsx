"use client"

import Link from "next/link"
import {
  BookOpen,
  Compass,
  GraduationCap,
  LayoutDashboard,
  User,
} from "lucide-react"
import { getMediaUrl } from "@/lib/utils"

interface NavItem {
  id: string
  label: string
  href: string
  icon: typeof Compass
  active?: boolean
}

export interface LearningPathLeftRailProps {
  slug: string
  isAuthenticated: boolean
  isAdmin: boolean
  displayName: string
  avatarUrl?: string | null
}

function buildNavItems(
  slug: string,
  isAuthenticated: boolean,
  isAdmin: boolean
): NavItem[] {
  return [
    {
      id: "learn",
      label: "Learn",
      href: "#learning-path-top",
      icon: Compass,
      active: true,
    },
    {
      id: "course",
      label: "Course",
      href: `/courses/${slug}`,
      icon: BookOpen,
    },
    {
      id: "dashboard",
      label: isAdmin ? "Admin" : "Dashboard",
      href: isAdmin ? "/admin" : isAuthenticated ? "/dashboard" : "/login?next=/dashboard",
      icon: LayoutDashboard,
    },
    {
      id: "courses",
      label: "Catalog",
      href: "/courses",
      icon: GraduationCap,
    },
    {
      id: "account",
      label: isAuthenticated ? "Account" : "Sign In",
      href: isAuthenticated ? "/account" : `/login?next=/courses/${slug}/modules`,
      icon: User,
    },
  ]
}

export function LearningPathLeftRail({
  slug,
  isAuthenticated,
  isAdmin,
  displayName,
  avatarUrl,
}: LearningPathLeftRailProps) {
  const items = buildNavItems(slug, isAuthenticated, isAdmin)
  const initial = (displayName || "G").trim().charAt(0).toUpperCase() || "G"

  return (
    <aside
      aria-label="Course navigation"
      className="hidden lg:flex flex-col justify-between w-[232px] shrink-0 sticky top-0 h-screen border-r border-zinc-800/80 bg-[#090612] px-4 py-6 z-20"
    >
      <div className="space-y-8">
        <Link
          href="/"
          className="flex items-center gap-2 px-2 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9ACD32] focus-visible:ring-offset-2 focus-visible:ring-offset-[#090612]"
          aria-label="ArchTipsBox Home"
        >
          <img
            src={getMediaUrl("/projects/Tipsbox logo png.png")}
            alt="ArchTipsBox"
            className="h-11 w-auto object-contain"
          />
        </Link>

        <nav className="flex flex-col gap-1.5" aria-label="Learning path links">
          {items.map((item) => {
            const Icon = item.icon
            return (
              <Link
                key={item.id}
                href={item.href}
                aria-current={item.active ? "page" : undefined}
                className={`flex items-center gap-3.5 min-h-[46px] px-3.5 py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider border transition-colors duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9ACD32] focus-visible:ring-offset-2 focus-visible:ring-offset-[#090612] ${
                  item.active
                    ? "bg-[#9ACD32]/12 border-[#9ACD32]/45 text-[#9ACD32]"
                    : "border-transparent text-zinc-300 hover:bg-zinc-900/90 hover:border-zinc-800 hover:text-white"
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            )
          })}
        </nav>
      </div>

      <div className="border-t border-zinc-800/80 pt-4 space-y-3">
        <div className="flex items-center gap-3 px-2">
          {avatarUrl ? (
            <img
              src={avatarUrl}
              alt={displayName}
              className="w-9 h-9 rounded-full object-cover border border-[#9ACD32]/60 shrink-0"
            />
          ) : (
            <div
              className="w-9 h-9 rounded-full bg-zinc-900 border border-zinc-700 flex items-center justify-center text-xs font-bold text-[#9ACD32] shrink-0"
              aria-hidden="true"
            >
              {initial}
            </div>
          )}
          <div className="min-w-0">
            <p className="text-xs font-semibold text-white truncate">
              {isAuthenticated ? displayName : "Guest Preview"}
            </p>
            <p className="text-[11px] text-zinc-400 truncate">
              {isAuthenticated ? (isAdmin ? "Studio Admin" : "ArchViz Student") : "Sign in to save XP"}
            </p>
          </div>
        </div>

        <Link
          href={isAuthenticated ? `/courses/${slug}` : `/login?next=/courses/${slug}/modules`}
          className="flex items-center justify-center w-full min-h-[40px] px-3 py-2 rounded-xl text-[11px] font-bold uppercase tracking-wider border border-zinc-700 bg-zinc-900/70 text-zinc-200 hover:bg-zinc-800 hover:text-white transition-colors duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9ACD32] focus-visible:ring-offset-2 focus-visible:ring-offset-[#090612]"
        >
          {isAuthenticated ? "Back to Course" : "Sign In"}
        </Link>
      </div>
    </aside>
  )
}

export function LearningPathMobileBottomNav({
  slug,
  isAuthenticated,
  isAdmin,
}: Pick<LearningPathLeftRailProps, "slug" | "isAuthenticated" | "isAdmin">) {
  const items = buildNavItems(slug, isAuthenticated, isAdmin)

  return (
    <nav
      aria-label="Mobile course navigation"
      className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-zinc-800/90 bg-[#090612]/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
    >
      <div className="grid grid-cols-5">
        {items.map((item) => {
          const Icon = item.icon
          return (
            <Link
              key={item.id}
              href={item.href}
              aria-current={item.active ? "page" : undefined}
              className={`flex flex-col items-center justify-center gap-1 min-h-[58px] px-1 text-[10px] font-semibold uppercase tracking-wide transition-colors duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#9ACD32] ${
                item.active ? "text-[#9ACD32]" : "text-zinc-400 hover:text-white"
              }`}
            >
              <Icon className="w-5 h-5 shrink-0" aria-hidden="true" />
              <span className="truncate max-w-full">{item.label}</span>
            </Link>
          )
        })}
      </div>
    </nav>
  )
}
