export interface CourseShowcaseProject {
  id: string
  title: string
  category: string
  scope?: string
  description: string
  cover_image: string
  gallery_images: string[]
  skills: string[]
  software: string[]
}

export const MAX_SHOWCASE_PROJECTS = 6
export const MAX_SHOWCASE_GALLERY_IMAGES = 8
export const MAX_SHOWCASE_SKILLS = 10
export const MAX_SHOWCASE_SOFTWARE = 8

export const SHOWCASE_CATEGORY_PRESETS = [
  "Exterior",
  "Interior",
  "Animation",
  "Landscape",
  "Masterplan",
  "Commercial",
  "Portfolio",
] as const

export const SHOWCASE_SOFTWARE_PRESETS = [
  "D5 Render",
  "SketchUp",
  "AutoCAD",
  "Enscape",
  "Photoshop",
  "InDesign",
  "Lumion",
  "Revit",
  "Blender",
] as const

export function isSafeImageUrl(raw: unknown): raw is string {
  if (typeof raw !== "string") return false
  const trimmed = raw.trim()
  if (!trimmed) return false
  if (trimmed.startsWith("/")) {
    return !trimmed.startsWith("//") && !trimmed.startsWith("/\\")
  }
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === "https:" || parsed.protocol === "http:"
  } catch {
    return false
  }
}

function normalizeStringList(raw: unknown, maxItems: number, maxLen = 60): string[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const result: string[] = []
  for (const item of raw) {
    if (typeof item !== "string") continue
    const trimmed = item.trim().slice(0, maxLen)
    if (!trimmed) continue
    const key = trimmed.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    result.push(trimmed)
    if (result.length >= maxItems) break
  }
  return result
}

function slugifyId(rawTitle: string, index: number): string {
  const base = rawTitle
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
  return base || `showcase-${index + 1}`
}

export function getShowcaseAllImages(project: CourseShowcaseProject): string[] {
  const seen = new Set<string>()
  const list: string[] = []
  for (const candidate of [project.cover_image, ...(project.gallery_images || [])]) {
    const trimmed = candidate?.trim()
    if (!trimmed || !isSafeImageUrl(trimmed) || seen.has(trimmed)) continue
    seen.add(trimmed)
    list.push(trimmed)
  }
  return list
}

export function parseShowcaseProjects(raw: unknown): CourseShowcaseProject[] {
  if (!Array.isArray(raw)) return []
  const items: CourseShowcaseProject[] = []
  const usedIds = new Set<string>()

  for (let i = 0; i < raw.length && items.length < MAX_SHOWCASE_PROJECTS; i++) {
    const entry = raw[i]
    if (!entry || typeof entry !== "object") continue
    const record = entry as Record<string, unknown>

    const title = typeof record.title === "string" ? record.title.trim().slice(0, 120) : ""
    const description =
      typeof record.description === "string" ? record.description.trim().slice(0, 800) : ""
    const coverImage = isSafeImageUrl(record.cover_image) ? record.cover_image.trim() : ""

    if (!title || !description || !coverImage) continue

    const rawId = typeof record.id === "string" ? record.id.trim().slice(0, 64) : ""
    let id = rawId || slugifyId(title, i)
    if (usedIds.has(id)) {
      id = `${id}-${i + 1}`
    }
    usedIds.add(id)

    const category =
      typeof record.category === "string" && record.category.trim()
        ? record.category.trim().slice(0, 48)
        : "Project"
    const scope =
      typeof record.scope === "string" && record.scope.trim()
        ? record.scope.trim().slice(0, 120)
        : undefined

    const gallerySeen = new Set<string>([coverImage])
    const galleryImages: string[] = []
    if (Array.isArray(record.gallery_images)) {
      for (const img of record.gallery_images) {
        if (!isSafeImageUrl(img)) continue
        const trimmed = img.trim()
        if (gallerySeen.has(trimmed)) continue
        gallerySeen.add(trimmed)
        galleryImages.push(trimmed)
        if (galleryImages.length >= MAX_SHOWCASE_GALLERY_IMAGES) break
      }
    }

    items.push({
      id,
      title,
      category,
      ...(scope ? { scope } : {}),
      description,
      cover_image: coverImage,
      gallery_images: galleryImages,
      skills: normalizeStringList(record.skills, MAX_SHOWCASE_SKILLS, 56),
      software: normalizeStringList(record.software, MAX_SHOWCASE_SOFTWARE, 40),
    })
  }

  return items
}

