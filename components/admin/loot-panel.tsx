"use client"

import { useState, type FormEvent } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { inputClass, primaryButton, secondaryButton } from "@/components/play/play-config"
import { Notice } from "@/components/play/play-ui"
import { fetchJson } from "@/lib/fetch-json"
import { cn } from "@/lib/utils"

interface LootRow {
  loot_id: string
  module_id: string
  title: string
  description: string | null
  file_type: string
  asset_url: string
  is_published: boolean
}

interface LootData {
  courses: { course_id: string; title: string }[]
  modules: { module_id: string; course_id: string; title: string; order_index: number }[]
  loot: LootRow[]
}

const EMPTY = { loot_id: "", module_id: "", title: "", description: "", file_type: "archive", asset_url: "", is_published: true }

export function LootPanel() {
  const queryClient = useQueryClient()
  const [form, setForm] = useState(EMPTY)
  const { data, error, isLoading } = useQuery({
    queryKey: ["admin", "loot"],
    queryFn: () => fetchJson<LootData>("/api/admin/loot"),
  })
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["admin", "loot"] })
  const save = useMutation({
    mutationFn: () => fetchJson("/api/admin/loot", { method: "PUT", body: form }),
    onSuccess: () => {
      setForm(EMPTY)
      return refresh()
    },
  })
  const remove = useMutation({
    mutationFn: (id: string) => fetchJson(`/api/admin/loot?lootId=${id}`, { method: "DELETE" }),
    onSuccess: (_data, id) => {
      if (form.loot_id === id) setForm(EMPTY)
      return refresh()
    },
  })

  const chapterName = (moduleId: string) => {
    const mod = data?.modules.find((m) => m.module_id === moduleId)
    const course = data?.courses.find((c) => c.course_id === mod?.course_id)
    return mod ? `${course?.title ?? "Course"}: ${mod.title}` : "Unknown chapter"
  }

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-2xl font-bold text-white">Asset Loot</h2>
        <p className="mt-1 max-w-xl text-sm text-zinc-400">
          Attach a file to a chapter. Students can open it after they finish that chapter. Anyone who has the direct link can open the file, so avoid links you share elsewhere.
        </p>
      </div>
      {error && <Notice tone="error">{error.message}</Notice>}
      {isLoading && <div role="status" aria-label="Loading" className="h-60 animate-pulse rounded-xl bg-zinc-900" />}
      {data && data.modules.length === 0 && <Notice>Add a chapter to a course first. Then you can attach files here.</Notice>}

      {data && data.modules.length > 0 && (
        <form
          className="grid gap-4 rounded-xl border border-zinc-800 p-5 md:grid-cols-2"
          onSubmit={(e: FormEvent) => {
            e.preventDefault()
            save.mutate()
          }}
        >
          <h3 className="font-bold text-white md:col-span-2">{form.loot_id ? "Edit file" : "Add a file"}</h3>
          <label className="text-sm text-zinc-300">
            Chapter
            <select className={cn(inputClass, "mt-1.5")} required value={form.module_id} onChange={(e) => setForm({ ...form, module_id: e.target.value })}>
              <option value="">Choose a chapter</option>
              {data.courses.map((course) => {
                const modules = data.modules.filter((m) => m.course_id === course.course_id)
                return (
                  modules.length > 0 && (
                    <optgroup key={course.course_id} label={course.title}>
                      {modules.map((m) => (
                        <option key={m.module_id} value={m.module_id}>
                          {m.order_index}. {m.title}
                        </option>
                      ))}
                    </optgroup>
                  )
                )
              })}
            </select>
          </label>
          <label className="text-sm text-zinc-300">
            Title
            <input className={cn(inputClass, "mt-1.5")} required maxLength={120} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          </label>
          <label className="text-sm text-zinc-300">
            File link (https)
            <input className={cn(inputClass, "mt-1.5")} type="url" required value={form.asset_url} onChange={(e) => setForm({ ...form, asset_url: e.target.value })} />
          </label>
          <label className="text-sm text-zinc-300">
            File type
            <select className={cn(inputClass, "mt-1.5")} value={form.file_type} onChange={(e) => setForm({ ...form, file_type: e.target.value })}>
              <option value="archive">Zip or model pack</option>
              <option value="preset">Preset</option>
              <option value="pdf">PDF</option>
              <option value="image">Image</option>
              <option value="generic">Other</option>
            </select>
          </label>
          <label className="text-sm text-zinc-300 md:col-span-2">
            Description (optional)
            <input className={cn(inputClass, "mt-1.5")} maxLength={500} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </label>
          <label className="flex min-h-11 items-center gap-3 text-sm text-zinc-200">
            <input type="checkbox" className="h-5 w-5 accent-[#9ACD32]" checked={form.is_published} onChange={(e) => setForm({ ...form, is_published: e.target.checked })} />
            Show to students
          </label>
          <div className="flex gap-3 md:justify-end">
            {form.loot_id && (
              <button type="button" className={secondaryButton} onClick={() => setForm(EMPTY)}>
                Cancel
              </button>
            )}
            <button type="submit" className={primaryButton} disabled={save.isPending}>
              {save.isPending ? "Saving..." : "Save file"}
            </button>
          </div>
          {save.error && (
            <div className="md:col-span-2">
              <Notice tone="error">{save.error.message}</Notice>
            </div>
          )}
        </form>
      )}

      {remove.error && <Notice tone="error">{remove.error.message}</Notice>}
      {data && data.loot.length > 0 && (
        <ul className="divide-y divide-zinc-800 rounded-xl border border-zinc-800">
          {data.loot.map((row) => (
            <li key={row.loot_id} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="min-w-0">
                <p className="truncate font-semibold text-white">
                  {row.title}
                  {!row.is_published && <span className="ml-2 text-xs font-normal text-amber-300">Hidden</span>}
                </p>
                <p className="truncate text-sm text-zinc-400">{chapterName(row.module_id)}</p>
              </div>
              <div className="flex gap-2">
                <button type="button" className={cn(secondaryButton, "px-4")} onClick={() => setForm({ ...row, description: row.description ?? "" })}>
                  Edit
                </button>
                <button
                  type="button"
                  className={cn(secondaryButton, "px-4 hover:border-red-400 hover:text-red-300")}
                  disabled={remove.isPending}
                  onClick={() => {
                    if (window.confirm(`Delete "${row.title}"?`)) remove.mutate(row.loot_id)
                  }}
                >
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
