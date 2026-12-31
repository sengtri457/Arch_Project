"use client"

import { useState } from "react"
import { Loader2, Upload } from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { cn } from "@/lib/utils"
import { RenderReveal } from "./render-reveal"

const EXTENSIONS: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" }
const MAX_BYTES = 8 * 1024 * 1024

interface ImageUploadProps {
  userId: string
  value: string
  onChange: (url: string) => void
}

export function ImageUpload({ userId, value, onChange }: ImageUploadProps) {
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState("")
  const [dragging, setDragging] = useState(false)

  const upload = async (file: File | undefined) => {
    if (!file) return
    setError("")
    if (!EXTENSIONS[file.type]) return setError("Use a JPG, PNG or WebP image.")
    if (file.size > MAX_BYTES) return setError("The image must be 8 MB or smaller.")

    setUploading(true)
    const storage = createClient().storage.from("student-uploads")
    const path = `${userId}/${crypto.randomUUID()}.${EXTENSIONS[file.type]}`
    const { error: uploadError } = await storage.upload(path, file, { contentType: file.type })
    setUploading(false)
    if (uploadError) return setError("The upload failed. Please try again.")
    onChange(storage.getPublicUrl(path).data.publicUrl)
  }

  return (
    <div>
      <label
        className={cn(
          "group relative flex aspect-video w-full cursor-pointer items-center justify-center overflow-hidden rounded-xl border border-dashed border-zinc-700 bg-zinc-950 text-sm text-zinc-400 transition-colors hover:border-[#9ACD32]/60 focus-within:border-[#9ACD32]",
          uploading && "pointer-events-none",
          dragging && "border-[#9ACD32] bg-[#9ACD32]/10 text-white"
        )}
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragging(false)
          if (!uploading) void upload(e.dataTransfer.files[0])
        }}
      >
        {value && !uploading ? (
          <RenderReveal key={value} src={value} alt="Your uploaded render" />
        ) : (
          <span className="flex flex-col items-center gap-2 px-4 text-center">
            {uploading ? <Loader2 className="h-5 w-5 animate-spin" /> : <Upload className="h-6 w-6 text-[#9ACD32] transition-transform duration-300 group-hover:-translate-y-1" />}
            {uploading ? "Uploading..." : "Drop a render here or choose a file (JPG, PNG or WebP, up to 8 MB)"}
          </span>
        )}
        <input
          type="file"
          accept={Object.keys(EXTENSIONS).join(",")}
          className="sr-only"
          disabled={uploading}
          onChange={(e) => {
            void upload(e.target.files?.[0])
            e.target.value = ""
          }}
        />
      </label>
      {error && (
        <p role="alert" className="mt-2 text-xs text-red-300">
          {error}
        </p>
      )}
    </div>
  )
}
