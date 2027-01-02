"use client"

import * as React from "react"
import { 
  Download, 
  FileText, 
  Archive, 
  Box, 
  Image as ImageIcon, 
  File, 
  ExternalLink,
  Sparkles,
  FolderArchive,
  Send
} from "lucide-react"
import { LessonResource, ResourceFileType } from "@/lib/courses-data"

interface LessonResourceDrawerProps {
  resources?: LessonResource[] | null
  fallbackUrl?: string | null
  lessonTitle?: string
}

export function isTelegramUrl(url?: string | null): boolean {
  if (!url) return false
  const lower = url.toLowerCase()
  return lower.includes('t.me') || lower.includes('telegram.org') || lower.includes('telegram.me')
}

export function isGoogleDriveUrl(url?: string | null): boolean {
  if (!url) return false
  const lower = url.toLowerCase()
  return lower.includes('drive.google.com') || lower.includes('docs.google.com')
}

function GoogleDriveIcon({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 87.3 78" xmlns="http://www.w3.org/2000/svg">
      <path d="m6.6 66.85 3.85 6.65c.8 1.4 1.95 2.5 3.3 3.3l13.75-23.8h-27.5c0 1.55.4 3.1 1.2 4.5z" fill="#0066da"/>
      <path d="m43.65 25-13.75-23.8c-1.35.8-2.5 1.9-3.3 3.3l-25.4 44c-.8 1.4-1.2 2.95-1.2 4.5h27.5z" fill="#00ac47"/>
      <path d="m73.55 76.8c1.35-.8 2.5-1.9 3.3-3.3l1.6-2.75 7.65-13.25c.8-1.4 1.2-2.95 1.2-4.5h-27.5l5.85 10.15z" fill="#ea4335"/>
      <path d="m43.65 25 13.75-23.8c-1.35-.8-2.9-1.2-4.45-1.2h-18.6c-1.55 0-3.1.4-4.45 1.2z" fill="#00832d"/>
      <path d="m59.8 50h27.5c0-1.55-.4-3.1-1.2-4.5l-25.4-44c-.8-1.4-1.95-2.5-3.3-3.3l-13.75 23.8z" fill="#ffba00"/>
      <path d="m27.5 50 13.75 23.8c1.35.8 2.9 1.2 4.45 1.2h36.7c1.55 0 3.1-.4 4.45-1.2l-13.75-23.8z" fill="#2684fc"/>
    </svg>
  )
}

function getResourceIcon(type: ResourceFileType | string, url?: string) {
  if (isGoogleDriveUrl(url)) {
    return <GoogleDriveIcon className="w-4 h-4" />
  }
  if (type === 'telegram' || isTelegramUrl(url)) {
    return <Send className="w-4 h-4 text-[#229ED9]" />
  }
  switch (type.toLowerCase()) {
    case 'archive':
    case 'zip':
    case 'rar':
      return <Archive className="w-4 h-4 text-amber-400" />
    case 'pdf':
    case 'doc':
      return <FileText className="w-4 h-4 text-rose-400" />
    case 'preset':
    case '3d_model':
    case 'model':
      return <Box className="w-4 h-4 text-[#9ACD32]" />
    case 'image':
    case 'texture':
      return <ImageIcon className="w-4 h-4 text-sky-400" />
    default:
      return <File className="w-4 h-4 text-zinc-400" />
  }
}

/** "pdf" becomes "PDF" and "3d_model" becomes "3D model". */
function formatFileType(type: string): string {
  if (type.length <= 3) return type.toUpperCase()
  const words = type.replace(/_/g, ' ')
  return words.charAt(0).toUpperCase() + words.slice(1).replace(/^d /, 'D ')
}

function getResourceTypeBadge(type: ResourceFileType | string, url?: string) {
  if (isGoogleDriveUrl(url)) {
    return 'bg-blue-500/15 text-blue-400 border-blue-500/30 font-bold'
  }
  if (type === 'telegram' || isTelegramUrl(url)) {
    return 'bg-[#229ED9]/15 text-[#229ED9] border-[#229ED9]/30 font-bold'
  }
  switch (type.toLowerCase()) {
    case 'archive':
    case 'zip':
    case 'rar':
      return 'bg-amber-500/10 text-amber-400 border-amber-500/20'
    case 'pdf':
      return 'bg-rose-500/10 text-rose-400 border-rose-500/20'
    case 'preset':
    case '3d_model':
      return 'bg-[#9ACD32]/10 text-[#9ACD32] border-[#9ACD32]/20'
    case 'image':
      return 'bg-sky-500/10 text-sky-400 border-sky-500/20'
    default:
      return 'bg-zinc-800 text-zinc-400 border-zinc-700'
  }
}

