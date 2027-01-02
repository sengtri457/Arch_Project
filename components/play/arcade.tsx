"use client"

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { animate, AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { Check, X } from "lucide-react"
import { useAuth } from "@/components/auth-provider"
import {
  comboFromKeyPress,
  combosMatch,
  gradeDrill,
  neededToPass,
  pickChoices,
  pickDrill,
  type ArcadeConfig,
  type DrillResult,
  type Shortcut,
} from "@/lib/gamification/hotkeys"
import { fetchJson } from "@/lib/fetch-json"
import { queryKeys } from "@/lib/react-query/query-keys"
import { cn } from "@/lib/utils"
import { Keyboard } from "./keyboard"
import { cardClass, primaryButton } from "./play-config"
import { LoadingBlock, Notice, SignInNotice } from "./play-ui"
import { SoftwareLogo } from "./software-logo"

type Mode = "keys" | "tap"
type FinishResult = DrillResult & { durationMs: number; xpAwarded: number }

interface Drill {
  runId: string | null
  shortcuts: Shortcut[]
  passPct: number
  choices: string[][]
  startedAt: number
}

interface LeaderboardRow {
  name: string
  score: number
  correct: number
  durationMs: number
  isMe: boolean
}

/** Runs by itself so the rest of the drill does not re-render ten times a second. */
function Clock({ startedAt }: { startedAt: number }) {
  const [now, setNow] = useState(startedAt)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 100)
    return () => clearInterval(timer)
  }, [])
  return (
    <span role="timer" aria-label="Time used" aria-live="off" className="w-16 text-right font-semibold tabular-nums text-white">
      {(Math.max(0, now - startedAt) / 1000).toFixed(1)}s
    </span>
  )
}

function CountUp({ value }: { value: number }) {
  const reduced = useReducedMotion()
  const [shown, setShown] = useState(0)
  useEffect(() => {
    const controls = animate(0, value, {
      duration: reduced ? 0 : 1.1,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (v) => setShown(Math.round(v)),
    })
    return () => controls.stop()
  }, [reduced, value])
  return (
    <>
      <span aria-hidden="true">{shown.toLocaleString()}</span>
      <span className="sr-only">{value} points</span>
    </>
  )
}

