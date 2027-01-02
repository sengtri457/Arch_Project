"use client"

import { useState, type FormEvent } from "react"
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ExternalLink } from "lucide-react"
import { Notice } from "@/components/play/play-ui"
import { fetchJson } from "@/lib/fetch-json"
import { RENDERS_NEEDED_RANGE } from "@/lib/gamification/portfolio"
import { cn } from "@/lib/utils"
import { inputClass, primaryButton, secondaryButton } from "./form-classes"

interface AdminPortfolio {
  studentId: string
  name: string
  handle: string
  headline: string
  bio: string
  isPublic: boolean
  isHidden: boolean
  stepsDone: number
  stepsTotal: number
  items: { itemId: string; title: string; imageUrl: string; isHidden: boolean }[]
}

interface PortfolioList {
  rendersNeeded: number
  total: number
  pageSize: number
  portfolios: AdminPortfolio[]
}

const QUERY_KEY = ["admin", "portfolios"]
const cardClass = "rounded-[6px] border border-white/10"
const smallButton = cn(secondaryButton, "px-4")

function QuestRules({ rendersNeeded }: { rendersNeeded: number }) {
  const queryClient = useQueryClient()
  const [value, setValue] = useState(String(rendersNeeded))
  const save = useMutation({
    mutationFn: () => fetchJson("/api/admin/portfolios", { method: "PUT", body: { rendersNeeded: Number(value) } }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["play"] })
      return queryClient.invalidateQueries({ queryKey: QUERY_KEY })
    },
  })
  return (
    <form
      className={cn(cardClass, "space-y-4 p-5")}
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        save.mutate()
      }}
    >
      <h3 className="font-bold text-white">Quest rules</h3>
      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-0 flex-1 text-sm text-zinc-300 sm:max-w-xs">
          Renders needed to finish
          <input className={cn(inputClass, "mt-1.5")} type="number" required {...RENDERS_NEEDED_RANGE} value={value} onChange={(e) => setValue(e.target.value)} />
        </label>
        <button type="submit" className={primaryButton} disabled={save.isPending}>
          {save.isPending ? "Saving..." : "Save rules"}
        </button>
      </div>
      <p className="text-sm text-zinc-400">Students who already finished the quest keep their XP and badge.</p>
      {save.error && <Notice tone="error">{save.error.message}</Notice>}
      {save.isSuccess && <Notice tone="success">Saved.</Notice>}
    </form>
  )
}

function Status({ portfolio }: { portfolio: AdminPortfolio }) {
  const [text, tone] = portfolio.isHidden
    ? ["Hidden by admin", "text-amber-300"]
    : portfolio.isPublic
      ? ["Public", "text-[#9ACD32]"]
      : ["Private", "text-zinc-400"]
  return <span className={cn("text-sm font-medium", tone)}>{text}</span>
}

