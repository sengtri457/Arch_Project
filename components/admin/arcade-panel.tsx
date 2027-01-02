"use client"

import { useState, type FormEvent, type KeyboardEvent } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { inputClass, primaryButton, secondaryButton } from "./form-classes"
import { Notice } from "@/components/play/play-ui"
import { SoftwareLogo } from "@/components/play/software-logo"
import { fetchJson } from "@/lib/fetch-json"
import {
  comboFromKeyPress,
  DRILL_LENGTH_RANGE,
  MIN_SHORTCUTS,
  neededToPass,
  PASS_PCT_RANGE,
  type ArcadeConfig,
  type ArcadeProgram,
  type Shortcut,
} from "@/lib/gamification/hotkeys"
import { cn } from "@/lib/utils"

interface ArcadeData {
  config: ArcadeConfig
  version: number
}

const QUERY_KEY = ["admin", "arcade"]
const EMPTY = { id: "", action: "", combo: "" }
const cardClass = "rounded-[6px] border border-white/10"
const smallButton = cn(secondaryButton, "px-4")
const deleteButton = cn(smallButton, "hover:border-red-400 hover:text-red-300")

/** A code for a new item. Names can change later, so the code does not depend on them. */
function newId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
}

function GameSettings({ config, saving, onSave }: { config: ArcadeConfig; saving: boolean; onSave: (config: ArcadeConfig) => void }) {
  const [drillLength, setDrillLength] = useState(String(config.drillLength))
  const [passPct, setPassPct] = useState(String(config.passPct))
  const needed = neededToPass(Number(drillLength), Number(passPct))
  return (
    <form
      className={cn(cardClass, "grid items-end gap-4 p-5 sm:grid-cols-[1fr_1fr_auto]")}
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        onSave({ ...config, drillLength: Number(drillLength), passPct: Number(passPct) })
      }}
    >
      <h3 className="font-bold text-white sm:col-span-3">Game rules</h3>
      <label className="text-sm text-zinc-300">
        Questions in one game
        <input className={cn(inputClass, "mt-1.5")} type="number" required {...DRILL_LENGTH_RANGE} value={drillLength} onChange={(e) => setDrillLength(e.target.value)} />
      </label>
      <label className="text-sm text-zinc-300">
        Score to pass (%)
        <input className={cn(inputClass, "mt-1.5")} type="number" required {...PASS_PCT_RANGE} value={passPct} onChange={(e) => setPassPct(e.target.value)} />
      </label>
      <button type="submit" className={primaryButton} disabled={saving}>
        Save rules
      </button>
      <p className="text-sm text-zinc-400 sm:col-span-3">
        {needed > 0 && `Students need ${needed} of ${drillLength} right to pass. `}
        More questions give higher scores, so old scores on the Best scores list may look low after a change.
      </p>
    </form>
  )
}

/** Fills itself when the admin presses the shortcut. Typing also works on a phone. */
function ComboInput({ value, onChange }: { value: string; onChange: (combo: string) => void }) {
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    // Keep the keys that move focus, submit the form or clear the field. Phones send no usable key name.
    if (["Tab", "Enter", "Escape", "Backspace", "Unidentified", "Process"].includes(e.key)) {
      if (e.key === "Backspace") {
        e.preventDefault()
        onChange("")
      }
      return
    }
    const combo = comboFromKeyPress(e)
    if (!combo) return
    e.preventDefault()
    onChange(combo)
  }
  return (
    <input
      className={cn(inputClass, "mt-1.5")}
      required
      maxLength={40}
      placeholder="Click here, then press the keys"
      autoComplete="off"
      autoCapitalize="none"
      spellCheck={false}
      value={value}
      onKeyDown={onKeyDown}
      onChange={(e) => onChange(e.target.value)}
    />
  )
}