export type ShowcaseValidationResult =
  | {
      ok: true
      data: {
        courseId: string
        showcase_projects: CourseShowcaseProject[]
      }
    }
  | {
      ok: false
      error: string
    }

export function validateAdminShowcasePayload(body: unknown): ShowcaseValidationResult {
  if (!body || typeof body !== "object") {
    return { ok: false, error: "Request body must be a JSON object" }
  }

  const record = body as Record<string, unknown>
  const courseId = typeof record.courseId === "string" ? record.courseId.trim() : ""
  if (!courseId) {
    return { ok: false, error: "courseId is required" }
  }

  if (!Array.isArray(record.showcase_projects)) {
    return { ok: false, error: "showcase_projects must be an array" }
  }

  if (record.showcase_projects.length > MAX_SHOWCASE_PROJECTS) {
    return {
      ok: false,
      error: `A course can have at most ${MAX_SHOWCASE_PROJECTS} showcase projects`,
    }
  }

  const normalized: CourseShowcaseProject[] = []
  const usedIds = new Set<string>()

  for (let i = 0; i < record.showcase_projects.length; i++) {
    const rawItem = record.showcase_projects[i]
    if (!rawItem || typeof rawItem !== "object") {
      return { ok: false, error: `Showcase project #${i + 1} must be an object` }
    }
    const item = rawItem as Record<string, unknown>
    const title = typeof item.title === "string" ? item.title.trim() : ""
    const description = typeof item.description === "string" ? item.description.trim() : ""
    const category =
      typeof item.category === "string" && item.category.trim()
        ? item.category.trim().slice(0, 48)
        : "Project"
    const scope =
      typeof item.scope === "string" && item.scope.trim()
        ? item.scope.trim().slice(0, 120)
        : undefined

    if (title.length < 2 || title.length > 120) {
      return {
        ok: false,
        error: `Showcase project #${i + 1} title must be between 2 and 120 characters`,
      }
    }

    if (description.length < 10 || description.length > 800) {
      return {
        ok: false,
        error: `Showcase project #${i + 1} description must be between 10 and 800 characters`,
      }
    }

    if (!isSafeImageUrl(item.cover_image)) {
      return {
        ok: false,
        error: `Showcase project #${i + 1} cover image must be a valid http(s) URL or relative path`,
      }
    }
    const coverImage = item.cover_image.trim()

    const rawGallery = item.gallery_images
    if (rawGallery !== undefined && !Array.isArray(rawGallery)) {
      return {
        ok: false,
        error: `Showcase project #${i + 1} gallery_images must be an array`,
      }
    }
    if (Array.isArray(rawGallery) && rawGallery.length > MAX_SHOWCASE_GALLERY_IMAGES) {
      return {
        ok: false,
        error: `Showcase project #${i + 1} can have at most ${MAX_SHOWCASE_GALLERY_IMAGES} gallery images`,
      }
    }

    const gallerySeen = new Set<string>([coverImage])
    const galleryImages: string[] = []
    if (Array.isArray(rawGallery)) {
      for (const gUrl of rawGallery) {
        if (!isSafeImageUrl(gUrl)) {
          return {
            ok: false,
            error: `Showcase project #${i + 1} contains an invalid gallery image URL`,
          }
        }
        const trimmed = gUrl.trim()
        if (gallerySeen.has(trimmed)) continue
        gallerySeen.add(trimmed)
        galleryImages.push(trimmed)
      }
    }

    const rawId = typeof item.id === "string" ? item.id.trim().slice(0, 64) : ""
    let id = rawId || slugifyId(title, i)
    if (usedIds.has(id)) {
      id = `${id}-${i + 1}`
    }
    usedIds.add(id)

    normalized.push({
      id,
      title,
      category,
      ...(scope ? { scope } : {}),
      description,
      cover_image: coverImage,
      gallery_images: galleryImages,
      skills: normalizeStringList(item.skills, MAX_SHOWCASE_SKILLS, 56),
      software: normalizeStringList(item.software, MAX_SHOWCASE_SOFTWARE, 40),
    })
  }

  return {
    ok: true,
    data: {
      courseId,
      showcase_projects: normalized,
    },
  }
}