export function PortfolioPanel() {
  const queryClient = useQueryClient()
  const [searchText, setSearchText] = useState("")
  const [search, setSearch] = useState("")
  const [page, setPage] = useState(1)
  const { data, error, isLoading } = useQuery({
    queryKey: [...QUERY_KEY, search, page],
    queryFn: () => fetchJson<PortfolioList>(`/api/admin/portfolios?page=${page}&q=${encodeURIComponent(search)}`),
    placeholderData: keepPreviousData,
  })
  const setHidden = useMutation({
    mutationFn: (body: { studentId: string; itemId?: string; hidden: boolean }) =>
      fetchJson("/api/admin/portfolios", { method: "PATCH", body }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: QUERY_KEY }),
  })
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-2xl font-bold text-white">Portfolio Quest</h2>
        <p className="mt-1 max-w-xl text-sm text-zinc-400">
          Check the portfolios students make. Hide one to take it off the website. Only an admin can show it again.
        </p>
      </div>
      {error && <Notice tone="error">{error.message}</Notice>}
      {isLoading && <div role="status" aria-label="Loading" className="h-60 animate-pulse rounded-[6px] bg-[#171223]" />}

      {data && (
        <>
          <QuestRules rendersNeeded={data.rendersNeeded} />

          <section aria-labelledby="portfolios-title" className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <h3 id="portfolios-title" className="text-lg font-bold text-white">
                Student portfolios <span className="ml-1 text-sm font-normal text-zinc-400">{data.total}</span>
              </h3>
              <form
                role="search"
                className="flex w-full gap-2 sm:w-auto"
                onSubmit={(e) => {
                  e.preventDefault()
                  setPage(1)
                  setSearch(searchText.trim())
                }}
              >
                <input
                  className={cn(inputClass, "sm:w-64")}
                  type="search"
                  aria-label="Search by student or link name"
                  placeholder="Student or link name"
                  maxLength={60}
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                />
                <button type="submit" className={smallButton}>
                  Search
                </button>
              </form>
            </div>

            {setHidden.error && <Notice tone="error">{setHidden.error.message}</Notice>}
            {data.portfolios.length === 0 && (
              <Notice>{search ? "No portfolio matches your search." : "No student has made a portfolio yet."}</Notice>
            )}

            {data.portfolios.map((p) => (
              <article key={p.studentId} className={cn(cardClass, "space-y-5 p-5", p.isHidden && "border-amber-300/40")}>
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0 flex-1 basis-64">
                    <h4 className="break-words text-lg font-bold text-white">{p.name}</h4>
                    <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-zinc-400">
                      <Status portfolio={p} />
                      <span>
                        {p.stepsDone} of {p.stepsTotal} steps
                      </span>
                      <span>
                        {p.items.length} {p.items.length === 1 ? "render" : "renders"}
                      </span>
                      <span className="break-all">/portfolio/{p.handle}</span>
                    </p>
                  </div>
                  <div className="flex gap-2">
                    {p.isPublic && !p.isHidden && (
                      <a href={`/portfolio/${p.handle}`} target="_blank" rel="noopener noreferrer" className={smallButton}>
                        Open <ExternalLink className="h-4 w-4" aria-hidden="true" />
                        <span className="sr-only">{p.name}&apos;s page in a new tab</span>
                      </a>
                    )}
                    <button
                      type="button"
                      className={smallButton}
                      disabled={setHidden.isPending}
                      onClick={() => {
                        if (p.isHidden || window.confirm(`Hide ${p.name}'s portfolio from the website?`)) {
                          setHidden.mutate({ studentId: p.studentId, hidden: !p.isHidden })
                        }
                      }}
                    >
                      {p.isHidden ? "Show" : "Hide"}
                      <span className="sr-only"> {p.name}&apos;s portfolio</span>
                    </button>
                  </div>
                </div>

                {(p.headline || p.bio) && (
                  <div className="max-w-3xl text-sm">
                    {p.headline && <p className="break-words font-medium text-zinc-200">{p.headline}</p>}
                    {p.bio && <p className="mt-1 whitespace-pre-line break-words text-zinc-400">{p.bio}</p>}
                  </div>
                )}

                {p.items.length > 0 && (
                  <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
                    {p.items.map((item) => (
                      <li key={item.itemId} className={cn(cardClass, "overflow-hidden")}>
                        <a href={item.imageUrl} target="_blank" rel="noopener noreferrer">
                          <img
                            src={item.imageUrl}
                            alt={item.title}
                            loading="lazy"
                            className={cn("aspect-[4/3] w-full bg-[#171223] object-cover", item.isHidden && "opacity-30")}
                          />
                        </a>
                        <div className="space-y-2 p-3">
                          <p className="truncate text-sm text-zinc-200">{item.title}</p>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs text-amber-300">{item.isHidden && "Hidden"}</span>
                            <button
                              type="button"
                              className={cn(smallButton, "px-3")}
                              aria-label={`${item.isHidden ? "Show" : "Hide"} ${item.title}`}
                              disabled={setHidden.isPending}
                              onClick={() => setHidden.mutate({ studentId: p.studentId, itemId: item.itemId, hidden: !item.isHidden })}
                            >
                              {item.isHidden ? "Show" : "Hide"}
                            </button>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </article>
            ))}

            {pages > 1 && (
              <nav aria-label="Portfolio pages" className="flex items-center justify-center gap-4 text-sm text-zinc-300">
                <button type="button" className={smallButton} disabled={page <= 1} onClick={() => setPage(page - 1)}>
                  Previous
                </button>
                <span>
                  Page {page} of {pages}
                </span>
                <button type="button" className={smallButton} disabled={page >= pages} onClick={() => setPage(page + 1)}>
                  Next
                </button>
              </nav>
            )}
          </section>
        </>
      )}
    </div>
  )
}
