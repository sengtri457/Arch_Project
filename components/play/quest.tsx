"use client"

import { useState, type CSSProperties, type FormEvent } from "react"
import Link from "next/link"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { AnimatePresence, motion } from "framer-motion"
import { Check, Trash2 } from "lucide-react"
import { useAuth } from "@/components/auth-provider"
import { fetchJson } from "@/lib/fetch-json"
import { MAX_PORTFOLIO_ITEMS, type PortfolioRow, type QuestStep } from "@/lib/gamification/portfolio"
import { queryKeys } from "@/lib/react-query/query-keys"
import { cn } from "@/lib/utils"
import { ImageUpload } from "./image-upload"
import { Medallion } from "./medallion"
import { cardClass, inputClass, primaryButton } from "./play-config"
import { LoadingBlock, Notice, SignInNotice } from "./play-ui"
import { RenderReveal } from "./render-reveal"
import { ShareButtons } from "./share-buttons"

interface PortfolioState {
  portfolio: PortfolioRow | null
  /** An admin took the page off the website. */
  isHidden: boolean
  items: { item_id: string; title: string; description: string; image_url: string; software_used: string | null; is_hidden: boolean }[]
  quest: { steps: QuestStep[]; completed: boolean }
  xpAwarded: number
}

interface BadgesData {
  earned: { share_id: string; badge_id: string; title: string; description: string; earned_at: string }[]
  next: { id: string; title: string; description: string; current: number; target: number }[]
}

function usePortfolioMutation<T>(userId: string, run: (input: T) => Promise<PortfolioState>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: run,
    onSuccess: (state) => {
      queryClient.setQueryData(queryKeys.play.portfolio(userId), state)
      void queryClient.invalidateQueries({ queryKey: queryKeys.play.badges(userId) })
      if (state.xpAwarded > 0) void queryClient.invalidateQueries({ queryKey: ["gamification"] })
    },
  })
}

function ProfileForm({ userId, portfolio }: { userId: string; portfolio: PortfolioRow | null }) {
  const [form, setForm] = useState<PortfolioRow>(portfolio ?? { handle: "", headline: "", bio: "", is_public: false })
  const save = usePortfolioMutation(userId, (body: PortfolioRow) =>
    fetchJson<PortfolioState>("/api/portfolio", { method: "PUT", body })
  )
  return (
    <form
      className={cn(cardClass, "grid gap-4 p-6")}
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        save.mutate(form)
      }}
    >
      <h2 className="text-xl font-bold">Your portfolio page</h2>
      <label className="text-sm text-zinc-300">
        Link name
        <input
          className={cn(inputClass, "mt-1.5")}
          value={form.handle}
          required
          minLength={3}
          maxLength={30}
          pattern="[a-z0-9][a-z0-9\-]{2,29}"
          title="3 to 30 small letters, numbers or dashes"
          placeholder="dara-studio"
          onChange={(e) => setForm({ ...form, handle: e.target.value.toLowerCase() })}
        />
      </label>
      <label className="text-sm text-zinc-300">
        Headline
        <input
          className={cn(inputClass, "mt-1.5")}
          value={form.headline}
          maxLength={120}
          placeholder="Interior visualizer in Phnom Penh"
          onChange={(e) => setForm({ ...form, headline: e.target.value })}
        />
      </label>
      <label className="text-sm text-zinc-300">
        Bio
        <textarea
          className={cn(inputClass, "mt-1.5 min-h-28")}
          value={form.bio}
          maxLength={1000}
          onChange={(e) => setForm({ ...form, bio: e.target.value })}
        />
      </label>
      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-zinc-200">
        <input
          type="checkbox"
          className="h-5 w-5 accent-[#9ACD32]"
          checked={form.is_public}
          onChange={(e) => setForm({ ...form, is_public: e.target.checked })}
        />
        Publish: anyone with the link can see my name, bio, renders and badges
      </label>
      {save.error && <Notice tone="error">{save.error.message}</Notice>}
      {save.isSuccess && <Notice tone="success">Saved.</Notice>}
      <button type="submit" className={primaryButton} disabled={save.isPending}>
        {save.isPending ? "Saving..." : "Save"}
      </button>
    </form>
  )
}