export function ArcadePanel() {
  const queryClient = useQueryClient()
  const [programId, setProgramId] = useState("")
  const [form, setForm] = useState(EMPTY)
  const [newProgram, setNewProgram] = useState("")
  const [rename, setRename] = useState<string | null>(null)
  const { data, error, isLoading } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => fetchJson<ArcadeData>("/api/admin/arcade"),
  })
  const save = useMutation({
    mutationFn: (config: ArcadeConfig) =>
      fetchJson<ArcadeData>("/api/admin/arcade", { method: "PUT", body: { config, version: data?.version } }),
    onSuccess: (saved) => queryClient.setQueryData(QUERY_KEY, saved),
  })

  const config = data?.config
  const program = config?.software.find((p) => p.id === programId) ?? config?.software[0]
  const visibleCount = program?.shortcuts.filter((s) => !s.hidden).length ?? 0

  const openProgram = (id: string) => {
    setProgramId(id)
    setForm(EMPTY)
    setRename(null)
    save.reset()
  }
  const saveProgram = (next: ArcadeProgram, onSuccess?: () => void) => {
    if (!config) return
    save.mutate({ ...config, software: config.software.map((p) => (p.id === next.id ? next : p)) }, { onSuccess })
  }
  const saveShortcut = (e: FormEvent) => {
    e.preventDefault()
    if (!program) return
    const row: Shortcut = { id: form.id || newId(program.id), action: form.action, combo: form.combo }
    const shortcuts = form.id
      ? program.shortcuts.map((s) => (s.id === form.id ? { ...s, ...row } : s))
      : [...program.shortcuts, row]
    saveProgram({ ...program, shortcuts }, () => setForm(EMPTY))
  }
  const addProgram = (e: FormEvent) => {
    e.preventDefault()
    if (!config) return
    const id = newId("app")
    save.mutate(
      { ...config, software: [...config.software, { id, name: newProgram, shortcuts: [] }] },
      {
        onSuccess: () => {
          setNewProgram("")
          openProgram(id)
        },
      }
    )
  }

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-2xl font-bold text-white">Hotkey Arcade</h2>
        <p className="mt-1 max-w-xl text-sm text-zinc-400">
          Choose the software and shortcuts students practice. Each change is saved at once and applies to the next game a student starts.
        </p>
      </div>
      {error && <Notice tone="error">{error.message}</Notice>}
      {isLoading && <div role="status" aria-label="Loading" className="h-60 animate-pulse rounded-[6px] bg-[#171223]" />}

      {config && (
        <>
          <GameSettings config={config} saving={save.isPending} onSave={(next) => save.mutate(next)} />

          <section className={cn(cardClass, "space-y-5 p-5")}>
            <h3 className="font-bold text-white">Software</h3>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Software">
              {config.software.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={p.id === program?.id}
                  onClick={() => openProgram(p.id)}
                  className={cn(
                    "inline-flex min-h-11 cursor-pointer items-center gap-2.5 rounded-[6px] border px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9ACD32]",
                    p.id === program?.id ? "border-[#9ACD32] text-[#9ACD32]" : "border-white/10 text-zinc-300 hover:text-white"
                  )}
                >
                  <SoftwareLogo name={p.name} />
                  {p.name}
                  {p.hidden && <span className="text-xs text-amber-300">Hidden</span>}
                </button>
              ))}
            </div>
            <form className="flex flex-wrap items-end gap-3" onSubmit={addProgram}>
              <label className="min-w-0 flex-1 text-sm text-zinc-300 sm:max-w-xs">
                Add software
                <input className={cn(inputClass, "mt-1.5")} required maxLength={40} placeholder="D5 Render" value={newProgram} onChange={(e) => setNewProgram(e.target.value)} />
              </label>
              <button type="submit" className={secondaryButton} disabled={save.isPending}>
                Add
              </button>
            </form>
          </section>

          {save.error && <Notice tone="error">{save.error.message}</Notice>}

          {program && (
            <section aria-label={program.name} className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                {rename === null ? (
                  <h3 className="text-lg font-bold text-white">
                    {program.name}
                    <span className="ml-2 text-sm font-normal text-zinc-400">
                      {program.shortcuts.length} {program.shortcuts.length === 1 ? "shortcut" : "shortcuts"}
                    </span>
                  </h3>
                ) : (
                  <form
                    className="flex flex-wrap gap-2"
                    onSubmit={(e) => {
                      e.preventDefault()
                      saveProgram({ ...program, name: rename }, () => setRename(null))
                    }}
                  >
                    <input className={cn(inputClass, "w-56")} aria-label="Software name" required maxLength={40} value={rename} onChange={(e) => setRename(e.target.value)} />
                    <button type="submit" className={cn(primaryButton, "px-4")} disabled={save.isPending}>
                      Save name
                    </button>
                    <button type="button" className={smallButton} onClick={() => setRename(null)}>
                      Cancel
                    </button>
                  </form>
                )}
                {rename === null && (
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className={smallButton} onClick={() => setRename(program.name)}>
                      Rename
                    </button>
                    <button type="button" className={smallButton} disabled={save.isPending} onClick={() => saveProgram({ ...program, hidden: !program.hidden })}>
                      {program.hidden ? "Show" : "Hide"}
                    </button>
                    <button
                      type="button"
                      className={deleteButton}
                      disabled={save.isPending}
                      onClick={() => {
                        if (!window.confirm(`Delete ${program.name} and its ${program.shortcuts.length} shortcuts?`)) return
                        save.mutate({ ...config, software: config.software.filter((p) => p.id !== program.id) }, { onSuccess: () => openProgram("") })
                      }}
                    >
                      Delete
                    </button>
                  </div>
                )}
              </div>

              {!program.hidden && visibleCount < MIN_SHORTCUTS && (
                <Notice>Students cannot see {program.name} yet. It needs at least {MIN_SHORTCUTS} visible shortcuts.</Notice>
              )}
              {!program.hidden && visibleCount >= MIN_SHORTCUTS && visibleCount < config.drillLength && (
                <Notice>Games for {program.name} have {visibleCount} questions, because it has only {visibleCount} visible shortcuts.</Notice>
              )}

              <form className={cn(cardClass, "grid items-end gap-4 p-5 md:grid-cols-[1fr_1fr_auto]")} onSubmit={saveShortcut}>
                <h4 className="font-bold text-white md:col-span-3">{form.id ? "Edit shortcut" : "Add a shortcut"}</h4>
                <label className="text-sm text-zinc-300">
                  Tool name
                  <input className={cn(inputClass, "mt-1.5")} required maxLength={60} placeholder="Line" value={form.action} onChange={(e) => setForm({ ...form, action: e.target.value })} />
                </label>
                <label className="text-sm text-zinc-300">
                  Shortcut
                  <ComboInput value={form.combo} onChange={(combo) => setForm({ ...form, combo })} />
                </label>
                <div className="flex gap-3">
                  <button type="submit" className={primaryButton} disabled={save.isPending}>
                    {save.isPending ? "Saving..." : form.id ? "Save" : "Add shortcut"}
                  </button>
                  {form.id && (
                    <button type="button" className={secondaryButton} onClick={() => setForm(EMPTY)}>
                      Cancel
                    </button>
                  )}
                </div>
                <p className="text-sm text-zinc-400 md:col-span-3">
                  Use the Windows keys. Ctrl+N, Ctrl+T and Ctrl+W do not work, because the browser uses them.
                </p>
              </form>

              {program.shortcuts.length > 0 && (
                <ul className={cn(cardClass, "divide-y divide-white/10")}>
                  {program.shortcuts.map((row) => (
                    <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1">
                        <span className={cn("font-medium sm:w-72", row.hidden ? "text-zinc-400" : "text-white")}>{row.action}</span>
                        <kbd className="rounded-[6px] border border-white/15 bg-white/[0.06] px-2.5 py-1 font-sans text-sm text-zinc-200">{row.combo}</kbd>
                        {row.hidden && <span className="text-xs text-amber-300">Hidden</span>}
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          className={smallButton}
                          aria-label={`Edit ${row.action}`}
                          onClick={(e) => {
                            setForm({ id: row.id, action: row.action, combo: row.combo })
                            save.reset()
                            e.currentTarget.closest("section")?.scrollIntoView({ block: "start" })
                          }}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className={smallButton}
                          aria-label={`${row.hidden ? "Show" : "Hide"} ${row.action}`}
                          disabled={save.isPending}
                          onClick={() => saveProgram({ ...program, shortcuts: program.shortcuts.map((s) => (s.id === row.id ? { ...s, hidden: !s.hidden } : s)) })}
                        >
                          {row.hidden ? "Show" : "Hide"}
                        </button>
                        <button
                          type="button"
                          className={deleteButton}
                          aria-label={`Delete ${row.action}`}
                          disabled={save.isPending}
                          onClick={() => {
                            if (!window.confirm(`Delete "${row.action}"?`)) return
                            saveProgram({ ...program, shortcuts: program.shortcuts.filter((s) => s.id !== row.id) }, () => {
                              if (form.id === row.id) setForm(EMPTY)
                            })
                          }}
                        >
                          Delete
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </>
      )}
    </div>
  )
}
