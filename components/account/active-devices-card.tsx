"use client"

import { useState } from "react"
import { Laptop, Loader2, Monitor, Smartphone, Tablet } from "lucide-react"
import { useActiveDevices, useRevokeDevice, type ActiveDevice } from "@/lib/react-query/hooks/use-devices"
import { getDeviceId } from "@/lib/device"
import { cn } from "@/lib/utils"
import { dangerClass, FeedbackText, outlineClass, SettingsSection, type Feedback } from "./settings-ui"

const MAX_DEVICES = 2

function getDeviceIcon(device: ActiveDevice) {
  const text = `${device.device_name || ""} ${device.user_agent || ""}`.toLowerCase()
  if (/ipad|tablet/.test(text)) return Tablet
  if (/iphone|android|mobile/.test(text)) return Smartphone
  if (/mac|laptop/.test(text)) return Laptop
  return Monitor
}

function formatLastActive(dateString: string): string {
  const minutes = Math.floor((Date.now() - new Date(dateString).getTime()) / 60_000)
  if (Number.isNaN(minutes)) return "Used recently"
  if (minutes < 1) return "Used just now"
  if (minutes < 60) return `Used ${minutes} min ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `Used ${hours} ${hours === 1 ? "hour" : "hours"} ago`
  const days = Math.floor(hours / 24)
  return days === 1 ? "Used yesterday" : `Used ${days} days ago`
}

export function ActiveDevicesCard({ userId }: { userId: string }) {
  const { data: devices = [], isLoading, error, refetch } = useActiveDevices(userId)
  const remove = useRevokeDevice(userId)
  const [askingId, setAskingId] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<Feedback>(null)
  const currentDeviceId = getDeviceId()

  const handleRemove = async (device: ActiveDevice) => {
    setFeedback(null)
    try {
      await remove.mutateAsync(device.id)
      setFeedback({ kind: "ok", text: `${device.device_name || "Device"} removed.` })
    } catch (err: any) {
      setFeedback({ kind: "error", text: err.message || "We could not remove this device. Try again." })
    } finally {
      setAskingId(null)
    }
  }

  return (
    <SettingsSection
      id="devices"
      title="Your devices"
      text={`You can watch lessons on ${MAX_DEVICES} devices. Remove one to make room for another.`}
    >
      {isLoading ? (
        <div role="status" className="h-20 animate-pulse rounded-[6px] bg-white/5">
          <span className="sr-only">Loading your devices</span>
        </div>
      ) : error ? (
        <div role="alert" className="flex flex-wrap items-center gap-4 text-sm text-red-300">
          We could not load your devices.
          <button type="button" className={outlineClass} onClick={() => void refetch()}>Try again</button>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-3 text-sm text-zinc-300">
            <span className="flex gap-1" aria-hidden="true">
              {Array.from({ length: MAX_DEVICES }, (_, i) => (
                <span key={i} className={cn("h-2 w-8 rounded-full", i < devices.length ? "bg-[#9ACD32]" : "bg-white/15")} />
              ))}
            </span>
            {devices.length} of {MAX_DEVICES} devices used
          </div>

          {devices.length === 0 ? (
            <p className="mt-4 text-sm leading-relaxed text-zinc-400">
              No devices yet. This device is added when you watch your first lesson.
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-white/10 rounded-[6px] border border-white/10">
              {devices.map((device) => {
                const Icon = getDeviceIcon(device)
                const asking = askingId === device.id
                const name = device.device_name || "Unknown device"
                return (
                  <li key={device.id} className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
                    <div className="flex min-w-0 flex-1 items-center gap-4">
                      <Icon className="size-6 shrink-0 text-zinc-300" aria-hidden="true" />
                      <div className="min-w-0">
                        <p className="font-medium text-white">{name}</p>
                        <p className="text-sm text-zinc-400">
                          {device.device_id === currentDeviceId && <span className="text-[#9ACD32]">This device. </span>}
                          {formatLastActive(device.last_active_at)}
                          {device.ip_address && <span className="break-all">, IP {device.ip_address}</span>}
                        </p>
                      </div>
                    </div>
                    {asking ? (
                      <div className="flex gap-2">
                        <button type="button" autoFocus className={dangerClass} disabled={remove.isPending} onClick={() => void handleRemove(device)}>
                          {remove.isPending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                          Yes, remove
                        </button>
                        <button type="button" className={outlineClass} disabled={remove.isPending} onClick={() => setAskingId(null)}>
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        aria-label={`Remove ${name}`}
                        className={cn(outlineClass, "self-start sm:self-center")}
                        onClick={() => {
                          setFeedback(null)
                          setAskingId(device.id)
                        }}
                      >
                        Remove
                      </button>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </>
      )}
      <FeedbackText feedback={feedback} />
    </SettingsSection>
  )
}
