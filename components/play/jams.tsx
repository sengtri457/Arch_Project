"use client"

import { useEffect, useState, type CSSProperties, type FormEvent } from "react"
import Link from "next/link"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { motion } from "framer-motion"
import { ArrowRight, Check, Trophy } from "lucide-react"
import { useAuth } from "@/components/auth-provider"
import { fetchJson } from "@/lib/fetch-json"
import { formatTimeLeft, getJamPhase, votingEndsAt, type JamPhase } from "@/lib/gamification/jams"
import { queryKeys } from "@/lib/react-query/query-keys"
import { cn } from "@/lib/utils"
import { Countdown } from "./countdown"
import { Facade } from "./facade"
import { ImageUpload } from "./image-upload"
import { cardClass, inputClass, primaryButton, secondaryButton } from "./play-config"
import { LoadingBlock, Notice, SignInNotice } from "./play-ui"
import { RenderReveal } from "./render-reveal"
import { usePlayAccess } from "./use-play-access"

interface Jam {
  jam_id: string
  title: string
  brief: string
  reference_image_url: string | null
  starts_at: string
  ends_at: string
  winner_entry_id: string | null
}

interface JamDetailData {
  jam: Jam
  entryCount: number
  myVote: string | null
  entries: {
    entryId: string
    title: string
    imageUrl: string
    software: string | null
    author: string
    isMine: boolean
    votes: number | null
  }[]
}

const PHASE_LABEL: Record<JamPhase, string> = {
  upcoming: "Starts soon",
  live: "Open now",
  voting: "Voting",
  closed: "Finished",
}

function useNow(): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15_000)
    return () => clearInterval(timer)
  }, [])
  return now
}

function phaseTime(jam: Jam, phase: JamPhase, now: number): string {
  if (phase === "upcoming") return `Starts in ${formatTimeLeft(new Date(jam.starts_at).getTime() - now)}`
  if (phase === "live") return `${formatTimeLeft(new Date(jam.ends_at).getTime() - now)} left to submit`
  if (phase === "voting") return `${formatTimeLeft(votingEndsAt(jam) - now)} left to vote`
  return `Ended ${new Date(jam.ends_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`
}

function PhaseBadge({ phase }: { phase: JamPhase }) {
  return (
    <span
      className={cn(
        "rounded-full border px-3 py-1 text-xs font-semibold",
        phase === "live" ? "border-[#9ACD32] bg-[#9ACD32] text-[#0A0E04]" : "border-zinc-700 text-zinc-300"
      )}
    >
      {PHASE_LABEL[phase]}
    </span>
  )
}

/** When the current phase ends, or null once the jam is finished. */
function phaseEnd(jam: Jam, phase: JamPhase): number | null {
  if (phase === "upcoming") return new Date(jam.starts_at).getTime()
  if (phase === "live") return new Date(jam.ends_at).getTime()
  return phase === "voting" ? votingEndsAt(jam) : null
}

const COUNTDOWN_TITLE: Record<JamPhase, string> = {
  upcoming: "Starts in",
  live: "Time left to submit",
  voting: "Time left to vote",
  closed: "",
}

function PhaseClock({ jam, phase, now }: { jam: Jam; phase: JamPhase; now: number }) {
  const end = phaseEnd(jam, phase)
  if (end === null) return <p className="text-zinc-300">{phaseTime(jam, phase, now)}</p>
  return (
    <div>
      <p className="mb-2 text-sm text-zinc-300">{COUNTDOWN_TITLE[phase]}</p>
      <Countdown to={end} label={phaseTime(jam, phase, now)} />
    </div>
  )
}

/** The building fills with light over the 48 hours and stays lit after the deadline. */
function JamFacade({ jam, now, className }: { jam: Jam; now: number; className?: string }) {
  const start = new Date(jam.starts_at).getTime()
  const end = new Date(jam.ends_at).getTime()
  return <Facade progress={(now - start) / (end - start)} live={now >= start && now < end} className={className} />
}