function AddRenderForm({ userId }: { userId: string }) {
  const empty = { title: "", description: "", software: "", imageUrl: "" }
  const [form, setForm] = useState(empty)
  const add = usePortfolioMutation(userId, (body: typeof empty) =>
    fetchJson<PortfolioState>("/api/portfolio", { method: "POST", body })
  )
  return (
    <form
      className={cn(cardClass, "grid gap-4 p-6")}
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        add.mutate(form, { onSuccess: () => setForm(empty) })
      }}
    >
      <h2 className="text-xl font-bold">Add a render</h2>
      <ImageUpload userId={userId} value={form.imageUrl} onChange={(imageUrl) => setForm((f) => ({ ...f, imageUrl }))} />
      <label className="text-sm text-zinc-300">
        Title
        <input className={cn(inputClass, "mt-1.5")} value={form.title} required maxLength={100} onChange={(e) => setForm({ ...form, title: e.target.value })} />
      </label>
      <label className="text-sm text-zinc-300">
        Software (optional)
        <input className={cn(inputClass, "mt-1.5")} value={form.software} maxLength={80} onChange={(e) => setForm({ ...form, software: e.target.value })} />
      </label>
      <label className="text-sm text-zinc-300">
        Description (optional)
        <textarea className={cn(inputClass, "mt-1.5")} value={form.description} maxLength={500} onChange={(e) => setForm({ ...form, description: e.target.value })} />
      </label>
      {add.error && <Notice tone="error">{add.error.message}</Notice>}
      <button type="submit" className={primaryButton} disabled={!form.imageUrl || add.isPending}>
        {add.isPending ? "Adding..." : "Add render"}
      </button>
    </form>
  )
}

