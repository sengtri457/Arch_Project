"use client"

import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { inputClass, primaryButton } from "@/components/play/play-config"
import { Notice } from "@/components/play/play-ui"
import { fetchJson } from "@/lib/fetch-json"

/** Telegram group link of one course. It sits inside the course form, so it saves with its own button. */
export function CourseTelegramField({ courseId }: { courseId: string }) {
  const queryClient = useQueryClient()
  const queryKey = ["admin", "course-telegram", courseId]
  const [draft, setDraft] = useState<string | null>(null)
  const { data, error, isLoading } = useQuery({
    queryKey,
    queryFn: () => fetchJson<{ url: string }>(`/api/admin/courses/telegram?courseId=${courseId}`),
  })
  const save = useMutation({
    mutationFn: (url: string) =>
      fetchJson<{ url: string }>("/api/admin/courses/telegram", { method: "PUT", body: { courseId, url } }),
    onSuccess: (saved) => {
      queryClient.setQueryData(queryKey, saved)
      setDraft(null)
    },
  })
  const value = draft ?? data?.url ?? ""

  return (
    <section className="space-y-3 border-t border-zinc-800 pt-6" aria-labelledby="telegram-group-title">
      <h3 id="telegram-group-title" className="text-base font-bold text-white">Telegram group</h3>
      <p id="telegram-group-help" className="text-sm text-zinc-400">
        Students who have this course see a button for this group on their dashboard. Leave it empty to remove the button.
      </p>
      <div className="flex flex-col gap-3 sm:flex-row">
        <input
          type="url"
          aria-labelledby="telegram-group-title"
          aria-describedby="telegram-group-help"
          className={inputClass}
          placeholder="https://t.me/+..."
          disabled={isLoading || Boolean(error)}
          value={value}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return
            event.preventDefault()
            if (draft !== null) save.mutate(value)
          }}
        />
        <button type="button" className={`${primaryButton} shrink-0`} disabled={draft === null || save.isPending} onClick={() => save.mutate(value)}>
          {save.isPending ? "Saving" : "Save link"}
        </button>
      </div>
      {(error || save.error) && <Notice tone="error">{(error || save.error)?.message}</Notice>}
      {save.isSuccess && draft === null && <Notice tone="success">{save.data.url ? "Link saved." : "Link removed."}</Notice>}
    </section>
  )
}
