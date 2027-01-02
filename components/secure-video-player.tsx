"use client"

import { useState, useEffect, useRef, type CSSProperties } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Play, Pause, Volume2, VolumeX, Maximize } from "lucide-react"
import { MotionPreferences } from "@/components/reveal"
import { cn } from "@/lib/utils"

const CONTROL_CLASS =
  "flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-white transition-colors hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-primary"
const RANGE_CLASS =
  "block h-1.5 w-full cursor-pointer appearance-none rounded-full focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary [&::-webkit-slider-thumb]:size-3.5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:transition-transform hover:[&::-webkit-slider-thumb]:scale-125 [&::-moz-range-thumb]:size-3.5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-white"

/** Lime up to the current value, grey after it. */
function rangeFill(ratio: number): CSSProperties {
  const pct = Math.min(100, Math.max(0, ratio * 100))
  return { background: `linear-gradient(to right, var(--primary) ${pct}%, rgb(255 255 255 / 0.25) ${pct}%)` }
}

interface SecureVideoPlayerProps {
  videoUrl: string
  userEmail: string
  userId: string
  format?: 'hls' | 'direct'
  poster?: string
  onTimeUpdate?: (currentTime: number, duration: number) => void
  onEnded?: () => void
}

export function SecureVideoPlayer({
  videoUrl,
  userEmail,
  userId,
  format,
  poster,
  onTimeUpdate,
  onEnded
}: SecureVideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  
  // Watermark States
  const [watermarkPos, setWatermarkPos] = useState({ top: "20%", left: "20%" })
  
  // Player Controls States
  const [isPlaying, setIsPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [volume, setVolume] = useState(1)
  const [isMuted, setIsMuted] = useState(false)
  const [streamError, setStreamError] = useState<{ details: string; responseCode?: number } | null>(null)

  // Floating Watermark Position Loop
  useEffect(() => {
    const moveWatermark = () => {
      // Calculate random percentages leaving a margin so it doesn't clip off the screen edge
      const randomTop = Math.floor(Math.random() * 70) + 10 // 10% to 80%
      const randomLeft = Math.floor(Math.random() * 60) + 10 // 10% to 70%
      setWatermarkPos({
        top: `${randomTop}%`,
        left: `${randomLeft}%`
      })
    }

    // Move watermark immediately, then repeat every 12 seconds
    moveWatermark()
    const interval = setInterval(moveWatermark, 12000)
    return () => clearInterval(interval)
  }, [])

  // Anti-Inspection Keyboard Shortcut Guard
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === "F12" ||
        (e.ctrlKey && e.shiftKey && (e.key === "I" || e.key === "i" || e.key === "J" || e.key === "j")) ||
        (e.ctrlKey && (e.key === "U" || e.key === "u" || e.key === "S" || e.key === "s")) ||
        (e.metaKey && e.altKey && (e.key === "I" || e.key === "i" || e.key === "J" || e.key === "j" || e.key === "C" || e.key === "c"))
      ) {
        e.preventDefault()
        e.stopPropagation()
      }
    }

    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [])

  // HLS streams are attached imperatively via hls.js; direct files use the declarative src attribute
  const isHlsStream = format === 'hls' && videoUrl.includes('.m3u8')

  useEffect(() => {
    if (!isHlsStream) return

    const video = videoRef.current
    if (!video || !videoUrl) return

    setCurrentTime(0)
    setDuration(0)
    setStreamError(null)

    let destroyed = false
    let instance: { destroy: () => void } | null = null
    let networkRetries = 0

    import('hls.js').then(({ default: Hls }) => {
      if (destroyed || !videoRef.current) return

      if (!Hls.isSupported()) {
        video.src = videoUrl
        return
      }

      const hls = new Hls({ capLevelToPlayerSize: true })
      instance = hls
      let loggedMinorIssue = false
      hls.loadSource(videoUrl)
      hls.attachMedia(video)
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (!data.fatal) {
          if (!loggedMinorIssue) {
            loggedMinorIssue = true
            console.warn("[HLS minor]", String(data.details), "- recovered automatically")
          }
          return
        }

        console.error(
          '[HLS error]',
          String(data.type),
          '|',
          String(data.details),
          '| http:',
          data.response?.code ?? 'n/a',
          '| fatal:',
          Boolean(data.fatal),
          '|',
          data.url || videoUrl
        )

        if (!data.fatal) return

        if (data.type === Hls.ErrorTypes.NETWORK_ERROR && data.response?.code !== 404 && networkRetries < 3) {
          networkRetries += 1
          hls.startLoad()
          return
        }

        // If HLS playlist returned 404, try loading direct MP4 file fallback before giving up
        if (data.response?.code === 404 && videoUrl.includes('/playlist.m3u8')) {
          const mp4Url = videoUrl.replace('/playlist.m3u8', '/play_720p.mp4')
          hls.destroy()
          if (instance === hls) instance = null
          video.src = mp4Url
          video.play().catch(() => {
            setStreamError({
              details: "Video GUID not found on Bunny CDN (HTTP 404). Please check Bunny Stream upload status or edit video URL in Admin Panel.",
              responseCode: 404
            })
          })
          return
        }

        if (data.response?.code === 403) {
          setStreamError({
            details: "Bunny Stream Token Authentication Mismatch (HTTP 403 Forbidden). Your BUNNY_STREAM_TOKEN_SECURITY_KEY in Vercel environment variables does not match Bunny Stream Security settings, or BUNNY_STREAM_BIND_TOKEN_IP is enabled.",
            responseCode: 403
          })
          hls.destroy()
          if (instance === hls) instance = null
          return
        }

        setStreamError({
          details: String(data.details ?? 'unknown'),
          responseCode: data.response?.code
        })
        hls.destroy()
        if (instance === hls) instance = null
      })
    })

    return () => {
      destroyed = true
      if (instance) {
        instance.destroy()
        instance = null
      }
    }
  }, [videoUrl, isHlsStream])

  // A cached video may already have its length before onLoadedMetadata is attached
  useEffect(() => {
    const video = videoRef.current
    if (video && video.readyState >= 1 && Number.isFinite(video.duration)) setDuration(video.duration)
  }, [videoUrl])

  // Video Time & Progress Updates
  const handleTimeUpdate = () => {
    if (!videoRef.current) return
    const current = videoRef.current.currentTime
    const total = videoRef.current.duration || 0
    setCurrentTime(current)
    // Metadata can load before React attaches its handlers, so read the length here too
    if (Number.isFinite(total)) setDuration(total)
    if (onTimeUpdate) {
      onTimeUpdate(current, total)
    }
  }

  const handleLoadedMetadata = () => {
    if (!videoRef.current) return
    setDuration(videoRef.current.duration || 0)
  }

  // Playback Control Handlers
  const togglePlay = () => {
    if (!videoRef.current) return
    if (isPlaying) {
      videoRef.current.pause()
      setIsPlaying(false)
    } else {
      videoRef.current.play().then(() => {
        setIsPlaying(true)
      }).catch((err: DOMException) => {
        if (err.name === 'AbortError') {
          console.warn('Play request interrupted (benign):', err.message)
          return
        }
        console.error("Error playing video:", err)
      })
    }
  }

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!videoRef.current) return
    const newTime = parseFloat(e.target.value)
    videoRef.current.currentTime = newTime
    setCurrentTime(newTime)
  }

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!videoRef.current) return
    const newVolume = parseFloat(e.target.value)
    videoRef.current.volume = newVolume
    setVolume(newVolume)
    setIsMuted(newVolume === 0)
  }

  const toggleMute = () => {
    if (!videoRef.current) return
    const newMuteState = !isMuted
    videoRef.current.muted = newMuteState
    setIsMuted(newMuteState)
  }

  const handleFullscreen = () => {
    if (!videoRef.current) return
    if (videoRef.current.requestFullscreen) {
      videoRef.current.requestFullscreen()
    }
  }

  // Format seconds to MM:SS
  const formatTime = (timeInSeconds: number) => {
    if (isNaN(timeInSeconds)) return "0:00"
    const minutes = Math.floor(timeInSeconds / 60)
    const seconds = Math.floor(timeInSeconds % 60)
    return `${minutes}:${seconds < 10 ? "0" : ""}${seconds}`
  }

  if (!videoUrl) {
    return (
      <div className="relative w-full aspect-video bg-black rounded-xl overflow-hidden flex flex-col items-center justify-center p-6 text-center border border-zinc-800">
        {poster && (
          <img src={poster} alt="" className="absolute inset-0 w-full h-full object-cover opacity-20" />
        )}
        <div className="relative z-10 space-y-2">
          <p className="text-sm font-semibold text-zinc-300">Video Stream Unavailable</p>
          <p className="text-xs text-zinc-500">The requested video stream could not be loaded or processed.</p>
        </div>
      </div>
    )
  }

  return (
    <MotionPreferences>
      <div className="relative w-full aspect-video overflow-hidden rounded-2xl bg-black group">

        {/* 1. Dynamic Floating Anti-Piracy Watermark */}
        <div
          className="absolute z-20 pointer-events-none select-none text-white/10 text-xs sm:text-sm font-semibold tracking-wider transition-all duration-1000 ease-in-out bg-black/20 backdrop-blur-[1px] px-3 py-1.5 rounded"
          style={{
            top: watermarkPos.top,
            left: watermarkPos.left,
            textShadow: "1px 1px 2px rgba(0,0,0,0.8)"
          }}
        >
          {userEmail} ({userId.substring(0, 8)})
        </div>

        {streamError && (
          <div className="absolute inset-0 z-30 bg-black/95 flex flex-col items-center justify-center gap-3 text-center px-6">
            <div className="w-12 h-12 rounded-full bg-red-950/40 border border-red-900/50 flex items-center justify-center text-red-400 mb-1">
              <span className="text-xl font-bold">!</span>
            </div>
            <p className="text-sm font-bold text-red-400">Video Stream Unavailable</p>
            <p className="text-xs text-zinc-300 max-w-lg leading-relaxed">{streamError.details}</p>
            <div className="text-[11px] text-zinc-500 bg-zinc-900/80 p-3 rounded-lg border border-zinc-800 max-w-md space-y-1 text-left mt-1">
              <p className="text-zinc-400 font-bold">How to fix this</p>
              <p>1. Ensure video is uploaded to Bunny Stream library</p>
              <p>2. Copy the valid Bunny Video GUID or YouTube / Vimeo URL</p>
              <p>3. Update lesson video link in <span className="text-zinc-300">Admin Panel &gt; Courses</span></p>
            </div>
          </div>
        )}

        {/* 2. Video Player Element */}
        <video
          ref={videoRef}
          src={isHlsStream ? undefined : videoUrl}
          poster={poster}
          className="w-full h-full object-contain cursor-pointer"
          onClick={togglePlay}
          onTimeUpdate={handleTimeUpdate}
          onLoadedMetadata={handleLoadedMetadata}
          onEnded={onEnded}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onError={(e) => {
            const mediaError = (e.currentTarget as HTMLVideoElement).error
            if (mediaError) {
              console.warn("[Video element error]", mediaError.code, mediaError.message)
              const details = mediaError.message.includes("Format error") || mediaError.code === 4
                ? "The video server returned a 404 Not Found error (or invalid media stream). The video file has not been uploaded to Bunny Stream yet or is missing."
                : mediaError.message
              setStreamError({ details, responseCode: 404 })
            }
          }}
          onContextMenu={(e) => e.preventDefault()}
          controlsList="nodownload noplaybackrate noremoteplayback"
          disablePictureInPicture
          playsInline
        />

        {/* Large play button while the video is paused */}
        <AnimatePresence>
          {!isPlaying && !streamError && (
            <motion.button
              type="button"
              onClick={togglePlay}
              aria-label="Play video"
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1, transition: { type: "spring", stiffness: 300, damping: 20 } }}
              exit={{ opacity: 0, scale: 1.25, transition: { duration: 0.2 } }}
              whileHover={{ scale: 1.08 }}
              whileTap={{ scale: 0.95 }}
              className="absolute inset-0 z-10 m-auto flex size-16 cursor-pointer items-center justify-center rounded-full bg-primary text-black shadow-lg shadow-black/40 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white sm:size-20"
            >
              <Play className="ml-1 size-7 fill-current sm:size-8" aria-hidden="true" />
            </motion.button>
          )}
        </AnimatePresence>

        {/* 3. Custom Controller Bar UI: stays visible while paused or when a control has focus */}
        <div
          className={cn(
            "absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-4 pb-3 pt-14 transition-opacity duration-300 focus-within:opacity-100 group-hover:opacity-100 sm:px-5",
            isPlaying && "opacity-0"
          )}
        >
          <input
            type="range"
            min={0}
            max={duration || 100}
            step="any"
            value={currentTime}
            onChange={handleSeek}
            aria-label="Seek"
            aria-valuetext={`${formatTime(currentTime)} of ${formatTime(duration)}`}
            className={RANGE_CLASS}
            style={rangeFill(duration > 0 ? currentTime / duration : 0)}
          />
          <div className="mt-1 flex items-center gap-1">
            <button type="button" onClick={togglePlay} aria-label={isPlaying ? "Pause" : "Play"} className={CONTROL_CLASS}>
              {isPlaying ? <Pause className="size-5 fill-current" /> : <Play className="size-5 fill-current" />}
            </button>
            <button type="button" onClick={toggleMute} aria-label={isMuted ? "Unmute" : "Mute"} className={CONTROL_CLASS}>
              {isMuted ? <VolumeX className="size-5" /> : <Volume2 className="size-5" />}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={isMuted ? 0 : volume}
              onChange={handleVolumeChange}
              aria-label="Volume"
              className={cn(RANGE_CLASS, "hidden w-20 sm:block")}
              style={rangeFill(isMuted ? 0 : volume)}
            />
            <span className="ml-2 text-sm tabular-nums text-zinc-200">
              {formatTime(currentTime)} / {formatTime(duration)}
            </span>
            <button type="button" onClick={handleFullscreen} aria-label="Full screen" className={cn(CONTROL_CLASS, "ml-auto")}>
              <Maximize className="size-5" />
            </button>
          </div>
        </div>
      </div>
    </MotionPreferences>
  )
}
