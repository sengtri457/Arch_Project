"use client"

import { useState, type CSSProperties, type MouseEvent, type ReactNode } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  BarChart3,
  BookOpen,
  ChevronsLeft,
  ChevronsRight,
  DollarSign,
  FileText,
  FolderGit,
  Gift,
  Globe,
  Layers,
  LayoutDashboard,
  Images,
  Keyboard,
  Lock,
  LogOut,
  Mail,
  Menu,
  Play,
  Quote,
  Sparkles,
  Trophy,
  UserCog,
  Users,
  X,
  type LucideIcon,
} from "lucide-react"
import { useAuth } from "@/components/auth-provider"
import { cn } from "@/lib/utils"

export type AdminTab =
  | "overview" | "crm" | "courses" | "modules" | "projects" | "submissions" | "inquiries" | "analytics" | "plans"
  | "promos" | "testimonials" | "users" | "manual_access" | "student-showcase" | "media" | "payments" | "traffic"
  | "loot" | "jams" | "arcade" | "portfolios"

const GROUPS: { title: string; items: { tab: AdminTab; label: string; icon: LucideIcon }[] }[] = [
  {
    title: "Monitoring",
    items: [
      { tab: "overview", label: "Overview", icon: LayoutDashboard },
      { tab: "analytics", label: "Syllabus analytics", icon: BarChart3 },
      { tab: "traffic", label: "Website traffic", icon: Globe },
    ],
  },
  {
    title: "Courses and students",
    items: [
      { tab: "courses", label: "Courses", icon: BookOpen },
      { tab: "modules", label: "Modules", icon: Layers },
      { tab: "submissions", label: "Submissions", icon: FileText },
      { tab: "crm", label: "Student CRM", icon: Users },
      { tab: "loot", label: "Asset loot", icon: Gift },
      { tab: "jams", label: "Render jams", icon: Trophy },
      { tab: "arcade", label: "Hotkey Arcade", icon: Keyboard },
      { tab: "portfolios", label: "Portfolio Quest", icon: Images },
    ],
  },
  {
    title: "Website content",
    items: [
      { tab: "projects", label: "Projects", icon: FolderGit },
      { tab: "student-showcase", label: "Student showcase", icon: Sparkles },
      { tab: "media", label: "YouTube videos", icon: Play },
      { tab: "testimonials", label: "Testimonials", icon: Quote },
    ],
  },
  {
    title: "Business",
    items: [
      { tab: "payments", label: "Accounting", icon: DollarSign },
      { tab: "inquiries", label: "Inquiries", icon: Mail },
      { tab: "users", label: "Users", icon: UserCog },
      { tab: "manual_access", label: "Manual access", icon: Lock },
    ],
  },
]

const itemClass =
  "flex min-h-10 w-full cursor-pointer items-center gap-3 rounded-[6px] px-3 text-sm font-medium transition-colors duration-200 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#9ACD32]"
const iconButtonClass =
  "flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-[6px] text-zinc-300 transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#9ACD32]"

interface AdminShellProps {
  active: AdminTab
  /** Switches the tab in place. Without it, the menu opens /admin at that tab. */
  onSelect?: (tab: AdminTab) => void
  /** Number shown beside a menu item. Zero is hidden. */
  counts?: Partial<Record<AdminTab, number>>
  /** Narrow column for forms. */
  narrow?: boolean
  children: ReactNode
}

