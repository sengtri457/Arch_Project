"use client"

import { useState } from "react"
import { ArrowUpRight, Images, Layers, Sparkles } from "lucide-react"
import { getShowcaseAllImages, type CourseShowcaseProject } from "@/lib/courses/showcase"
import { getMediaUrl } from "@/lib/utils"
import { CourseShowcaseLightbox } from "./course-showcase-lightbox"

export interface CourseShowcaseSectionProps {
  projects: CourseShowcaseProject[]
  courseTitle: string
}

export function CourseShowcaseSection({
  projects,
  courseTitle,
}: CourseShowcaseSectionProps) {
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null)

  if (!projects || projects.length === 0) return null

  const isSingle = projects.length === 1

  return (
    <section
      id="outcomes"
      aria-labelledby="outcomes-heading"
      className="scroll-mt-24 border-b border-white/10 px-6 py-10 lg:px-10 space-y-6"
    >
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="space-y-1.5">
          <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-[#9ACD32]">
            Course Outcomes · What You&apos;ll Build
          </p>
          <h2
            id="outcomes-heading"
            className="text-2xl sm:text-3xl font-bold tracking-tight text-white"
          >
            Projects &amp; Skills You&apos;ll Build
          </h2>
          <p className="text-sm text-zinc-400 max-w-2xl">
            Finished architectural visualization work and production skills covered in {courseTitle}.
          </p>
        </div>
        <span className="text-xs font-mono text-zinc-400 shrink-0">
          {String(projects.length).padStart(2, "0")}{" "}
          {projects.length === 1 ? "Studio Project" : "Studio Projects"}
        </span>
      </div>

      {isSingle ? (
        (() => {
          const project = projects[0]
          const imageCount = getShowcaseAllImages(project).length
          return (
            <button
              type="button"
              onClick={() => setSelectedIndex(0)}
              className="group w-full text-left grid grid-cols-1 lg:grid-cols-12 rounded-2xl overflow-hidden border border-zinc-800/90 bg-zinc-950/60 hover:border-[#9ACD32]/55 transition-colors duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9ACD32] motion-reduce:transition-none"
            >
              <div className="lg:col-span-7 relative aspect-[16/10] lg:aspect-auto lg:min-h-[300px] overflow-hidden bg-black">
                <img
                  src={getMediaUrl(project.cover_image)}
                  alt={project.title}
                  loading="lazy"
                  className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105 motion-reduce:transition-none"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent"
                />
                <span className="absolute top-3 left-3 text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-zinc-950/85 border border-[#9ACD32]/40 text-[#9ACD32] font-mono backdrop-blur-sm">
                  {project.category}
                </span>
                {imageCount > 1 && (
                  <span className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 text-[11px] font-mono px-2.5 py-1 rounded-full bg-zinc-950/85 border border-zinc-700 text-zinc-200 backdrop-blur-sm">
                    <Images className="w-3.5 h-3.5 text-[#9ACD32]" aria-hidden="true" />
                    {imageCount} Images
                  </span>
                )}
              </div>

              <div className="lg:col-span-5 p-6 flex flex-col justify-between gap-5">
                <div className="space-y-3">
                  {project.scope && (
                    <p className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[#9ACD32]">
                      <Layers className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>{project.scope}</span>
                    </p>
                  )}
                  <h3 className="text-xl sm:text-2xl font-bold text-white group-hover:text-[#9ACD32] transition-colors">
                    {project.title}
                  </h3>
                  <p className="text-sm text-zinc-400 leading-relaxed line-clamp-4">
                    {project.description}
                  </p>

                  {project.skills.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {project.skills.slice(0, 4).map((skill) => (
                        <span
                          key={skill}
                          className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-200"
                        >
                          <Sparkles className="w-3 h-3 text-[#9ACD32]" aria-hidden="true" />
                          {skill}
                        </span>
                      ))}
                      {project.skills.length > 4 && (
                        <span className="text-[11px] font-mono px-2 py-1 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-400">
                          +{project.skills.length - 4}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-3 pt-4 border-t border-zinc-800/80">
                  <div className="flex flex-wrap gap-1.5 min-w-0">
                    {project.software.slice(0, 3).map((sw) => (
                      <span key={sw} className="text-[11px] font-mono text-zinc-400">
                        {sw}
                      </span>
                    ))}
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-bold uppercase tracking-wider text-[#9ACD32] shrink-0">
                    Inspect
                    <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
                  </span>
                </div>
              </div>
            </button>
          )
        })()
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {projects.map((project, idx) => {
            const imageCount = getShowcaseAllImages(project).length
            return (
              <button
                key={project.id}
                type="button"
                onClick={() => setSelectedIndex(idx)}
                className="group flex flex-col text-left rounded-2xl overflow-hidden border border-zinc-800/90 bg-zinc-950/60 hover:border-[#9ACD32]/55 transition-colors duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9ACD32] motion-reduce:transition-none"
              >
                <div className="relative aspect-[16/10] w-full overflow-hidden bg-black">
                  <img
                    src={getMediaUrl(project.cover_image)}
                    alt={project.title}
                    loading="lazy"
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105 motion-reduce:transition-none"
                  />
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent"
                  />
                  <span className="absolute top-3 left-3 text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-zinc-950/85 border border-[#9ACD32]/40 text-[#9ACD32] font-mono backdrop-blur-sm">
                    {project.category}
                  </span>
                  {imageCount > 1 && (
                    <span className="absolute bottom-3 right-3 inline-flex items-center gap-1 text-[10px] font-mono px-2.5 py-1 rounded-full bg-zinc-950/85 border border-zinc-700 text-zinc-200 backdrop-blur-sm">
                      <Images className="w-3 h-3 text-[#9ACD32]" aria-hidden="true" />
                      {imageCount} Images
                    </span>
                  )}
                </div>

                <div className="flex-1 p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-2">
                    {project.scope && (
                      <p className="text-[10px] font-mono uppercase tracking-wider text-[#9ACD32] truncate">
                        {project.scope}
                      </p>
                    )}
                    <h3 className="text-lg font-bold text-white group-hover:text-[#9ACD32] transition-colors leading-snug">
                      {project.title}
                    </h3>
                    <p className="text-xs text-zinc-400 leading-relaxed line-clamp-2">
                      {project.description}
                    </p>

                    {project.skills.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {project.skills.slice(0, 3).map((skill) => (
                          <span
                            key={skill}
                            className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-zinc-900 border border-zinc-800 text-zinc-200"
                          >
                            {skill}
                          </span>
                        ))}
                        {project.skills.length > 3 && (
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-zinc-900 border border-zinc-800 text-zinc-400">
                            +{project.skills.length - 3}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-3 border-t border-zinc-800/70">
                    <span className="text-[11px] font-mono text-zinc-400 truncate">
                      {project.software.join(" · ") || "ArchViz Studio"}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-[#9ACD32] shrink-0">
                      Inspect Project
                      <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </span>
                  </div>
                </div>
              </button>
            )
          })}
        </div>
      )}

      <CourseShowcaseLightbox
        projects={projects}
        initialProjectIndex={selectedIndex}
        onClose={() => setSelectedIndex(null)}
      />
    </section>
  )
}
