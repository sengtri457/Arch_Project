"use client"

import type { CSSProperties } from "react"
import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { motion } from "framer-motion"
import { ArrowRight, Check, Download, Gift, Lock } from "lucide-react"
import { useAuth } from "@/components/auth-provider"
import { fetchJson } from "@/lib/fetch-json"
import {
  buildSkillTree,
  type SkillTreeCourse,
  type SkillTreeLoot,
  type SkillTreeNode,
} from "@/lib/gamification/skill-tree"
import { queryKeys } from "@/lib/react-query/query-keys"
import { cn } from "@/lib/utils"
import { cardClass } from "./play-config"
import { LoadingBlock, Notice, SignInNotice } from "./play-ui"

function useSkillTree(courseId?: string) {
  const { user, loading } = useAuth()
  return useQuery({
    queryKey: queryKeys.play.skillTree(user?.id ?? "none", courseId),
    queryFn: () =>
      fetchJson<{ courses: SkillTreeCourse[] }>(`/api/skill-tree${courseId ? `?courseId=${courseId}` : ""}`),
    enabled: !loading,
  })
}

function LootItem({ loot, chapter }: { loot: SkillTreeLoot; chapter: string }) {
  const body = (
    <>
      <span
        className={cn(
          "flex h-10 w-10 shrink-0 items-center justify-center rounded-lg",
          loot.unlocked ? "bg-[#9ACD32] text-[#0A0E04]" : "bg-zinc-900 text-zinc-400"
        )}
      >
        {loot.unlocked ? (
          <Download className="h-5 w-5 transition-transform duration-300 group-hover/loot:translate-y-0.5" aria-hidden="true" />
        ) : (
          <Lock className="h-4 w-4" aria-hidden="true" />
        )}
      </span>
      <span className="min-w-0">
        <span className={cn("block text-sm font-semibold", loot.unlocked ? "text-white" : "text-zinc-300")}>{loot.title}</span>
        {loot.description && <span className="block text-xs text-zinc-400">{loot.description}</span>}
        <span className={cn("mt-0.5 block text-xs", loot.unlocked ? "font-semibold text-[#9ACD32]" : "text-zinc-400")}>
          {loot.unlocked ? "Download" : `Finish ${chapter} to unlock`}
        </span>
      </span>
    </>
  )
  const className = "flex items-center gap-3 rounded-xl border px-3 py-3"
  return loot.unlocked ? (
    <a
      href={`/api/loot/${loot.lootId}`}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(className, "play-shine group/loot border-[#9ACD32]/50 bg-[#9ACD32]/10 transition-colors hover:border-[#9ACD32]")}
    >
      {body}
    </a>
  ) : (
    <div className={cn(className, "border-dashed border-zinc-700")}>{body}</div>
  )
}

