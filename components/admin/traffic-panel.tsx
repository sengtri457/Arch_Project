"use client"

import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { fetchJson } from "@/lib/fetch-json"
import { cn } from "@/lib/utils"

interface Traffic {
  views: number
  clicks: number
  reach: number
  daily: { day: string; views: number; clicks: number; reach: number }[]
  topPages: { path: string; views: number; reach: number }[]
  topClicks: { label: string; path: string; clicks: number }[]
  referrers: { host: string; reach: number }[]
}

const SERIES = [
  { key: "views", name: "Views", color: "#9ACD32" },
  { key: "reach", name: "Reach", color: "#38BDF8" },
  { key: "clicks", name: "Clicks", color: "#F59E0B" },
] as const

function shortDay(day: string): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })
}

function TopList({ title, rows }: { title: string; rows: { key: string; label: string; detail?: string; value: number }[] }) {
  return (
    <section className="rounded-[6px] border border-white/10 p-5">
      <h3 className="font-bold text-white">{title}</h3>
      {rows.length === 0 ? (
        <p className="mt-3 text-sm text-zinc-400">No data yet.</p>
      ) : (
        <ol className="mt-3 divide-y divide-white/10 text-sm">
          {rows.map((row) => (
            <li key={row.key} className="flex justify-between gap-4 py-2">
              <span className="min-w-0">
                <span className="block truncate text-zinc-200">{row.label}</span>
                {row.detail && <span className="block truncate text-xs text-zinc-400">{row.detail}</span>}
              </span>
              <span className="shrink-0 font-semibold tabular-nums text-white">{row.value.toLocaleString()}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

export function TrafficPanel() {
  const [days, setDays] = useState(7)
  const { data, isLoading, error } = useQuery({
    queryKey: ["admin", "traffic", days],
    queryFn: () => fetchJson<Traffic>(`/api/admin/traffic?days=${days}`),
  })

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-white">Website Traffic</h2>
          <p className="mt-1 max-w-xl text-sm text-zinc-400">
            Reach counts different browsers. Admin, account and checkout pages are not counted. Days use Phnom Penh time.
          </p>
        </div>
        <div className="flex gap-2" role="group" aria-label="Period">
          {[7, 30, 90].map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={days === d}
              onClick={() => setDays(d)}
              className={cn(
                "min-h-10 cursor-pointer rounded-[6px] border px-4 text-sm font-medium",
                days === d ? "border-[#9ACD32] text-[#9ACD32]" : "border-white/10 text-zinc-300 hover:text-white"
              )}
            >
              {d} days
            </button>
          ))}
        </div>
      </div>

      {error && <p role="alert" className="rounded-[6px] border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-200">{error.message}</p>}
      {isLoading && <div role="status" aria-label="Loading" className="h-80 animate-pulse rounded-[6px] bg-[#171223]" />}

      {data && (
        <>
          <dl className="grid gap-4 sm:grid-cols-3">
            {SERIES.map((s) => (
              <div key={s.key} className="rounded-[6px] border border-white/10 p-5">
                <dt className="text-sm text-zinc-400">{s.name}</dt>
                <dd className="mt-1 text-3xl font-bold tabular-nums text-white">{data[s.key].toLocaleString()}</dd>
              </div>
            ))}
          </dl>
          <div className="h-80 rounded-[6px] border border-white/10 p-4">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.daily} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid stroke="#27272a" vertical={false} />
                <XAxis dataKey="day" tickFormatter={shortDay} stroke="#a1a1aa" fontSize={12} tickLine={false} minTickGap={24} />
                <YAxis allowDecimals={false} stroke="#a1a1aa" fontSize={12} tickLine={false} axisLine={false} />
                <Tooltip
                  labelFormatter={(d) => shortDay(String(d))}
                  contentStyle={{ background: "#09090b", border: "1px solid #3f3f46", borderRadius: 8, color: "#fff" }}
                />
                <Legend />
                {SERIES.map((s) => (
                  <Line key={s.key} type="linear" dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={2} dot={days === 7} />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
          <div className="grid gap-4 xl:grid-cols-3">
            <TopList title="Top pages (views)" rows={data.topPages.map((p) => ({ key: p.path, label: p.path, value: p.views }))} />
            <TopList
              title="Top clicks"
              rows={data.topClicks.map((c) => ({ key: `${c.path}|${c.label}`, label: c.label, detail: c.path, value: c.clicks }))}
            />
            <TopList title="Sites that sent visitors" rows={data.referrers.map((r) => ({ key: r.host, label: r.host, value: r.reach }))} />
          </div>
        </>
      )}
    </div>
  )
}