export function JamList() {
  const { user, loading } = useAuth()
  const now = useNow()
  const { data, isLoading, error } = useQuery({
    queryKey: queryKeys.play.jams,
    queryFn: () => fetchJson<{ jams: Jam[] }>("/api/jams"),
    enabled: Boolean(user),
  })

  if (loading || isLoading) return <LoadingBlock />
  if (!user) return <SignInNotice>Create a free account or sign in to see the jams and vote.</SignInNotice>
  if (error) return <Notice tone="error">{error.message}</Notice>
  if (!data?.jams.length) return <Notice>No jams are scheduled yet. Check back for the next weekend brief.</Notice>

  const order: JamPhase[] = ["live", "voting", "upcoming", "closed"]
  const jams = data.jams
    .map((jam) => ({ jam, phase: getJamPhase(jam, now) }))
    .sort((a, b) => order.indexOf(a.phase) - order.indexOf(b.phase))

  const featured = jams[0].phase === "closed" ? null : jams[0]
  const rest = featured ? jams.slice(1) : jams

  return (
    <div className="grid gap-10">
      {featured && (
        <Link
          href={`/jams/${featured.jam.jam_id}`}
          className={cn(cardClass, "group grid overflow-hidden transition-colors duration-300 hover:border-[#9ACD32]/70 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#9ACD32] lg:grid-cols-2")}
        >
          <JamFacade jam={featured.jam} now={now} className="h-56 w-full sm:h-72 lg:order-2 lg:h-full" />
          <div className="flex flex-col items-start gap-6 p-6 sm:p-8">
            <PhaseBadge phase={featured.phase} />
            <div>
              <h2 className="text-3xl font-bold sm:text-4xl">{featured.jam.title}</h2>
              <p className="mt-3 line-clamp-3 leading-relaxed text-zinc-300">{featured.jam.brief}</p>
            </div>
            <PhaseClock jam={featured.jam} phase={featured.phase} now={now} />
            <span className="inline-flex items-center gap-2 font-semibold text-[#9ACD32]">
              {featured.phase === "live" ? "Read the brief and enter" : featured.phase === "voting" ? "See the entries and vote" : "Read the brief"}
              <ArrowRight className="h-5 w-5 transition-transform duration-300 group-hover:translate-x-1.5" aria-hidden="true" />
            </span>
          </div>
        </Link>
      )}
      {rest.length > 0 && (
        <section aria-labelledby="more-jams">
          <h2 id="more-jams" className="text-xl font-bold">
            {featured ? "More jams" : "Past jams"}
          </h2>
          <ul className="mt-4 divide-y divide-zinc-800 border-y border-zinc-800">
            {rest.map(({ jam, phase }) => (
              <li key={jam.jam_id}>
                <Link href={`/jams/${jam.jam_id}`} className="group flex items-center gap-5 py-4">
                  <JamFacade jam={jam} now={now} className="h-16 w-24 shrink-0 rounded-lg" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-lg font-bold transition-colors group-hover:text-[#9ACD32]">{jam.title}</span>
                    <span className="block text-sm text-zinc-400">{phaseTime(jam, phase, now)}</span>
                  </span>
                  <PhaseBadge phase={phase} />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

function SubmitForm({ jamId, userId, entry }: { jamId: string; userId: string; entry?: JamDetailData["entries"][number] }) {
  const queryClient = useQueryClient()
  const [title, setTitle] = useState(entry?.title ?? "")
  const [software, setSoftware] = useState(entry?.software ?? "")
  const [imageUrl, setImageUrl] = useState(entry?.imageUrl ?? "")
  const submit = useMutation({
    mutationFn: () =>
      fetchJson<{ xpAwarded: number }>(`/api/jams/${jamId}`, {
        method: "POST",
        body: { action: "submit", title, software, imageUrl },
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["play"] })
      void queryClient.invalidateQueries({ queryKey: ["gamification"] })
    },
  })

  return (
    <form
      className={cn(cardClass, "grid gap-6 p-6 md:grid-cols-2")}
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        submit.mutate()
      }}
    >
      <ImageUpload userId={userId} value={imageUrl} onChange={setImageUrl} />
      <div className="flex flex-col gap-4">
        <h2 className="text-xl font-bold">{entry ? "Update your entry" : "Submit your render"}</h2>
        <label className="text-sm text-zinc-300">
          Title
          <input className={cn(inputClass, "mt-1.5")} value={title} maxLength={100} required onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label className="text-sm text-zinc-300">
          Software (optional)
          <input className={cn(inputClass, "mt-1.5")} value={software} maxLength={80} onChange={(e) => setSoftware(e.target.value)} />
        </label>
        {submit.error && <Notice tone="error">{submit.error.message}</Notice>}
        {submit.data && (
          <Notice tone="success">
            Your entry is in.{submit.data.xpAwarded > 0 && ` You earned ${submit.data.xpAwarded} XP.`} You can replace it until the deadline.
          </Notice>
        )}
        <button type="submit" className={cn(primaryButton, "mt-auto")} disabled={!imageUrl || submit.isPending}>
          {submit.isPending ? "Saving..." : entry ? "Save changes" : "Submit entry"}
        </button>
      </div>
    </form>
  )
}

export function JamDetail({ jamId }: { jamId: string }) {
  const { user, loading } = useAuth()
  const access = usePlayAccess()
  const now = useNow()
  const queryClient = useQueryClient()
  const { data, isLoading, error } = useQuery({
    queryKey: queryKeys.play.jam(jamId, user?.id ?? "none"),
    queryFn: () => fetchJson<JamDetailData>(`/api/jams/${jamId}`),
    enabled: Boolean(user),
    refetchInterval: 60_000,
  })
  const vote = useMutation({
    mutationFn: (entryId: string) =>
      fetchJson(`/api/jams/${jamId}`, { method: "POST", body: { action: "vote", entryId } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["play", "jam", jamId] }),
  })

  if (loading || isLoading) return <LoadingBlock className="h-96" />
  if (!user) return <SignInNotice>Create a free account or sign in to see this jam and vote.</SignInNotice>
  if (error || !data) return <Notice tone="error">{error?.message ?? "Jam not found"}</Notice>

  const { jam, entries, entryCount, myVote } = data
  const phase = getJamPhase(jam, now)
  const myEntry = entries.find((e) => e.isMine)
  const gallery = phase === "voting" || phase === "closed"
  const winner = entries.find((e) => e.entryId === jam.winner_entry_id)
  const sorted = winner ? [winner, ...entries.filter((e) => e !== winner)] : entries

  return (
    <div className="grid gap-10">
      <section className={cn(cardClass, "grid overflow-hidden lg:grid-cols-2")}>
        <div className="relative lg:order-2">
          <JamFacade jam={jam} now={now} className="h-56 w-full sm:h-72 lg:absolute lg:inset-0 lg:h-full" />
        </div>
        <div className="flex flex-col gap-6 p-6 sm:p-8">
          <div className="flex flex-wrap items-center gap-3">
            <PhaseBadge phase={phase} />
            <span className="text-sm text-zinc-300">
              {entryCount} {entryCount === 1 ? "entry" : "entries"}
            </span>
          </div>
          <div>
            <h2 className="text-3xl font-bold sm:text-4xl">{jam.title}</h2>
            <p className="mt-4 max-w-prose whitespace-pre-line leading-relaxed text-zinc-300">{jam.brief}</p>
          </div>
          <PhaseClock jam={jam} phase={phase} now={now} />
          {phase === "live" && <p className="text-sm text-zinc-400">The building lights up as the deadline gets closer.</p>}
        </div>
      </section>

      {jam.reference_image_url && (
        <section aria-labelledby="reference-title">
          <h2 id="reference-title" className="text-xl font-bold">
            Reference
          </h2>
          <RenderReveal src={jam.reference_image_url} alt={`Reference for ${jam.title}`} className="mt-4 max-w-3xl rounded-2xl" />
        </section>
      )}

      {phase === "live" &&
        !access.isLoading &&
        (access.unlocked ? (
          <SubmitForm jamId={jamId} userId={user.id} entry={myEntry} />
        ) : (
          <Notice>
            Finish all lessons in one chapter of a course to enter this jam. You can vote when the time to submit ends.{" "}
            <Link href={access.continueHref} className="font-semibold text-[#9ACD32] underline underline-offset-4">
              Go to my course
            </Link>
          </Notice>
        ))}
      {vote.error && <Notice tone="error">{vote.error.message}</Notice>}

      {gallery && (
        <section aria-labelledby="entries-title">
          <h2 id="entries-title" className="text-xl font-bold">
            Entries
          </h2>
          {sorted.length === 0 ? (
            <p className="mt-4 text-sm text-zinc-400">Nobody entered this jam.</p>
          ) : (
            <ul className="mt-5 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {sorted.map((entry, i) => (
                <li
                  key={entry.entryId}
                  className={cn(cardClass, "play-rise group overflow-hidden", entry === winner && "border-[#9ACD32] sm:col-span-2")}
                  style={{ "--d": `${Math.min(i, 8) * 70}ms` } as CSSProperties}
                >
                  <a href={entry.imageUrl} target="_blank" rel="noopener noreferrer">
                    <RenderReveal src={entry.imageUrl} alt={`${entry.title} by ${entry.author}`} />
                  </a>
                  <div className="flex items-start justify-between gap-3 p-4">
                    <div className="min-w-0">
                      {entry === winner && (
                        <p className="mb-1 flex items-center gap-1.5 text-sm font-bold text-[#9ACD32]">
                          <Trophy className="h-4 w-4" aria-hidden="true" />
                          Winner
                        </p>
                      )}
                      <p className="truncate font-semibold">{entry.title}</p>
                      <p className="truncate text-sm text-zinc-400">
                        {entry.isMine ? "You" : entry.author}
                        {entry.software && `, ${entry.software}`}
                      </p>
                    </div>
                    {entry.votes !== null ? (
                      <span className="shrink-0 text-sm text-zinc-300">
                        {entry.votes} {entry.votes === 1 ? "vote" : "votes"}
                      </span>
                    ) : (
                      !entry.isMine && (
                        <button
                          type="button"
                          aria-pressed={myVote === entry.entryId}
                          disabled={vote.isPending || myVote === entry.entryId}
                          onClick={() => vote.mutate(entry.entryId)}
                          className={cn(secondaryButton, "shrink-0 px-4", myVote === entry.entryId && "border-[#9ACD32] text-[#9ACD32] disabled:opacity-100")}
                        >
                          {myVote === entry.entryId && (
                            <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 500, damping: 16 }}>
                              <Check className="h-4 w-4" aria-hidden="true" />
                            </motion.span>
                          )}
                          {myVote === entry.entryId ? "Your vote" : "Vote"}
                        </button>
                      )
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  )
}
