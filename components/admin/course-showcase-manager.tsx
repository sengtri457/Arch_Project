"use client"

import { useState } from "react"
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Images,
  Loader2,
  Plus,
  Save,
  Trash2,
  Upload,
  X,
} from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import {
  MAX_SHOWCASE_GALLERY_IMAGES,
  MAX_SHOWCASE_PROJECTS,
  MAX_SHOWCASE_SKILLS,
  MAX_SHOWCASE_SOFTWARE,
  SHOWCASE_CATEGORY_PRESETS,
  SHOWCASE_SOFTWARE_PRESETS,
  type CourseShowcaseProject,
} from "@/lib/courses/showcase"
import { getMediaUrl } from "@/lib/utils"

export interface CourseShowcaseManagerProps {
  projects: CourseShowcaseProject[]
  onChange: (next: CourseShowcaseProject[]) => void
  onSaveNow?: () => Promise<void>
  savingNow?: boolean
}

function createEmptyProject(): CourseShowcaseProject {
  return {
    id: `showcase-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: "",
    category: "Exterior",
    scope: "",
    description: "",
    cover_image: "",
    gallery_images: [],
    skills: [],
    software: [],
  }
}

export function CourseShowcaseManager({
  projects,
  onChange,
  onSaveNow,
  savingNow = false,
}: CourseShowcaseManagerProps) {
  const supabase = createClient()
  const [expandedId, setExpandedId] = useState<string | null>(projects[0]?.id ?? null)
  const [uploadingCoverId, setUploadingCoverId] = useState<string | null>(null)
  const [uploadingGalleryId, setUploadingGalleryId] = useState<string | null>(null)
  const [galleryUrlDraft, setGalleryUrlDraft] = useState<Record<string, string>>({})
  const [skillDraft, setSkillDraft] = useState<Record<string, string>>({})
  const [softwareDraft, setSoftwareDraft] = useState<Record<string, string>>({})
  const [uploadError, setUploadError] = useState<string | null>(null)

  const uploadImageFile = async (file: File): Promise<string> => {
    if (!file.type.startsWith("image/")) {
      throw new Error("Only image files (JPG, PNG, WebP) are supported.")
    }
    const ext = file.name.split(".").pop() || "jpg"
    const fileName = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}.${ext}`
    const filePath = `course-showcases/${fileName}`

    const { error } = await supabase.storage
      .from("projects")
      .upload(filePath, file, {
        contentType: file.type,
        cacheControl: "31536000",
        upsert: true,
      })

    if (error) throw error
    const { data } = supabase.storage.from("projects").getPublicUrl(filePath)
    return data.publicUrl
  }

  const updateProject = (id: string, patch: Partial<CourseShowcaseProject>) => {
    onChange(projects.map((p) => (p.id === id ? { ...p, ...patch } : p)))
  }

  const handleAddProject = () => {
    if (projects.length >= MAX_SHOWCASE_PROJECTS) return
    const fresh = createEmptyProject()
    onChange([...projects, fresh])
    setExpandedId(fresh.id)
  }

  const handleRemoveProject = (id: string) => {
    const next = projects.filter((p) => p.id !== id)
    onChange(next)
    if (expandedId === id) {
      setExpandedId(next[0]?.id ?? null)
    }
  }

  const handleMove = (index: number, delta: -1 | 1) => {
    const target = index + delta
    if (target < 0 || target >= projects.length) return
    const next = [...projects]
    const [moved] = next.splice(index, 1)
    next.splice(target, 0, moved)
    onChange(next)
  }

  const handleCoverUpload = async (
    projectId: string,
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0]
    event.target.value = ""
    if (!file) return

    setUploadError(null)
    setUploadingCoverId(projectId)
    try {
      const publicUrl = await uploadImageFile(file)
      updateProject(projectId, { cover_image: publicUrl })
    } catch (err: any) {
      setUploadError(err?.message || "Failed to upload cover image")
    } finally {
      setUploadingCoverId(null)
    }
  }

  const handleGalleryUpload = async (
    project: CourseShowcaseProject,
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = Array.from(event.target.files || [])
    event.target.value = ""
    if (files.length === 0) return

    const remainingSlots = MAX_SHOWCASE_GALLERY_IMAGES - project.gallery_images.length
    if (remainingSlots <= 0) {
      setUploadError(`Maximum ${MAX_SHOWCASE_GALLERY_IMAGES} gallery images per showcase project.`)
      return
    }

    setUploadError(null)
    setUploadingGalleryId(project.id)
    try {
      const selected = files.slice(0, remainingSlots)
      const uploaded: string[] = []
      for (const file of selected) {
        uploaded.push(await uploadImageFile(file))
      }
      const nextGallery = Array.from(new Set([...project.gallery_images, ...uploaded])).slice(
        0,
        MAX_SHOWCASE_GALLERY_IMAGES
      )
      updateProject(project.id, { gallery_images: nextGallery })
    } catch (err: any) {
      setUploadError(err?.message || "Failed to upload gallery images")
    } finally {
      setUploadingGalleryId(null)
    }
  }

  const handleAddGalleryUrl = (project: CourseShowcaseProject) => {
    const raw = (galleryUrlDraft[project.id] || "").trim()
    if (!raw) return
    if (project.gallery_images.length >= MAX_SHOWCASE_GALLERY_IMAGES) return
    if (!project.gallery_images.includes(raw)) {
      updateProject(project.id, {
        gallery_images: [...project.gallery_images, raw].slice(0, MAX_SHOWCASE_GALLERY_IMAGES),
      })
    }
    setGalleryUrlDraft((prev) => ({ ...prev, [project.id]: "" }))
  }

  const handleAddSkill = (project: CourseShowcaseProject) => {
    const raw = (skillDraft[project.id] || "").trim()
    if (!raw || project.skills.length >= MAX_SHOWCASE_SKILLS) return
    if (!project.skills.some((s) => s.toLowerCase() === raw.toLowerCase())) {
      updateProject(project.id, { skills: [...project.skills, raw] })
    }
    setSkillDraft((prev) => ({ ...prev, [project.id]: "" }))
  }

  const handleToggleSoftware = (project: CourseShowcaseProject, name: string) => {
    const exists = project.software.some((s) => s.toLowerCase() === name.toLowerCase())
    if (exists) {
      updateProject(project.id, {
        software: project.software.filter((s) => s.toLowerCase() !== name.toLowerCase()),
      })
      return
    }
    if (project.software.length >= MAX_SHOWCASE_SOFTWARE) return
    updateProject(project.id, { software: [...project.software, name] })
  }

  const handleAddCustomSoftware = (project: CourseShowcaseProject) => {
    const raw = (softwareDraft[project.id] || "").trim()
    if (!raw || project.software.length >= MAX_SHOWCASE_SOFTWARE) return
    if (!project.software.some((s) => s.toLowerCase() === raw.toLowerCase())) {
      updateProject(project.id, { software: [...project.software, raw] })
    }
    setSoftwareDraft((prev) => ({ ...prev, [project.id]: "" }))
  }

  return (
    <div className="md:col-span-2 border-t border-zinc-800 pt-8 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-white uppercase tracking-wide flex items-center gap-2">
            <Images className="w-4 h-4 text-[#9ACD32]" aria-hidden="true" />
            <span>What You&apos;ll Build (Showcase Projects)</span>
            <span className="text-xs font-normal text-zinc-400 font-mono">
              ({projects.length}/{MAX_SHOWCASE_PROJECTS})
            </span>
          </h3>
          <p className="text-xs text-zinc-500 mt-0.5">
            Shown at the top of the course page and as the Final Goal card inside the Learning Path.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {onSaveNow && (
            <Button
              type="button"
              onClick={() => void onSaveNow()}
              disabled={savingNow}
              className="bg-zinc-800 hover:bg-zinc-700 text-white border border-zinc-700 font-semibold flex items-center gap-1.5 px-4 py-2 text-xs rounded-xl cursor-pointer min-h-[40px]"
            >
              {savingNow ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="w-3.5 h-3.5 text-[#9ACD32]" aria-hidden="true" />
              )}
              Save Showcase
            </Button>
          )}
          <Button
            type="button"
            onClick={handleAddProject}
            disabled={projects.length >= MAX_SHOWCASE_PROJECTS}
            className="bg-[#9ACD32]/10 hover:bg-[#9ACD32]/20 text-[#9ACD32] border border-[#9ACD32]/35 font-semibold flex items-center gap-1.5 px-4 py-2 text-xs rounded-xl cursor-pointer min-h-[40px]"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Add Showcase Project
          </Button>
        </div>
      </div>

      {uploadError && (
        <div
          role="alert"
          className="rounded-xl border border-red-900/50 bg-red-950/30 px-4 py-2.5 text-xs text-red-200 flex items-center justify-between gap-2"
        >
          <span>{uploadError}</span>
          <button
            type="button"
            onClick={() => setUploadError(null)}
            className="text-red-300 hover:text-white cursor-pointer"
            aria-label="Dismiss upload error"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {projects.length === 0 ? (
        <div className="text-center py-8 border border-dashed border-zinc-800 rounded-2xl text-xs text-zinc-500">
          No showcase projects added yet. The section stays hidden on the course page until you add at least one project.
        </div>
      ) : (
        <div className="space-y-3">
          {projects.map((project, idx) => {
            const isExpanded = expandedId === project.id
            return (
              <div
                key={project.id}
                className="rounded-2xl border border-zinc-800 bg-zinc-950/80 overflow-hidden"
              >
                <div className="flex items-center justify-between gap-3 p-4">
                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? null : project.id)}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <div className="w-20 aspect-video rounded-lg overflow-hidden border border-zinc-800 bg-black shrink-0 flex items-center justify-center">
                      {project.cover_image ? (
                        <img
                          src={getMediaUrl(project.cover_image)}
                          alt={project.title || "Showcase cover"}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Images className="w-4 h-4 text-zinc-600" aria-hidden="true" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-[#9ACD32]/15 text-[#9ACD32] border border-[#9ACD32]/30">
                          {project.category || "Project"}
                        </span>
                        <span className="text-[10px] font-mono text-zinc-500">
                          {project.gallery_images.length} gallery · {project.skills.length} skills
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-white truncate mt-1">
                        {project.title || `Untitled Showcase #${idx + 1}`}
                      </p>
                    </div>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleMove(idx, -1)}
                      disabled={idx === 0}
                      aria-label="Move project up"
                      className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowUp className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMove(idx, 1)}
                      disabled={idx === projects.length - 1}
                      aria-label="Move project down"
                      className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowDown className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : project.id)}
                      aria-label={isExpanded ? "Collapse project" : "Expand project"}
                      className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 cursor-pointer"
                    >
                      {isExpanded ? (
                        <ChevronUp className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="w-4 h-4" aria-hidden="true" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveProject(project.id)}
                      aria-label="Remove showcase project"
                      className="p-2 rounded-lg text-red-400 hover:text-red-300 hover:bg-red-950/30 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="border-t border-zinc-800/80 p-4 sm:p-5 grid grid-cols-1 md:grid-cols-2 gap-4 bg-zinc-950">
                    <div>
                      <label className="block text-[11px] font-bold uppercase text-zinc-400 mb-1.5">
                        Project Title *
                      </label>
                      <input
                        type="text"
                        value={project.title}
                        onChange={(e) => updateProject(project.id, { title: e.target.value })}
                        placeholder="e.g. Modern Tropical Villa Exterior"
                        className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-600"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold uppercase text-zinc-400 mb-1.5">
                        Scope / Deliverable
                      </label>
                      <input
                        type="text"
                        value={project.scope || ""}
                        onChange={(e) => updateProject(project.id, { scope: e.target.value })}
                        placeholder="e.g. 5 Final 4K Renders + 30s Walkthrough"
                        className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-600"
                      />
                    </div>

                    <div className="md:col-span-2 space-y-2">
                      <label className="block text-[11px] font-bold uppercase text-zinc-400">
                        Category
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {SHOWCASE_CATEGORY_PRESETS.map((cat) => (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => updateProject(project.id, { category: cat })}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors ${
                              project.category === cat
                                ? "bg-[#9ACD32]/15 text-[#9ACD32] border-[#9ACD32]/45"
                                : "bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-white"
                            }`}
                          >
                            {cat}
                          </button>
                        ))}
                        <input
                          type="text"
                          value={project.category}
                          onChange={(e) => updateProject(project.id, { category: e.target.value })}
                          placeholder="Custom..."
                          className="bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-1 text-[11px] text-white w-32 focus:outline-none focus:border-zinc-600"
                        />
                      </div>
                    </div>

                    <div className="md:col-span-2">
                      <label className="block text-[11px] font-bold uppercase text-zinc-400 mb-1.5">
                        Description * (min 10 chars)
                      </label>
                      <textarea
                        rows={3}
                        value={project.description}
                        onChange={(e) => updateProject(project.id, { description: e.target.value })}
                        placeholder="Describe what the student builds, lighting/material workflow, and final portfolio output..."
                        className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-zinc-600 resize-none"
                      />
                    </div>

                    <div className="md:col-span-2 space-y-2">
                      <label className="block text-[11px] font-bold uppercase text-zinc-400">
                        Cover Image * (URL or Upload)
                      </label>
                      <div className="flex flex-col sm:flex-row gap-2.5">
                        <input
                          type="text"
                          value={project.cover_image}
                          onChange={(e) =>
                            updateProject(project.id, { cover_image: e.target.value })
                          }
                          placeholder="https://... or /assets/..."
                          className="flex-grow bg-zinc-900 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-zinc-600 font-mono"
                        />
                        <div className="relative shrink-0">
                          <input
                            type="file"
                            id={`showcase-cover-${project.id}`}
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => void handleCoverUpload(project.id, e)}
                            disabled={uploadingCoverId === project.id}
                          />
                          <label
                            htmlFor={`showcase-cover-${project.id}`}
                            className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-xs font-semibold text-white cursor-pointer"
                          >
                            {uploadingCoverId === project.id ? (
                              <>
                                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                                Uploading...
                              </>
                            ) : (
                              <>
                                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                                Upload Cover
                              </>
                            )}
                          </label>
                        </div>
                      </div>
                    </div>

                    <div className="md:col-span-2 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <label className="block text-[11px] font-bold uppercase text-zinc-400">
                          Gallery Images ({project.gallery_images.length}/{MAX_SHOWCASE_GALLERY_IMAGES})
                        </label>
                        <div className="relative">
                          <input
                            type="file"
                            id={`showcase-gallery-${project.id}`}
                            accept="image/*"
                            multiple
                            className="hidden"
                            onChange={(e) => void handleGalleryUpload(project, e)}
                            disabled={
                              uploadingGalleryId === project.id ||
                              project.gallery_images.length >= MAX_SHOWCASE_GALLERY_IMAGES
                            }
                          />
                          <label
                            htmlFor={`showcase-gallery-${project.id}`}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-[11px] font-semibold text-white cursor-pointer"
                          >
                            {uploadingGalleryId === project.id ? (
                              <>
                                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                                Uploading...
                              </>
                            ) : (
                              <>
                                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                                Upload Gallery
                              </>
                            )}
                          </label>
                        </div>
                      </div>

                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={galleryUrlDraft[project.id] || ""}
                          onChange={(e) =>
                            setGalleryUrlDraft((prev) => ({
                              ...prev,
                              [project.id]: e.target.value,
                            }))
                          }
                          placeholder="Paste gallery image URL and press Add..."
                          className="flex-grow bg-zinc-900 border border-zinc-800 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-zinc-600 font-mono"
                        />
                        <Button
                          type="button"
                          onClick={() => handleAddGalleryUrl(project)}
                          className="bg-zinc-800 hover:bg-zinc-700 text-white text-xs rounded-xl px-4 cursor-pointer"
                        >
                          Add
                        </Button>
                      </div>

                      {project.gallery_images.length > 0 && (
                        <div className="flex flex-wrap gap-2.5 pt-1">
                          {project.gallery_images.map((gUrl, gIdx) => (
                            <div
                              key={`${project.id}-gal-${gIdx}`}
                              className="relative w-24 aspect-video rounded-lg overflow-hidden border border-zinc-800 bg-black group"
                            >
                              <img
                                src={getMediaUrl(gUrl)}
                                alt={`Gallery ${gIdx + 1}`}
                                className="w-full h-full object-cover"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  updateProject(project.id, {
                                    gallery_images: project.gallery_images.filter(
                                      (_, i) => i !== gIdx
                                    ),
                                  })
                                }
                                aria-label="Remove gallery image"
                                className="absolute top-1 right-1 w-6 h-6 rounded-md bg-black/80 text-white flex items-center justify-center hover:bg-red-600 cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="md:col-span-2 space-y-2">
                      <label className="block text-[11px] font-bold uppercase text-zinc-400">
                        Skills You&apos;ll Build ({project.skills.length}/{MAX_SHOWCASE_SKILLS})
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={skillDraft[project.id] || ""}
                          onChange={(e) =>
                            setSkillDraft((prev) => ({
                              ...prev,
                              [project.id]: e.target.value,
                            }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault()
                              handleAddSkill(project)
                            }
                          }}
                          placeholder="e.g. Daylight HDRI Lighting, Material Shaders..."
                          className="flex-grow bg-zinc-900 border border-zinc-800 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-zinc-600"
                        />
                        <Button
                          type="button"
                          onClick={() => handleAddSkill(project)}
                          className="bg-zinc-800 hover:bg-zinc-700 text-white text-xs rounded-xl px-4 cursor-pointer"
                        >
                          Add Skill
                        </Button>
                      </div>
                      {project.skills.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {project.skills.map((skill) => (
                            <span
                              key={skill}
                              className="inline-flex items-center gap-1.5 text-[11px] px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-700 text-zinc-200"
                            >
                              {skill}
                              <button
                                type="button"
                                onClick={() =>
                                  updateProject(project.id, {
                                    skills: project.skills.filter((s) => s !== skill),
                                  })
                                }
                                aria-label={`Remove ${skill}`}
                                className="text-zinc-400 hover:text-white cursor-pointer"
                              >
                                <X className="w-3 h-3" aria-hidden="true" />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="md:col-span-2 space-y-2">
                      <label className="block text-[11px] font-bold uppercase text-zinc-400">
                        Software Workflow ({project.software.length}/{MAX_SHOWCASE_SOFTWARE})
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {SHOWCASE_SOFTWARE_PRESETS.map((sw) => {
                          const active = project.software.some(
                            (s) => s.toLowerCase() === sw.toLowerCase()
                          )
                          return (
                            <button
                              key={sw}
                              type="button"
                              onClick={() => handleToggleSoftware(project, sw)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors ${
                                active
                                  ? "bg-[#9ACD32]/15 text-[#9ACD32] border-[#9ACD32]/45"
                                  : "bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-white"
                              }`}
                            >
                              {sw}
                            </button>
                          )
                        })}
                      </div>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={softwareDraft[project.id] || ""}
                          onChange={(e) =>
                            setSoftwareDraft((prev) => ({
                              ...prev,
                              [project.id]: e.target.value,
                            }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault()
                              handleAddCustomSoftware(project)
                            }
                          }}
                          placeholder="Add custom software..."
                          className="flex-grow bg-zinc-900 border border-zinc-800 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-zinc-600"
                        />
                        <Button
                          type="button"
                          onClick={() => handleAddCustomSoftware(project)}
                          className="bg-zinc-800 hover:bg-zinc-700 text-white text-xs rounded-xl px-4 cursor-pointer"
                        >
                          Add
                        </Button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