function Badges({ userId }: { userId: string }) {
  const { data, error, isLoading } = useQuery({
    queryKey: queryKeys.play.badges(userId),
    queryFn: () => fetchJson<BadgesData>("/api/badges"),
  })
  return (
    <section aria-labelledby="badges-title">
      <h2 id="badges-title" className="text-xl font-bold">
        Badges
      </h2>
      {isLoading && <LoadingBlock className="mt-4" />}
      {error && <Notice tone="error">{error.message}</Notice>}
      {data && (
        <ul className="mt-5 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {data.earned.map((badge) => (
            <li key={badge.share_id} className={cn(cardClass, "play-shine flex flex-col justify-between gap-5 border-[#9ACD32]/50 p-5")}>
              <Link href={`/badges/${badge.share_id}`} className="group flex items-center gap-4">
                <Medallion badgeId={badge.badge_id} className="h-20 w-20 transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-105 motion-reduce:transition-none" />
                <span>
                  <span className="block text-lg font-bold group-hover:text-[#9ACD32]">{badge.title}</span>
                  <span className="block text-sm text-zinc-400">{badge.description}</span>
                </span>
              </Link>
              <ShareButtons path={`/badges/${badge.share_id}`} />
            </li>
          ))}
          {data.next.map((badge) => (
            <li key={badge.id} className={cn(cardClass, "flex items-center gap-4 border-dashed p-5")}>
              <Medallion badgeId={badge.id} progress={Math.min(0.999, badge.current / badge.target)} className="h-20 w-20" />
              <div>
                <p className="font-bold text-zinc-300">{badge.title}</p>
                <p className="text-sm text-zinc-400">{badge.description}</p>
                <p className="mt-1 text-sm font-semibold text-zinc-300">
                  {badge.current} of {badge.target}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

export function Quest() {
  const { user, loading } = useAuth()
  const userId = user?.id ?? "none"
  const { data, error, isLoading } = useQuery({
    queryKey: queryKeys.play.portfolio(userId),
    queryFn: () => fetchJson<PortfolioState>("/api/portfolio"),
    enabled: Boolean(user),
  })
  const remove = usePortfolioMutation(userId, (itemId: string) =>
    fetchJson<PortfolioState>(`/api/portfolio?itemId=${itemId}`, { method: "DELETE" })
  )

  if (loading || isLoading) return <LoadingBlock className="h-96" />
  if (!user) return <SignInNotice>You need an account to build a portfolio and earn badges.</SignInNotice>
  if (error || !data) return <Notice tone="error">{error?.message ?? "Could not load your portfolio"}</Notice>

  const { portfolio, isHidden, items, quest } = data
  return (
    <div className="grid gap-12">
      {isHidden && (
        <Notice tone="error">An admin hid your portfolio, so visitors cannot see it. Contact us if you have a question.</Notice>
      )}
      <section aria-labelledby="steps-title" className={cn(cardClass, "relative overflow-hidden p-6 sm:p-8")}>
        <h2 id="steps-title" className="pr-24 text-xl font-bold sm:text-2xl">
          {quest.completed ? "Quest complete" : "Five steps to a finished portfolio"}
        </h2>
        {quest.completed ? (
          <p
            aria-hidden="true"
            className="play-stamp absolute right-4 top-4 rotate-6 rounded-md border-[3px] border-[#9ACD32] px-2.5 py-0.5 text-base font-bold text-[#9ACD32] sm:text-lg"
            style={{ "--d": "900ms" } as CSSProperties}
          >
            Approved
          </p>
        ) : (
          <p className="mt-2 text-zinc-300">
            {quest.steps.filter((s) => s.done).length} of {quest.steps.length} done. Do them in any order.
          </p>
        )}
        <ol className="mt-8 grid md:grid-cols-5">
          {quest.steps.map((step, i) => (
            <li key={step.id} className="relative flex gap-4 pb-7 last:pb-0 md:flex-col md:pb-0 md:pr-4">
              {i < quest.steps.length - 1 && (
                <span aria-hidden="true" className="absolute bottom-0 left-[19px] top-10 w-0.5 bg-zinc-800 md:bottom-auto md:left-10 md:right-0 md:top-[19px] md:h-0.5 md:w-auto">
                  {step.done && (
                    <span
                      className="play-grow-y block h-full w-full bg-[#9ACD32] md:origin-left md:[animation-name:play-grow-x]"
                      style={{ "--d": `${200 + i * 220}ms` } as CSSProperties}
                    />
                  )}
                </span>
              )}
              <span
                className={cn(
                  "relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 text-sm font-bold",
                  step.done ? "play-pop border-[#9ACD32] bg-[#9ACD32] text-[#0A0E04]" : "border-dashed border-zinc-600 text-zinc-300"
                )}
                style={{ "--d": `${i * 220}ms` } as CSSProperties}
              >
                {step.done ? <Check className="h-5 w-5" aria-hidden="true" /> : i + 1}
              </span>
              <span className={cn("pt-2 text-sm font-medium md:pt-0", step.done ? "text-zinc-300" : "text-white")}>
                {step.title}
                <span className="sr-only">{step.done ? " (done)" : " (to do)"}</span>
                {!step.done && step.target > 1 && (
                  <span className="mt-0.5 block text-sm font-normal text-zinc-400">
                    {step.current} of {step.target}
                  </span>
                )}
              </span>
            </li>
          ))}
        </ol>
        {portfolio?.is_public && !isHidden && (
          <div className="mt-6 flex flex-wrap items-center gap-4 border-t border-zinc-800 pt-5">
            <Link href={`/portfolio/${portfolio.handle}`} className="font-semibold text-[#9ACD32] underline underline-offset-4">
              View your public page
            </Link>
            <ShareButtons path={`/portfolio/${portfolio.handle}`} />
          </div>
        )}
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <ProfileForm userId={user.id} portfolio={portfolio} />
        {items.length < MAX_PORTFOLIO_ITEMS && <AddRenderForm userId={user.id} />}
      </div>

      {items.length > 0 && (
        <section aria-labelledby="renders-title">
          <h2 id="renders-title" className="text-xl font-bold">
            Your renders
          </h2>
          {remove.error && <Notice tone="error">{remove.error.message}</Notice>}
          <ul className="mt-5 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            <AnimatePresence initial={false} mode="popLayout">
            {items.map((item) => (
              <motion.li
                key={item.item_id}
                layout
                initial={{ opacity: 0, scale: 0.94 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.94 }}
                transition={{ duration: 0.3 }}
                className={cn(cardClass, "group overflow-hidden")}
              >
                <RenderReveal src={item.image_url} alt={item.title} />
                <div className="flex items-center justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{item.title}</p>
                    {item.is_hidden && <p className="text-sm text-amber-300">Hidden by an admin</p>}
                  </div>
                  <button
                    type="button"
                    aria-label={`Remove ${item.title}`}
                    disabled={remove.isPending}
                    onClick={() => {
                      if (window.confirm(`Remove "${item.title}" from your portfolio?`)) remove.mutate(item.item_id)
                    }}
                    className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-900 hover:text-red-300"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </motion.li>
            ))}
            </AnimatePresence>
          </ul>
        </section>
      )}

      <Badges userId={user.id} />
    </div>
  )
}
