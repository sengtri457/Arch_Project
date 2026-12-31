"use client"

import { useState, type FormEvent } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { inputClass, primaryButton, secondaryButton } from "@/components/play/play-config"
import { Notice } from "@/components/play/play-ui"
import { fetchJson } from "@/lib/fetch-json"
import { getJamPhase, JAM_HOURS, nextWeekendStart, VOTING_HOURS } from "@/lib/gamification/jams"
import { cn } from "@/lib/utils"

interface AdminJam {
  jam_id: string
  title: string
  brief: string
  reference_image_url: string | null
  starts_at: string
  ends_at: string
  is_published: boolean
  winner_entry_id: string | null
  entries: { entry_id: string; title: string; image_url: string; is_hidden: boolean; author: string; votes: number }[]
}

/** Date in the "YYYY-MM-DDTHH:mm" form that a datetime-local input needs, in the admin's own time zone. */
function toLocalInput(date: Date): string {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

function emptyForm() {
  return {
    jam_id: "",
    title: "",
    brief: "",
    reference_image_url: "",
    starts_at: toLocalInput(nextWeekendStart(Date.now())),
    is_published: true,
  }
}

export function JamsPanel() {
  const queryClient = useQueryClient()
  const [form, setForm] = useState(emptyForm)
  const { data, error, isLoading, dataUpdatedAt } = useQuery({
    queryKey: ["admin", "jams"],
    queryFn: () => fetchJson<{ jams: AdminJam[] }>("/api/admin/jams"),
  })
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["play"] })
    return queryClient.invalidateQueries({ queryKey: ["admin", "jams"] })
  }
  const save = useMutation({
    mutationFn: () =>
      fetchJson("/api/admin/jams", {
        method: "PUT",
        body: { ...form, starts_at: new Date(form.starts_at).toISOString() },
      }),
    onSuccess: () => {
      setForm(emptyForm())
      return refresh()
    },
  })
  const act = useMutation({
    mutationFn: (body: { action: "pick_winner" | "set_hidden"; entry_id: string; hidden?: boolean }) =>
      fetchJson("/api/admin/jams", { method: "POST", body }),
    onSuccess: refresh,
  })
  const remove = useMutation({
    mutationFn: (id: string) => fetchJson(`/api/admin/jams?jamId=${id}`, { method: "DELETE" }),
    onSuccess: refresh,
  })
  const actionError = act.error ?? remove.error

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-2xl font-bold text-white">Render Jams</h2>
        <p className="mt-1 max-w-xl text-sm text-zinc-400">
          Each jam stays open for {JAM_HOURS} hours. Voting then runs for {VOTING_HOURS} hours, or until you pick a winner.
          When nothing is planned, the site adds a jam for the coming weekend. Edit it to change the brief, or untick
          &quot;Show to students&quot; to skip that week.
        </p>
      </div>

      <form
        className="grid gap-4 rounded-xl border border-zinc-800 p-5 md:grid-cols-2"
        onSubmit={(e: FormEvent) => {
          e.preventDefault()
          save.mutate()
        }}
      >
        <h3 className="font-bold text-white md:col-span-2">{form.jam_id ? "Edit jam" : "New jam"}</h3>
        <label className="text-sm text-zinc-300">
          Title
          <input className={cn(inputClass, "mt-1.5")} required maxLength={120} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
        </label>
        <label className="text-sm text-zinc-300">
          Starts (your local time)
          <input className={cn(inputClass, "mt-1.5 [color-scheme:dark]")} type="datetime-local" required value={form.starts_at} onChange={(e) => setForm({ ...form, starts_at: e.target.value })} />
        </label>
        <label className="text-sm text-zinc-300 md:col-span-2">
          Brief
          <textarea className={cn(inputClass, "mt-1.5 min-h-28")} required maxLength={4000} value={form.brief} onChange={(e) => setForm({ ...form, brief: e.target.value })} />
        </label>
        <label className="text-sm text-zinc-300 md:col-span-2">
          Reference image link (optional, https)
          <input className={cn(inputClass, "mt-1.5")} type="url" value={form.reference_image_url} onChange={(e) => setForm({ ...form, reference_image_url: e.target.value })} />
        </label>
        <label className="flex min-h-11 items-center gap-3 text-sm text-zinc-200">
          <input type="checkbox" className="h-5 w-5 accent-[#9ACD32]" checked={form.is_published} onChange={(e) => setForm({ ...form, is_published: e.target.checked })} />
          Show to students
        </label>
        <div className="flex gap-3 md:justify-end">
          {form.jam_id && (
            <button type="button" className={secondaryButton} onClick={() => setForm(emptyForm())}>
              Cancel
            </button>
          )}
          <button type="submit" className={primaryButton} disabled={save.isPending}>
            {save.isPending ? "Saving..." : form.jam_id ? "Save jam" : "Create jam"}
          </button>
        </div>
        {save.error && (
          <div className="md:col-span-2">
            <Notice tone="error">{save.error.message}</Notice>
          </div>
        )}
      </form>

      {error && <Notice tone="error">{error.message}</Notice>}
      {actionError && <Notice tone="error">{actionError.message}</Notice>}
      {isLoading && <div role="status" aria-label="Loading" className="h-60 animate-pulse rounded-xl bg-zinc-900" />}
      {data?.jams.length === 0 && <Notice>No jams yet. Create the first one above.</Notice>}

      <ul className="space-y-5">
        {data?.jams.map((jam) => {
          const phase = getJamPhase(jam, dataUpdatedAt)
          const canPick = phase === "voting" || phase === "closed"
          return (
            <li key={jam.jam_id} className="rounded-xl border border-zinc-800 p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-lg font-bold text-white">{jam.title}</h3>
                  <p className="text-sm text-zinc-400">
                    {jam.is_published ? phase : "draft"}, {new Date(jam.starts_at).toLocaleString()} to {new Date(jam.ends_at).toLocaleString()}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    className={cn(secondaryButton, "px-4")}
                    onClick={() =>
                      setForm({
                        jam_id: jam.jam_id,
                        title: jam.title,
                        brief: jam.brief,
                        reference_image_url: jam.reference_image_url ?? "",
                        starts_at: toLocalInput(new Date(jam.starts_at)),
                        is_published: jam.is_published,
                      })
                    }
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className={cn(secondaryButton, "px-4 hover:border-red-400 hover:text-red-300")}
                    disabled={remove.isPending}
                    onClick={() => {
                      if (window.confirm(`Delete "${jam.title}" with its ${jam.entries.length} entries and all votes?`)) remove.mutate(jam.jam_id)
                    }}
                  >
                    Delete
                  </button>
                </div>
              </div>
              {jam.entries.length === 0 ? (
                <p className="mt-4 text-sm text-zinc-500">No entries yet.</p>
              ) : (
                <ul className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  {jam.entries.map((entry) => {
                    const isWinner = jam.winner_entry_id === entry.entry_id
                    return (
                      <li key={entry.entry_id} className={cn("overflow-hidden rounded-xl border border-zinc-800", isWinner && "border-[#9ACD32]", entry.is_hidden && "opacity-60")}>
                        <img src={entry.image_url} alt={`${entry.title} by ${entry.author}`} loading="lazy" className="aspect-video w-full object-cover" />
                        <div className="space-y-3 p-4">
                          <div>
                            <p className="truncate font-semibold text-white">{entry.title}</p>
                            <p className="text-sm text-zinc-400">
                              {entry.author}, {entry.votes} {entry.votes === 1 ? "vote" : "votes"}
                              {isWinner && <span className="font-semibold text-[#9ACD32]"> (winner)</span>}
                            </p>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {canPick && !isWinner && !entry.is_hidden && (
                              <button type="button" className={cn(primaryButton, "px-4")} disabled={act.isPending} onClick={() => act.mutate({ action: "pick_winner", entry_id: entry.entry_id })}>
                                Pick winner
                              </button>
                            )}
                            {!isWinner && (
                              <button type="button" className={cn(secondaryButton, "px-4")} disabled={act.isPending} onClick={() => act.mutate({ action: "set_hidden", entry_id: entry.entry_id, hidden: !entry.is_hidden })}>
                                {entry.is_hidden ? "Show" : "Hide"}
                              </button>
                            )}
                          </div>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