/** Frame of every admin page: menu on the left, content on the right. */
export function AdminShell({ active, onSelect, counts, narrow = false, children }: AdminShellProps) {
  const { profile, signOut } = useAuth()
  const router = useRouter()
  const [collapsed, setCollapsed] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)

  const handleSelect = (event: MouseEvent, tab: AdminTab) => {
    setMenuOpen(false)
    if (!onSelect || event.metaKey || event.ctrlKey || event.shiftKey) return
    event.preventDefault()
    onSelect(tab)
  }
  const handleSignOut = async () => {
    await signOut()
    router.push("/")
  }
  const hideLabel = collapsed && "lg:sr-only"

  return (
    // The radius variable gives the shared buttons and inputs the same corners as the cards.
    <div className="min-h-screen bg-[#060010] text-white lg:flex" style={{ "--radius": "8px" } as CSSProperties}>
      <aside
        className={cn(
          "sticky top-0 z-30 flex shrink-0 flex-col border-b border-white/10 bg-[#090612] lg:h-screen lg:border-b-0 lg:border-r",
          collapsed ? "lg:w-[4.5rem]" : "lg:w-60"
        )}
      >
        <div className={cn("flex items-center justify-between gap-2 px-3 py-2 lg:pt-5", collapsed && "lg:flex-col")}>
          <Link
            href="/"
            aria-label="ArchTipsBox home"
            className="rounded-[6px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9ACD32]"
          >
            <img src="/projects/Tipsbox%20logo%20png.png" alt="" className={cn("h-12 w-auto object-contain", !collapsed && "lg:h-14")} />
          </Link>
          <button
            type="button"
            className={cn(iconButtonClass, "max-lg:hidden")}
            aria-label={collapsed ? "Show menu names" : "Hide menu names"}
            onClick={() => setCollapsed(!collapsed)}
          >
            {collapsed ? <ChevronsRight className="size-5" aria-hidden="true" /> : <ChevronsLeft className="size-5" aria-hidden="true" />}
          </button>
          <button
            type="button"
            className={cn(iconButtonClass, "lg:hidden")}
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            aria-expanded={menuOpen}
            aria-controls="admin-menu"
            onClick={() => setMenuOpen(!menuOpen)}
          >
            {menuOpen ? <X className="size-5" aria-hidden="true" /> : <Menu className="size-5" aria-hidden="true" />}
          </button>
        </div>

        <div
          id="admin-menu"
          className={cn(
            "relative min-h-0 flex-1 flex-col overflow-y-auto px-3 pb-4 [scrollbar-color:rgba(255,255,255,0.15)_transparent] [scrollbar-width:thin] max-lg:max-h-[calc(100dvh-4.5rem)] lg:flex",
            menuOpen ? "flex" : "hidden"
          )}
        >
          <nav aria-label="Admin" className="space-y-5 pt-2">
            {GROUPS.map((group) => (
              <div key={group.title}>
                <p className={cn("mb-1 px-3 text-xs text-zinc-400", hideLabel)}>{group.title}</p>
                {group.items.map(({ tab, label, icon: Icon }) => {
                  const current = tab === active
                  const count = counts?.[tab] ?? 0
                  return (
                    <Link
                      key={tab}
                      href={`/admin?tab=${tab}`}
                      title={collapsed ? label : undefined}
                      aria-current={current ? "page" : undefined}
                      onClick={(event) => handleSelect(event, tab)}
                      className={cn(
                        itemClass,
                        collapsed && "lg:justify-center lg:px-0",
                        current ? "bg-white/[0.07] text-white" : "text-zinc-400 hover:bg-white/[0.04] hover:text-white"
                      )}
                    >
                      <Icon className={cn("size-[18px] shrink-0", current && "text-[#9ACD32]")} aria-hidden="true" />
                      <span className={cn(hideLabel)}>{label}</span>
                      {count > 0 && (
                        <span className={cn("ml-auto rounded-full bg-white/10 px-2 py-0.5 text-xs tabular-nums text-zinc-200", hideLabel)}>
                          {count}
                        </span>
                      )}
                    </Link>
                  )
                })}
              </div>
            ))}
          </nav>

          <div className="mt-auto pt-6">
            <div className="border-t border-white/10 pt-3">
              <div className={cn("px-3 pb-2", hideLabel)}>
                <p className="truncate text-sm font-medium text-white">{profile?.full_name || "Admin"}</p>
                <p className="text-xs text-zinc-400">Admin</p>
              </div>
              <button
                type="button"
                title={collapsed ? "Sign out" : undefined}
                onClick={() => void handleSignOut()}
                className={cn(itemClass, "text-zinc-400 hover:bg-red-500/10 hover:text-red-300", collapsed && "lg:justify-center lg:px-0")}
              >
                <LogOut className="size-[18px] shrink-0" aria-hidden="true" />
                <span className={cn(hideLabel)}>Sign out</span>
              </button>
            </div>
          </div>
        </div>
      </aside>

      <main className="min-w-0 flex-1 px-4 pb-20 pt-6 sm:px-6 lg:px-8 lg:pt-8">
        <div className={cn("mx-auto", narrow ? "max-w-5xl" : "max-w-[1600px]")}>{children}</div>
      </main>
    </div>
  )
}
