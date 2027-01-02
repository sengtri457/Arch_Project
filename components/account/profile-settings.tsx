"use client"

import { useRef, useState, type FormEvent } from "react"
import { Camera, Loader2 } from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { cn } from "@/lib/utils"
import { FeedbackText, outlineClass, primaryClass, SettingsSection, type Feedback } from "./settings-ui"

const MAX_AVATAR_BYTES = 2 * 1024 * 1024
const EXTENSIONS: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" }

interface ProfileSettingsProps {
  userId: string
  email: string
  name: string
  avatarUrl: string | null
  /** Reloads the saved profile after a change. */
  onSaved: () => Promise<void>
}

export function ProfileSettings({ userId, email, name, avatarUrl, onSaved }: ProfileSettingsProps) {
  const supabase = createClient()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [draft, setDraft] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [nameFeedback, setNameFeedback] = useState<Feedback>(null)
  const [photoFeedback, setPhotoFeedback] = useState<Feedback>(null)

  const fullName = draft ?? name
  const canSave = !saving && fullName.trim() !== "" && fullName.trim() !== name.trim()

  const saveName = async (event: FormEvent) => {
    event.preventDefault()
    if (!canSave) return
    setSaving(true)
    setNameFeedback(null)
    try {
      const { error } = await supabase.from("profiles").update({ full_name: fullName.trim() }).eq("id", userId)
      if (error) throw error
      await onSaved()
      setDraft(null)
      setNameFeedback({ kind: "ok", text: "Name saved." })
    } catch (err: any) {
      setNameFeedback({ kind: "error", text: err.message || "We could not save your name. Try again." })
    } finally {
      setSaving(false)
    }
  }

  const uploadPhoto = async (file: File) => {
    setPhotoFeedback(null)
    const extension = EXTENSIONS[file.type]
    if (!extension) {
      setPhotoFeedback({ kind: "error", text: "Choose a PNG, JPG or WebP image." })
      return
    }
    if (file.size > MAX_AVATAR_BYTES) {
      setPhotoFeedback({ kind: "error", text: "This image is too big. Choose one under 2 MB." })
      return
    }

    setUploading(true)
    try {
      const path = `${userId}/avatar.${extension}`
      const { error: uploadError } = await supabase.storage
        .from("avatars")
        .upload(path, file, { upsert: true, contentType: file.type })
      if (uploadError) throw uploadError

      // The file path stays the same, so the version makes browsers load the new photo.
      const publicUrl = `${supabase.storage.from("avatars").getPublicUrl(path).data.publicUrl}?v=${Date.now()}`
      const { error: updateError } = await supabase.from("profiles").update({ avatar_url: publicUrl }).eq("id", userId)
      if (updateError) throw updateError

      await onSaved()
      setPhotoFeedback({ kind: "ok", text: "Photo saved." })
    } catch (err: any) {
      const notConfigured = err.message?.includes("bucket") || err.message?.includes("storage")
      setPhotoFeedback({
        kind: "error",
        text: notConfigured
          ? "Photo storage is not set up yet. Ask the administrator to run the avatars SQL migration."
          : err.message || "We could not upload your photo. Try again.",
      })
    } finally {
      setUploading(false)
      if (fileInputRef.current) fileInputRef.current.value = ""
    }
  }

  return (
    <>
      <SettingsSection id="photo" title="Profile photo" text="It shows on your dashboard and in lesson comments.">
        <div className="flex items-center gap-5">
          <button
            type="button"
            aria-label="Change profile photo"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="group relative size-24 shrink-0 cursor-pointer overflow-hidden rounded-full bg-[#171223] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9ACD32]"
          >
            {avatarUrl ? (
              <img src={avatarUrl} alt="" className="size-full object-cover" />
            ) : (
              <span className="text-3xl font-semibold text-[#9ACD32]">{(name || "S").charAt(0).toUpperCase()}</span>
            )}
            <span
              className={cn(
                "absolute inset-0 flex items-center justify-center bg-black/60 text-white transition-opacity duration-200",
                uploading ? "opacity-100" : "opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"
              )}
            >
              {uploading ? <Loader2 className="size-6 animate-spin" aria-hidden="true" /> : <Camera className="size-6" aria-hidden="true" />}
            </span>
          </button>
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept={Object.keys(EXTENSIONS).join(",")}
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0]
                if (file) void uploadPhoto(file)
              }}
            />
            <button type="button" className={outlineClass} disabled={uploading} onClick={() => fileInputRef.current?.click()}>
              {uploading ? "Uploading" : "Choose photo"}
            </button>
            <p className="mt-2 text-sm text-zinc-400">PNG, JPG or WebP, up to 2 MB</p>
          </div>
        </div>
        <FeedbackText feedback={photoFeedback} />
      </SettingsSection>

      <SettingsSection id="name" title="Your details" text="Your name is printed on your certificates, so use your real name.">
        <form onSubmit={saveName}>
          <label htmlFor="full-name" className="text-sm font-medium text-zinc-200">Full name</label>
          <input
            id="full-name"
            type="text"
            autoComplete="name"
            maxLength={120}
            value={fullName}
            onChange={(event) => {
              setDraft(event.target.value)
              setNameFeedback(null)
            }}
            className="mt-2 min-h-12 w-full rounded-[6px] border border-white/15 bg-[#060010] px-4 text-base text-white transition-colors hover:border-white/30 focus:border-[#9ACD32] focus:outline-none"
          />
          {fullName.trim() === "" && <p className="mt-2 text-sm text-red-300">Enter your name.</p>}

          <p className="mt-5 text-sm font-medium text-zinc-200">Email</p>
          <p className="mt-1 break-all text-zinc-400">{email}</p>

          <button type="submit" className={cn(primaryClass, "mt-6")} disabled={!canSave}>
            {saving && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
            {saving ? "Saving" : "Save name"}
          </button>
          <FeedbackText feedback={nameFeedback} />
        </form>
      </SettingsSection>
    </>
  )
}
