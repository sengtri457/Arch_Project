"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { ArrowRight, ChevronLeft, ChevronRight, Layers, Sparkles, X } from "lucide-react"
import { getShowcaseAllImages, type CourseShowcaseProject } from "@/lib/courses/showcase"
import { getMediaUrl } from "@/lib/utils"

export interface CourseShowcaseLightboxProps {
  projects: CourseShowcaseProject[]
  initialProjectIndex: number | null
  onClose: () => void
  ctaHref?: string
  ctaLabel?: string
}

function LightboxBody({
  projects,
  initialProjectIndex,
  onClose,
  ctaHref,
  ctaLabel,
}: {
  projects: CourseShowcaseProject[]
  initialProjectIndex: number
  onClose: () => void
  ctaHref?: string
  ctaLabel?: string
}) {
  const safeInitial = Math.max(0, Math.min(projects.length - 1, initialProjectIndex))
  const [projectIndex, setProjectIndex] = useState(safeInitial)
  const [imageIndex, setImageIndex] = useState(0)
  const closeButtonRef = useRef<HTMLButtonElement>(null)

  const activeProject = projects[projectIndex]
  const allImages = useMemo(() => getShowcaseAllImages(activeProject), [activeProject])
  const safeImageIndex = allImages.length > 0 ? imageIndex % allImages.length : 0
  const currentImage = allImages[safeImageIndex] || activeProject.cover_image

  useEffect(() => {
    const previousOverflow = document.body.style.overflow
    const previousFocus = document.activeElement as HTMLElement | null
    document.body.style.overflow = "hidden"
    closeButtonRef.current?.focus()

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose()
      } else if (event.key === "ArrowRight" && allImages.length > 1) {
        setImageIndex((prev) => (prev + 1) % allImages.length)
      } else if (event.key === "ArrowLeft" && allImages.length > 1) {
        setImageIndex((prev) => (prev - 1 + allImages.length) % allImages.length)
      }
    }

    document.addEventListener("keydown", handleKeyDown)
    return () => {
      document.removeEventListener("keydown", handleKeyDown)
      document.body.style.overflow = previousOverflow
      previousFocus?.focus?.()
    }
  }, [allImages.length, onClose])

  const handleSelectProject = (idx: number) => {
    setProjectIndex(idx)
    setImageIndex(0)
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={activeProject.title}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/85 backdrop-blur-md"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="relative w-full max-w-6xl max-h-[92vh] overflow-y-auto rounded-2xl border border-zinc-800 bg-[#0A0812] shadow-2xl">
        <div className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-zinc-800/80 bg-[#0A0812]/95 backdrop-blur-md px-4 sm:px-6 py-3">
          <div className="flex items-center gap-2 overflow-x-auto horizontal-scroll min-w-0">
            {projects.length > 1 ? (
              projects.map((proj, idx) => (
                <button
                  key={proj.id}
                  type="button"
                  onClick={() => handleSelectProject(idx)}
                  className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9ACD32] ${
                    idx === projectIndex
                      ? "bg-[#9ACD32]/15 text-[#9ACD32] border-[#9ACD32]/50"
                      : "bg-zinc-900/70 text-zinc-400 border-zinc-800 hover:text-white hover:border-zinc-700"
                  }`}
                >
                  {String(idx + 1).padStart(2, "0")} · {proj.title}
                </button>
              ))
            ) : (
              <span className="text-xs font-mono uppercase tracking-wider text-zinc-400 truncate">
                Course Outcome Showcase
              </span>
            )}
          </div>

          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close showcase preview"
            className="inline-flex items-center justify-center w-11 h-11 rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-300 hover:text-white hover:bg-zinc-800 shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9ACD32]"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12">
          <div className="lg:col-span-8 p-4 sm:p-6 space-y-4">
            <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-zinc-800 bg-black">
              <img
                src={getMediaUrl(currentImage)}
                alt={`${activeProject.title} render ${safeImageIndex + 1}`}
                className="w-full h-full object-contain bg-black"
              />

              {allImages.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setImageIndex((prev) => (prev - 1 + allImages.length) % allImages.length)
                    }
                    aria-label="Previous image"
                    className="absolute left-3 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-11 h-11 rounded-full bg-black/75 border border-zinc-700 text-white hover:bg-[#9ACD32] hover:text-black hover:border-[#9ACD32] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9ACD32]"
                  >
                    <ChevronLeft className="w-5 h-5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setImageIndex((prev) => (prev + 1) % allImages.length)}
                    aria-label="Next image"
                    className="absolute right-3 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-11 h-11 rounded-full bg-black/75 border border-zinc-700 text-white hover:bg-[#9ACD32] hover:text-black hover:border-[#9ACD32] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9ACD32]"
                  >
                    <ChevronRight className="w-5 h-5" aria-hidden="true" />
                  </button>
                  <span className="absolute bottom-3 right-3 px-2.5 py-1 rounded-full bg-black/80 border border-zinc-700 text-[11px] font-mono text-zinc-200">
                    {safeImageIndex + 1} / {allImages.length}
                  </span>
                </>
              )}
            </div>

            {allImages.length > 1 && (
              <div className="flex gap-2.5 overflow-x-auto horizontal-scroll pb-1">
                {allImages.map((imgUrl, idx) => (
                  <button
                    key={`${activeProject.id}-thumb-${idx}`}
                    type="button"
                    onClick={() => setImageIndex(idx)}
                    aria-label={`View image ${idx + 1}`}
                    aria-current={idx === safeImageIndex ? "true" : undefined}
                    className={`relative shrink-0 w-24 aspect-video rounded-lg overflow-hidden border-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9ACD32] ${
                      idx === safeImageIndex
                        ? "border-[#9ACD32]"
                        : "border-zinc-800 hover:border-zinc-600 opacity-75 hover:opacity-100"
                    }`}
                  >
                    <img
                      src={getMediaUrl(imgUrl)}
                      alt=""
                      loading="lazy"
                      className="w-full h-full object-cover"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-zinc-800/80 p-5 sm:p-6 flex flex-col gap-5">
            <div className="space-y-2">
              <span className="inline-block text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-[#9ACD32]/15 text-[#9ACD32] border border-[#9ACD32]/40 font-mono">
                {activeProject.category}
              </span>
              <h3 className="text-xl sm:text-2xl font-bold text-white leading-tight">
                {activeProject.title}
              </h3>
            </div>

            {activeProject.scope && (
              <div className="rounded-xl border border-[#9ACD32]/30 bg-[#9ACD32]/8 p-3.5 space-y-1">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#9ACD32] font-mono flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                  Deliverables / Scope
                </p>
                <p className="text-xs text-zinc-100 font-medium leading-relaxed">
                  {activeProject.scope}
                </p>
              </div>
            )}

            <div className="space-y-1.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 font-mono">
                Project Brief
              </p>
              <p className="text-sm text-zinc-300 leading-relaxed whitespace-pre-line">
                {activeProject.description}
              </p>
            </div>

            {activeProject.skills.length > 0 && (
              <div className="space-y-2">
                <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 font-mono flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#9ACD32]" aria-hidden="true" />
                  Skills You&apos;ll Build
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {activeProject.skills.map((skill) => (
                    <span
                      key={skill}
                      className="text-[11px] font-medium px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-200"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {activeProject.software.length > 0 && (
              <div className="space-y-2">
                <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 font-mono">
                  Software Workflow
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {activeProject.software.map((sw) => (
                    <span
                      key={sw}
                      className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-[#9ACD32]/10 border border-[#9ACD32]/30 text-[#c9eb7d]"
                    >
                      {sw}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {ctaHref && ctaLabel && (
              <div className="mt-auto pt-4 border-t border-zinc-800/80">
                <Link
                  href={ctaHref}
                  onClick={onClose}
                  className="flex items-center justify-center gap-2 w-full min-h-[44px] px-4 py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider bg-[#9ACD32] text-[#0A0E04] hover:bg-[#a6d93f] transition-colors cursor-pointer"
                >
                  <span>{ctaLabel}</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

export function CourseShowcaseLightbox({
  projects,
  initialProjectIndex,
  onClose,
  ctaHref,
  ctaLabel,
}: CourseShowcaseLightboxProps) {
  if (initialProjectIndex === null || projects.length === 0) return null

  return (
    <LightboxBody
      key={initialProjectIndex}
      projects={projects}
      initialProjectIndex={initialProjectIndex}
      onClose={onClose}
      ctaHref={ctaHref}
      ctaLabel={ctaLabel}
    />
  )
}