/** `config` holds only what students may see. */
export function Arcade({ config }: { config: ArcadeConfig }) {
  const { user, loading } = useAuth()
  const queryClient = useQueryClient()
  const [software, setSoftware] = useState(config.software[0]?.id ?? "")
  const [mode, setMode] = useState<Mode>("keys")
  const [drill, setDrill] = useState<Drill | null>(null)
  const [answers, setAnswers] = useState<string[]>([])
  const [result, setResult] = useState<FinishResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const answersRef = useRef<string[]>([])
  const drillRef = useRef<HTMLElement>(null)

  const leaderboard = useQuery({
    queryKey: queryKeys.play.arcade(user?.id ?? "none", software),
    queryFn: () => fetchJson<{ leaderboard: LeaderboardRow[] }>(`/api/arcade?software=${software}`),
    enabled: Boolean(user && software),
  })

  // Touch devices have no keyboard, so start them on answer buttons.
  useEffect(() => {
    if (window.matchMedia("(pointer: coarse)").matches) setMode("tap")
  }, [])

  const reset = () => {
    setDrill(null)
    setResult(null)
    setAnswers([])
    setError("")
    answersRef.current = []
  }

  const start = async () => {
    const pool = config.software.find((p) => p.id === software)?.shortcuts ?? []
    reset()
    setBusy(true)
    try {
      const run = user
        ? await fetchJson<{ runId: string; shortcuts: Shortcut[]; passPct: number }>("/api/arcade", {
            method: "POST",
            body: { action: "start", software },
          })
        : { runId: null, shortcuts: pickDrill(pool, config.drillLength), passPct: config.passPct }
      setDrill({
        ...run,
        choices: run.shortcuts.map((s) => pickChoices(pool, s.combo)),
        startedAt: Date.now(),
      })
      // Bring the prompt and the whole keyboard into view.
      drillRef.current?.scrollIntoView({ block: "start" })
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const answer = useCallback(
    async (combo: string) => {
      if (!drill || answersRef.current.length >= drill.shortcuts.length) return
      const next = [...answersRef.current, combo]
      answersRef.current = next
      setAnswers(next)
      if (next.length < drill.shortcuts.length) return

      const durationMs = Date.now() - drill.startedAt
      if (!drill.runId) {
        setResult({ ...gradeDrill(drill.shortcuts, next, durationMs, drill.passPct), durationMs, xpAwarded: 0 })
        return
      }
      setBusy(true)
      try {
        setResult(
          await fetchJson<FinishResult>("/api/arcade", {
            method: "POST",
            body: { action: "finish", runId: drill.runId, answers: next },
          })
        )
        void queryClient.invalidateQueries({ queryKey: ["play"] })
        void queryClient.invalidateQueries({ queryKey: ["gamification"] })
      } catch (err) {
        setError((err as Error).message)
        setDrill(null)
      } finally {
        setBusy(false)
      }
    },
    [drill, queryClient]
  )

  const isRunning = Boolean(drill && !result && answers.length < drill.shortcuts.length)

  useEffect(() => {
    if (!isRunning || mode !== "keys") return
    const onKeyDown = (e: KeyboardEvent) => {
      // Leave Tab, Escape and Enter alone so keyboard users can still reach the buttons.
      if (["Tab", "Escape", "Enter"].includes(e.key)) return
      const combo = comboFromKeyPress(e)
      if (!combo) return
      e.preventDefault()
      if (!e.repeat) void answer(combo)
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [answer, isRunning, mode])

  const programName = config.software.find((p) => p.id === software)?.name ?? ""
  const index = answers.length
  const prompt = drill && isRunning ? drill.shortcuts[index] : undefined
  const lastShortcut = drill && index > 0 ? drill.shortcuts[index - 1] : undefined
  const lastRight = Boolean(lastShortcut && combosMatch(answers[index - 1], lastShortcut.combo))

  const marks = drill
    ? drill.shortcuts.map((s, i) => (i < index ? combosMatch(answers[i], s.combo) : null))
    : []
  let inARow = 0
  while (inARow < index && marks[index - 1 - inARow]) inARow++
  const flash =
    lastShortcut && isRunning
      ? { id: index, right: lastShortcut.combo, wrong: lastRight ? undefined : answers[index - 1] }
      : undefined

  if (config.software.length === 0) return <Notice>The Arcade has no shortcuts right now. Please come back later.</Notice>

  return (
    <div className="grid items-start gap-8 lg:grid-cols-[1fr_320px]">
      <section ref={drillRef} aria-label="Drill" className={cn(cardClass, "scroll-mt-28 p-5 sm:p-8")}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap rounded-xl border border-zinc-800 bg-[#0b0b12] p-1" role="group" aria-label="Software">
            {config.software.map((s) => (
              <button
                key={s.id}
                type="button"
                aria-pressed={software === s.id}
                disabled={isRunning || busy}
                onClick={() => {
                  reset()
                  setSoftware(s.id)
                }}
                className={cn(
                  "relative min-h-11 cursor-pointer rounded-xl px-4 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9ACD32] disabled:cursor-not-allowed",
                  software === s.id ? "text-[#0A0E04]" : "text-zinc-300 hover:text-white disabled:text-zinc-600"
                )}
              >
                {software === s.id && (
                  <motion.span
                    layoutId="arcade-software"
                    className="absolute inset-0 rounded-xl bg-[#9ACD32]"
                    transition={{ type: "spring", stiffness: 420, damping: 34 }}
                  />
                )}
                <span className="relative flex items-center gap-2.5">
                  <SoftwareLogo name={s.name} />
                  {s.name}
                </span>
              </button>
            ))}
          </div>
          <button
            type="button"
            className="min-h-11 cursor-pointer text-sm text-zinc-400 underline underline-offset-4 hover:text-white"
            onClick={() => setMode(mode === "keys" ? "tap" : "keys")}
          >
            {mode === "keys" ? "Use answer buttons" : "Use my keyboard"}
          </button>
        </div>

        {drill && (
          <div className="mt-7 flex items-center gap-4 text-sm">
            <div className="flex flex-1 gap-1.5" aria-hidden="true">
              {marks.map((mark, i) => (
                <span key={i} className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-800">
                  {mark !== null && (
                    <motion.span
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: 1 }}
                      transition={{ duration: 0.25 }}
                      className={cn("block h-full origin-left rounded-full", mark ? "bg-[#9ACD32]" : "bg-amber-400")}
                    />
                  )}
                </span>
              ))}
            </div>
            {isRunning && <Clock startedAt={drill.startedAt} />}
          </div>
        )}

        <div className="mt-5 flex min-h-52 flex-col items-center justify-center text-center">
          {error && <Notice tone="error">{error}</Notice>}

          {!drill && !busy && !error && (
            <>
              <SoftwareLogo key={software} name={programName} className="play-rise mb-5 h-16 w-16" />
              <p className="text-2xl font-bold sm:text-3xl">{mode === "keys" ? "Keep your hands on the keyboard" : "How many shortcuts do you know?"}</p>
              <p className="mt-3 max-w-md text-zinc-300">You see a tool name and give its shortcut. The clock starts when you press the button.</p>
            </>
          )}

          {prompt && drill && (
            <>
              <p className="flex items-center gap-2 text-sm text-zinc-400">
                <SoftwareLogo name={programName} />
                {programName}, {index + 1} of {drill.shortcuts.length}
              </p>
              <div className="relative mt-3 flex min-h-14 w-full items-center justify-center">
                <AnimatePresence mode="popLayout" initial={false}>
                  <motion.p
                    key={index}
                    data-prompt=""
                    initial={{ opacity: 0, x: 48 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -48 }}
                    transition={{ duration: 0.2, ease: "easeOut" }}
                    className="text-4xl font-bold sm:text-5xl"
                  >
                    {prompt.action}
                  </motion.p>
                </AnimatePresence>
              </div>
              {mode === "keys" ? (
                <p className="mt-4 text-zinc-300">Press the shortcut on your keyboard</p>
              ) : (
                <div className="mt-6 grid w-full max-w-md grid-cols-2 gap-3">
                  {drill.choices[index].map((combo) => (
                    <button key={combo} type="button" className="play-cap min-h-14 cursor-pointer px-3 text-base hover:border-zinc-500 active:translate-y-[3px] active:border-[#9ACD32]" onClick={() => void answer(combo)}>
                      {combo}
                    </button>
                  ))}
                </div>
              )}
              <p
                aria-live="polite"
                className={cn("mt-6 min-h-6 text-sm", lastRight ? "text-[#9ACD32]" : "text-amber-300")}
              >
                {lastShortcut &&
                  (lastRight ? (inARow > 1 ? `Correct. ${inARow} in a row` : "Correct") : `${lastShortcut.action} is ${lastShortcut.combo}. You pressed ${answers[index - 1]}.`)}
              </p>
            </>
          )}

          {result && drill && (
            <div className="w-full">
              <div className="relative mx-auto mt-4 w-fit">
                <p className={cn("text-7xl font-bold tabular-nums tracking-tight sm:text-8xl", result.passed ? "text-[#9ACD32]" : "text-white")}>
                  <CountUp value={result.score} />
                </p>
                {result.passed && (
                  <p
                    className="play-stamp absolute -right-16 -top-3 rotate-12 rounded-md border-[3px] border-[#9ACD32] bg-[#060010]/80 px-3 py-0.5 text-lg font-bold text-[#9ACD32] sm:-right-28 sm:text-xl"
                    style={{ "--d": "900ms" } as CSSProperties}
                  >
                    Passed
                  </p>
                )}
              </div>
              <p className="mt-2 text-zinc-300">
                {result.correct} of {result.total} right in {(result.durationMs / 1000).toFixed(1)} seconds
              </p>
              <p className="mt-2 text-sm text-zinc-400">
                {result.xpAwarded > 0
                  ? `You earned ${result.xpAwarded} XP.`
                  : result.passed
                    ? user
                      ? "Passed. You already earned today's XP for this software."
                      : "Passed. Sign in to save scores and earn XP."
                    : `Get ${neededToPass(result.total, drill.passPct)} of ${result.total} right to pass.`}
              </p>
              <ul className="mx-auto mt-6 grid max-w-lg gap-2 text-left text-sm sm:grid-cols-2">
                {drill.shortcuts.map((shortcut, i) => {
                  const right = combosMatch(answers[i], shortcut.combo)
                  return (
                    <li key={shortcut.id} className="play-rise flex items-center gap-2.5 rounded-lg bg-[#0f0f16] px-3 py-2.5" style={{ "--d": `${200 + i * 50}ms` } as CSSProperties}>
                      {right ? <Check className="h-4 w-4 shrink-0 text-[#9ACD32]" aria-hidden="true" /> : <X className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />}
                      <span className="min-w-0 flex-1 text-zinc-200">{shortcut.action}</span>
                      <span className={cn("shrink-0 font-semibold", right ? "text-[#9ACD32]" : "text-amber-300")}>
                        <span className="sr-only">{right ? "Right: " : "Missed: "}</span>
                        {shortcut.combo}
                      </span>
                    </li>
                  )
                })}
              </ul>
            </div>
          )}

          {busy && !isRunning && <p className="mt-4 text-sm text-zinc-400">One moment...</p>}

          {!isRunning && !busy && (
            <button type="button" onClick={() => void start()} disabled={loading} className={cn(primaryButton, "mt-8 min-h-12 px-8 text-base")}>
              {result ? "Play again" : "Start drill"}
            </button>
          )}
        </div>
        {!result && <Keyboard flash={flash} wave={!drill} className={cn("mt-8", mode === "tap" && "hidden sm:grid")} />}
        <p className="mt-8 text-xs leading-relaxed text-zinc-400">
          Shortcuts are the Windows defaults. On a Mac, press Cmd where you see Ctrl.
        </p>
      </section>

      <section aria-labelledby="leaderboard-title">
        <h2 id="leaderboard-title" className="flex items-center gap-2.5 text-lg font-bold">
          <SoftwareLogo name={programName} />
          {programName} best scores
        </h2>
        <div className="mt-4">
          {!user ? (
            <SignInNotice>You can practice as a guest. Scores and XP need an account.</SignInNotice>
          ) : leaderboard.isLoading ? (
            <LoadingBlock />
          ) : leaderboard.error ? (
            <Notice tone="error">{leaderboard.error.message}</Notice>
          ) : leaderboard.data?.leaderboard.length ? (
            <ol className={cn(cardClass, "divide-y divide-zinc-800 overflow-hidden")}>
              {leaderboard.data.leaderboard.map((row, i) => (
                <li
                  key={i}
                  className={cn("play-rise flex items-center gap-3 px-4 py-3.5 text-sm", row.isMe && "bg-[#9ACD32]/10")}
                  style={{ "--d": `${i * 50}ms` } as CSSProperties}
                >
                  <span className={cn("w-6 text-base font-bold tabular-nums", i === 0 ? "text-[#9ACD32]" : "text-zinc-500")}>{i + 1}</span>
                  <span className={cn("flex-1 truncate", row.isMe && "font-semibold text-[#9ACD32]")}>
                    {row.isMe ? "You" : row.name}
                  </span>
                  <span className="font-semibold tabular-nums">{row.score}</span>
                </li>
              ))}
            </ol>
          ) : (
            <Notice>No scores yet. Finish a drill to set the first one.</Notice>
          )}
        </div>
      </section>
    </div>
  )
}
