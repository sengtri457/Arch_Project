"use client"

import { useState } from "react"
import { Check, Copy } from "lucide-react"
import { cn } from "@/lib/utils"
import { secondaryButton } from "./play-config"

export function ShareButtons({ path }: { path: string }) {
  const [copied, setCopied] = useState(false)

  const copy = async () => {
    const url = window.location.origin + path
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      window.prompt("Copy this link", url)
    }
  }
  const open = (base: string) =>
    window.open(base + encodeURIComponent(window.location.origin + path), "_blank", "noopener,noreferrer")

  const className = cn(secondaryButton, "px-3.5 text-xs")
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" className={className} onClick={() => void copy()}>
        {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
        {copied ? "Copied" : "Copy link"}
      </button>
      <button type="button" className={className} onClick={() => open("https://www.facebook.com/sharer/sharer.php?u=")}>
        Facebook
      </button>
      <button type="button" className={className} onClick={() => open("https://www.linkedin.com/sharing/share-offsite/?url=")}>
        LinkedIn
      </button>
    </div>
  )
}
