"use client"

import { BookOpen, ChevronRight, CreditCard, FolderGit, GraduationCap, Users, type LucideIcon } from "lucide-react"
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import type { AdminTab } from "./admin-shell"

interface AdminOverviewProps {
  name: string
  users: number
  courses: number
  projects: number
  enrollments: number
  pendingPayments: number
  enrollmentChart: { name: string; fullName: string; students: number }[]
  roles: { name: string; value: number }[]
  onSelect: (tab: AdminTab) => void
}

const CARD = "rounded-[6px] border border-white/10 bg-[#0e0a18]"
const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9ACD32]"

export function AdminOverview(props: AdminOverviewProps) {
  const { name, enrollmentChart, roles, pendingPayments, onSelect } = props
  const totalRoles = roles.reduce((sum, role) => sum + role.value, 0)
  const date = new Date().toLocaleDateString("en-US", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Phnom_Penh",
  })
  const stats: { label: string; value: number; icon: LucideIcon; tab: AdminTab }[] = [
    { label: "Registered users", value: props.users, icon: Users, tab: "users" },
    { label: "Active courses", value: props.courses, icon: BookOpen, tab: "courses" },
    { label: "Enrollments", value: props.enrollments, icon: GraduationCap, tab: "crm" },
    { label: "Projects", value: props.projects, icon: FolderGit, tab: "projects" },
  ]

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm text-zinc-400">{date}</p>
        <h1 className="mt-1 text-2xl font-bold text-balance sm:text-3xl">Welcome back, {name}</h1>
      </div>

      {pendingPayments > 0 && (
        <button
          type="button"
          onClick={() => onSelect("payments")}
          className={`flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-[6px] border border-amber-400/40 bg-amber-400/10 px-5 py-3 text-left text-amber-100 transition-colors hover:border-amber-400/70 ${FOCUS}`}
        >
          <CreditCard className="size-5 shrink-0 text-amber-300" aria-hidden="true" />
          <span className="flex-1 font-medium">
            {pendingPayments} {pendingPayments === 1 ? "payment is" : "payments are"} pending
          </span>
          <span className="flex items-center gap-1 text-sm">
            Review
            <ChevronRight className="size-4" aria-hidden="true" />
          </span>
        </button>
      )}

      <ul className={`${CARD} grid grid-cols-2 gap-px overflow-hidden bg-white/10 xl:grid-cols-4`}>
        {stats.map(({ label, value, icon: Icon, tab }) => (
          <li key={label} className="bg-[#0e0a18]">
            <button
              type="button"
              onClick={() => onSelect(tab)}
              className="flex size-full cursor-pointer flex-col gap-3 p-5 text-left transition-colors hover:bg-white/[0.03] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#9ACD32]"
            >
              <span className="flex items-center gap-2 text-sm text-zinc-400">
                <Icon className="size-4 shrink-0 text-[#9ACD32]" aria-hidden="true" />
                {label}
              </span>
              <span className="text-3xl font-bold tabular-nums text-white">{value.toLocaleString("en-US")}</span>
            </button>
          </li>
        ))}
      </ul>

      <div className="grid gap-6 xl:grid-cols-3">
        <section aria-labelledby="enrollment-title" className={`${CARD} p-5 sm:p-6 xl:col-span-2`}>
          <h2 id="enrollment-title" className="font-semibold">Students in each course</h2>
          <div className="mt-5 h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={enrollmentChart} margin={{ left: -20 }}>
                <CartesianGrid vertical={false} stroke="rgba(255,255,255,0.08)" />
                <XAxis dataKey="name" stroke="#a1a1aa" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis stroke="#a1a1aa" fontSize={12} tickLine={false} axisLine={false} allowDecimals={false} />
                <Tooltip
                  cursor={{ fill: "rgba(255,255,255,0.04)" }}
                  contentStyle={{ backgroundColor: "#171223", borderColor: "rgba(255,255,255,0.15)", borderRadius: 6 }}
                  labelStyle={{ color: "#fff" }}
                  itemStyle={{ color: "#d4d4d8" }}
                  labelFormatter={(label, payload) => payload?.[0]?.payload?.fullName ?? label}
                />
                <Bar dataKey="students" name="Students" fill="#9ACD32" radius={[4, 4, 0, 0]} maxBarSize={56} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section aria-labelledby="roles-title" className={`${CARD} p-5 sm:p-6`}>
          <h2 id="roles-title" className="font-semibold">User roles</h2>
          <ul className="mt-5 space-y-5">
            {roles.map((role) => (
              <li key={role.name}>
                <div className="flex items-baseline justify-between text-sm">
                  <span className="text-zinc-300">{role.name}</span>
                  <span className="font-semibold tabular-nums">{role.value}</span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10" aria-hidden="true">
                  <div
                    className="h-full rounded-full bg-[#9ACD32]"
                    style={{ width: `${totalRoles > 0 ? (role.value / totalRoles) * 100 : 0}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  )
}