export function LessonResourceDrawer({ resources, fallbackUrl, lessonTitle }: LessonResourceDrawerProps) {
  const hasResourcesList = Array.isArray(resources) && resources.length > 0
  
  const parseFallbackResources = (raw?: string | null) => {
    if (!raw || !raw.trim()) return []
    const lines = raw.split(/\n|;;/).map(l => l.trim()).filter(Boolean)
    return lines.map((line, idx) => {
      const parts = line.split('|')
      const url = parts[0].trim()
      const desc = parts.slice(1).join('|').trim()
      return { id: `fallback-${idx}`, url, desc }
    })
  }

  const parsedFallbackItems = parseFallbackResources(fallbackUrl)
  const hasFallback = parsedFallbackItems.length > 0

  if (!hasResourcesList && !hasFallback) {
    return null
  }

  const firstItemUrl = parsedFallbackItems[0]?.url || ""
  const isFallbackTelegram = isTelegramUrl(firstItemUrl)
  const isFallbackDrive = isGoogleDriveUrl(firstItemUrl)

  // Calculate total size if multiple resources exist
  const totalSizeMB = hasResourcesList 
    ? resources.reduce((acc, item) => acc + (Number(item.file_size_mb) || 0), 0)
    : 0

  return (
    <div className="border-t border-white/10 pt-5 space-y-4">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-[#9ACD32]/10 border border-[#9ACD32]/20 flex items-center justify-center">
            {isFallbackDrive ? (
              <GoogleDriveIcon className="w-4 h-4" />
            ) : isFallbackTelegram ? (
              <Send className="w-4 h-4 text-[#229ED9]" />
            ) : (
              <Download className="w-4 h-4 text-primary" style={{ color: '#9ACD32' }} />
            )}
          </div>
          <div>
            <h3 className="text-base font-semibold text-white flex flex-wrap items-center gap-2">
              Lesson files
              {isFallbackDrive ? (
                <span className="text-xs font-normal bg-blue-500/15 text-blue-400 border border-blue-500/30 px-2 py-0.5 rounded-full flex items-center gap-1">
                  <GoogleDriveIcon className="w-3 h-3" /> via Google Drive
                </span>
              ) : isFallbackTelegram ? (
                <span className="text-xs font-normal bg-[#229ED9]/15 text-[#229ED9] border border-[#229ED9]/30 px-2 py-0.5 rounded-full">
                  via Telegram
                </span>
              ) : null}
            </h3>
            <p className="text-xs text-zinc-500">
              {isFallbackDrive
                ? "Access project materials, 3D assets, and practice files directly on Google Drive."
                : isFallbackTelegram 
                ? "Access project files, .rar/.zip models, and resources directly on our Telegram channel."
                : "Download project files, presets, and reference guides for this module."
              }
            </p>
          </div>
        </div>

        {(parsedFallbackItems.length > 1 || (hasResourcesList && totalSizeMB > 0)) && (
          <span className="text-xs text-zinc-400 bg-zinc-900 border border-zinc-800 px-2.5 py-1 rounded-md self-start sm:self-auto">
            {parsedFallbackItems.length + (hasResourcesList ? resources.length : 0)} Attachment{parsedFallbackItems.length + (hasResourcesList ? resources.length : 0) > 1 ? 's' : ''}
          </span>
        )}
      </div>

      {/* Grid of Resource Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {/* 1. Multiple Admin Links / Files (parsedFallbackItems) */}
        {parsedFallbackItems.map((item, fIdx) => {
          const isItemTelegram = isTelegramUrl(item.url)
          const isItemDrive = isGoogleDriveUrl(item.url)

          return (
            <div 
              key={item.id || fIdx} 
              className={`p-4 bg-zinc-900/60 border ${isItemDrive ? 'border-blue-500/40 bg-blue-500/5 hover:border-blue-400' : isItemTelegram ? 'border-[#229ED9]/40 bg-[#229ED9]/5 hover:border-[#229ED9]' : 'border-white/10 hover:border-[#9ACD32]/40'} rounded-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 group transition-all`}
            >
              <div className="flex items-center gap-3 truncate pr-3">
                <div className={`w-11 h-11 rounded-xl ${isItemDrive ? 'bg-blue-500/10 border-blue-500/30' : isItemTelegram ? 'bg-[#229ED9]/15 border-[#229ED9]/30' : 'bg-zinc-950 border-zinc-800'} border flex items-center justify-center shrink-0`}>
                  {isItemDrive ? (
                    <GoogleDriveIcon className="w-5 h-5" />
                  ) : isItemTelegram ? (
                    <Send className="w-5 h-5 text-[#229ED9]" />
                  ) : (
                    <FolderArchive className="w-5 h-5 text-[#9ACD32]" />
                  )}
                </div>
                <div className="truncate">
                  <div className="flex items-center gap-2">
                    <h4 className="text-xs font-bold text-white truncate">
                      {item.desc || (isItemDrive
                        ? "Google Drive Course Materials"
                        : isItemTelegram 
                        ? "Private Telegram Resource Channel"
                        : decodeURIComponent(item.url.split('/').pop() || "Lesson Attachment / Resources"))
                      }
                    </h4>
                    {isItemDrive ? (
                      <span className="text-xs font-bold px-2 py-0.5 rounded border bg-blue-500/15 text-blue-400 border-blue-500/30">
                        Google Drive
                      </span>
                    ) : isItemTelegram ? (
                      <span className="text-xs font-bold px-2 py-0.5 rounded border bg-[#229ED9]/15 text-[#229ED9] border-[#229ED9]/30">
                        Telegram
                      </span>
                    ) : null}
                  </div>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    {item.desc
                      ? `Access & download materials for ${lessonTitle || "this lesson"}`
                      : isItemDrive
                      ? `Download practice files, assets & project materials for ${lessonTitle || "this lesson"}`
                      : isItemTelegram 
                      ? `Join channel to download .rar, .zip & 3D models for ${lessonTitle || "this lesson"}`
                      : `Attached Resource File for ${lessonTitle || "Module"}`
                    }
                  </p>
                </div>
              </div>

              <a 
                href={item.url} 
                target="_blank" 
                rel="noreferrer"
                {...(!isItemTelegram && !isItemDrive ? { download: true } : {})}
                className={`px-4 py-2.5 rounded-xl shrink-0 flex items-center justify-center gap-2 text-xs font-bold transition-all w-full sm:w-auto ${
                  isItemDrive
                    ? 'bg-blue-600 text-white hover:bg-blue-500 shadow-md shadow-blue-600/25'
                    : isItemTelegram
                    ? 'bg-[#229ED9] text-white hover:bg-[#1d88bc] shadow-md shadow-[#229ED9]/25'
                    : 'bg-[#9ACD32]/10 text-[#9ACD32] border border-[#9ACD32]/20 hover:bg-[#9ACD32] hover:text-black'
                }`}
              >
                {isItemDrive ? (
                  <>
                    <GoogleDriveIcon className="w-4 h-4" />
                    <span>Open Drive</span>
                  </>
                ) : isItemTelegram ? (
                  <>
                    <Send className="w-4 h-4" />
                    <span>Open Telegram</span>
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" />
                    <span>Download</span>
                  </>
                )}
              </a>
            </div>
          )
        })}

        {/* 2. Additional Resource Items (if any) */}
        {hasResourcesList && resources.map((item, idx) => {
          const isItemTelegram = item.file_type === 'telegram' || isTelegramUrl(item.download_url)
          return (
            <div 
              key={item.resource_id || idx}
              className={`p-3.5 bg-zinc-900/50 border ${isItemTelegram ? 'border-[#229ED9]/30 hover:border-[#229ED9]' : 'border-white/10 hover:border-[#9ACD32]/40'} rounded-xl flex items-center justify-between group transition-all backdrop-blur-sm shadow-sm`}
            >
              <div className="flex items-center gap-3 truncate pr-3">
                {/* File Type Icon Container */}
                <div className={`w-10 h-10 rounded-lg ${isItemTelegram ? 'bg-[#229ED9]/10 border-[#229ED9]/30' : 'bg-zinc-950 border-zinc-800'} border flex items-center justify-center shrink-0 transition-colors`}>
                  {getResourceIcon(item.file_type, item.download_url)}
                </div>

                <div className="truncate space-y-0.5">
                  <h4 className="text-xs font-semibold text-white truncate group-hover:text-[#9ACD32] transition-colors">
                    {item.title}
                  </h4>
                  <div className="flex items-center gap-2">
                    <span className={`text-xs px-1.5 py-0.2 rounded border ${getResourceTypeBadge(item.file_type, item.download_url)}`}>
                      {isItemTelegram ? 'Telegram' : formatFileType(item.file_type)}
                    </span>
                    {item.file_size_mb > 0 && (
                      <span className="text-xs text-zinc-500">
                        {item.file_size_mb} MB
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Action Button */}
              <a 
                href={item.download_url} 
                target="_blank" 
                rel="noreferrer"
                {...(!isItemTelegram ? { download: true } : {})}
                className={`p-2.5 rounded-lg shrink-0 flex items-center gap-1.5 text-xs font-semibold transition-all ${
                  isItemTelegram
                    ? 'bg-[#229ED9] text-white hover:bg-[#1d88bc] shadow-sm shadow-[#229ED9]/20'
                    : 'bg-[#9ACD32]/10 text-[#9ACD32] border border-[#9ACD32]/20 hover:bg-[#9ACD32] hover:text-black'
                }`}
                title={isItemTelegram ? `Open ${item.title} on Telegram` : `Download ${item.title}`}
              >
                {isItemTelegram ? <Send className="w-4 h-4" /> : <Download className="w-4 h-4" />}
                <span className="hidden xl:inline">{isItemTelegram ? 'Telegram' : 'Download'}</span>
              </a>
            </div>
          )
        })}
      </div>
    </div>
  )
}