/** Drawn like a plan: a dashed outline is a course the student cannot enter yet, a solid one is open. */
function CourseNode({ course, delay }: { course: SkillTreeCourse; delay: number }) {
  const open = course.hasAccess && !course.prerequisiteLocked
  const done = course.modules.filter((m) => m.completed).length
  const next = open ? course.modules.find((m) => m.unlocked && !m.completed) : undefined
  const status = course.completed
    ? "Completed"
    : course.prerequisiteLocked
      ? "Finish the course before it"
      : course.hasAccess
        ? "In progress"
        : "Not enrolled"
  const href = course.hasAccess ? `/courses/${course.slug}/modules` : `/courses/${course.slug}`
  return (
    <article
      className={cn(
        cardClass,
        "play-rise relative w-full p-5 sm:p-6",
        course.completed ? "border-[#9ACD32]" : open ? "border-zinc-500" : "border-dashed border-zinc-700"
      )}
      style={{ "--d": `${delay}ms` } as CSSProperties}
    >
      <div className="flex items-start justify-between gap-3">
        <h2 className={cn("min-w-0 text-xl font-bold", !open && !course.completed && "text-zinc-300")}>
          <Link href={href} className="transition-colors hover:text-[#9ACD32]">
            {course.title}
          </Link>
        </h2>
        <span
          className={cn(
            "flex max-w-[50%] shrink-0 items-center gap-1.5 pt-1.5 text-right text-xs font-semibold",
            open || course.completed ? "text-[#9ACD32]" : "text-zinc-400"
          )}
        >
          {course.completed ? (
            <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          ) : (
            course.prerequisiteLocked && <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          )}
          {status}
        </span>
      </div>
      {open && course.modules.length > 0 && (
        <div className="mt-4 flex items-center gap-3 text-xs text-zinc-300">
          <div
            role="progressbar"
            aria-label={`${course.title} progress`}
            aria-valuenow={done}
            aria-valuemin={0}
            aria-valuemax={course.modules.length}
            className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-800"
          >
            <motion.div
              className="h-full origin-left rounded-full bg-[#9ACD32]"
              initial={{ scaleX: 0 }}
              animate={{ scaleX: done / course.modules.length }}
              transition={{ duration: 0.9, delay: delay / 1000 + 0.3, ease: [0.22, 1, 0.36, 1] }}
            />
          </div>
          <span className="shrink-0">
            {done} of {course.modules.length} chapters
          </span>
        </div>
      )}
      {course.modules.length === 0 ? (
        <p className="mt-3 text-sm text-zinc-400">Chapters are coming soon.</p>
      ) : (
        <ol className="mt-5">
          {course.modules.map((mod, i) => (
            <li key={mod.moduleId} className="relative flex items-start gap-4 pb-5 text-sm last:pb-0">
              {i < course.modules.length - 1 && (
                <span
                  aria-hidden="true"
                  className={cn("play-grow-y absolute bottom-0 left-[15px] top-8 w-0.5", mod.completed ? "bg-[#9ACD32]" : "bg-zinc-800")}
                  style={{ "--d": `${delay + 400 + i * 180}ms` } as CSSProperties}
                />
              )}
              <span
                className={cn(
                  "relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 text-xs font-bold",
                  mod.completed
                    ? "border-[#9ACD32] bg-[#9ACD32] text-[#0A0E04]"
                    : mod.unlocked
                      ? "border-[#9ACD32] text-[#9ACD32]"
                      : "border-zinc-700 text-zinc-400",
                  mod === next && "play-here"
                )}
              >
                {mod.completed ? <Check className="h-4 w-4" aria-hidden="true" /> : mod.orderIndex}
              </span>
              <div className="min-w-0 flex-1 pt-1.5">
                <div className={cn("flex flex-wrap items-center justify-between gap-x-4 gap-y-1 font-medium", mod.unlocked || mod.completed ? "text-white" : "text-zinc-400")}>
                  <span>
                    {mod.title}
                    <span className="sr-only">{mod.completed ? " (completed)" : mod.unlocked ? " (open)" : " (locked)"}</span>
                  </span>
                  {mod === next && (
                    <Link href={href} className="group/next inline-flex items-center gap-1.5 font-semibold text-[#9ACD32]">
                      Continue
                      <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover/next:translate-x-1" aria-hidden="true" />
                    </Link>
                  )}
                </div>
                {mod.loot.length > 0 && (
                  <div className="mt-3 grid gap-2">
                    {mod.loot.map((l) => (
                      <LootItem key={l.lootId} loot={l} chapter="this chapter" />
                    ))}
                  </div>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
    </article>
  )
}

function Branch({ node, depth = 0 }: { node: SkillTreeNode; depth?: number }) {
  const children = node.children
  // Two or three courses sit side by side under their parent. Anything else hangs from a rail on the left.
  const spread = depth === 0 && (children.length === 2 || children.length === 3)
  const line = node.completed ? "bg-[#9ACD32]" : "bg-zinc-500"
  const start = depth * 500
  const at = (ms: number) => ({ "--d": `${start + ms}ms` }) as CSSProperties
  return (
    <div className="min-w-0">
      <CourseNode course={node} delay={start} />
      {children.length > 0 && (
        <>
          {spread && <span aria-hidden="true" className={cn("play-grow-y mx-auto hidden h-8 w-0.5 lg:block", line)} style={at(350)} />}
          <ul
            aria-label={`Courses opened by ${node.title}`}
            className={cn("grid", spread && (children.length === 2 ? "lg:-mx-3 lg:grid-cols-2" : "lg:-mx-3 lg:grid-cols-3"))}
          >
            {children.map((child, i) => {
              const last = i === children.length - 1
              return (
                <li key={child.courseId} className={cn("relative pl-10 pt-6", spread && "lg:px-3 lg:pt-8")}>
                  {/* Rail for phones and deeper levels */}
                  <span
                    aria-hidden="true"
                    className={cn("play-grow-y absolute left-5 top-0 w-0.5", last ? "h-14" : "h-full", line, spread && "lg:hidden")}
                    style={at(350 + i * 150)}
                  />
                  <span
                    aria-hidden="true"
                    className={cn("play-grow-x absolute left-5 top-14 h-0.5 w-5 origin-left", line, spread && "lg:hidden")}
                    style={at(600 + i * 150)}
                  />
                  {/* Crossbar and drop for wide screens */}
                  {spread && (
                    <>
                      <span
                        aria-hidden="true"
                        className={cn(
                          "play-grow-x absolute top-0 hidden h-0.5 lg:block",
                          line,
                          i === 0 ? "left-1/2 right-0 origin-right" : last ? "left-0 right-1/2 origin-left" : "inset-x-0"
                        )}
                        style={at(650)}
                      />
                      <span aria-hidden="true" className={cn("play-grow-y absolute left-1/2 top-0 hidden h-8 w-0.5 lg:block", line)} style={at(950)} />
                    </>
                  )}
                  <Branch node={child} depth={depth + 1} />
                </li>
              )
            })}
          </ul>
        </>
      )}
    </div>
  )
}

export function SkillTree() {
  const { user } = useAuth()
  const { data, isLoading, error } = useSkillTree()
  if (error) return <Notice tone="error">{error.message}</Notice>
  if (isLoading || !data) return <LoadingBlock className="h-96" />
  if (data.courses.length === 0) return <Notice>No courses are published yet.</Notice>

  const roots = buildSkillTree(data.courses)
  // Real branches first, then single courses in a grid.
  const trees = roots.filter((r) => r.children.length > 0)
  const singles = roots.filter((r) => r.children.length === 0)
  return (
    <div className="grid gap-10">
      {!user && <SignInNotice>This is a preview. Your progress and files show up after you sign in.</SignInNotice>}
      {trees.length > 0 && (
        <ul className="grid gap-10">
          {trees.map((node) => (
            <li key={node.courseId}>
              <Branch node={node} />
            </li>
          ))}
        </ul>
      )}
      {singles.length > 0 && (
        <ul className="grid items-start gap-6 lg:grid-cols-2">
          {singles.map((node) => (
            <li key={node.courseId}>
              <Branch node={node} />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** Files for one course, shown under its learning path. Renders nothing when there are none. */
export function LootVault({ courseId }: { courseId: string }) {
  const { data } = useSkillTree(courseId)
  const chapters = (data?.courses[0]?.modules ?? []).filter((m) => m.loot.length > 0)
  if (chapters.length === 0) return null
  return (
    <section aria-labelledby="loot-title" className={cn(cardClass, "mb-24 p-5 sm:p-6")}>
      <h2 id="loot-title" className="flex items-center gap-2 text-lg font-bold text-white">
        <Gift className="h-5 w-5 text-[#9ACD32]" aria-hidden="true" />
        Asset loot
      </h2>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {chapters.flatMap((m) => m.loot.map((l) => <LootItem key={l.lootId} loot={l} chapter={m.title} />))}
      </div>
    </section>
  )
}
