#!/usr/bin/env node
import { spawn, spawnSync } from "node:child_process"
import { readFileSync } from "node:fs"
import path from "node:path"

const KHMER_SCRIPT_PATTERN = /[\u1780-\u17FF]/
const FOREIGN_SCRIPT_IN_KHMER_PATTERN =
  /[\u0400-\u04FF\u0600-\u06FF\u0900-\u0DFF\u0E00-\u0EFF\u1000-\u109F\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]/
const SAFE_INTERNAL_LINK_PATTERN =
  /^\/(?:about|courses|projects|pricing|student-work|play|arcade|jams|quest|skill-tree|media|terms|privacy|#contact)(?:\/[a-z0-9-]+)?$/i

function clampInt(value, min, max, fallback) {
  if (!Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, Math.trunc(value)))
}

function parseArgs(argv) {
  const opts = {
    url: "http://localhost:3000",
    spawn: false,
    category: null,
    limit: null,
    minPass: 85,
    delayMs: 3000,
    retries: 2,
    retryWaitMs: 10000,
    maxConsecutive502: 3,
    verbose: false,
  }
  for (const arg of argv) {
    if (arg === "--spawn") opts.spawn = true
    else if (arg === "--verbose") opts.verbose = true
    else if (arg.startsWith("--url=")) opts.url = arg.slice(6).replace(/\/+$/, "")
    else if (arg.startsWith("--category=")) opts.category = arg.slice(11).trim()
    else if (arg.startsWith("--limit=")) opts.limit = Number.parseInt(arg.slice(8), 10)
    else if (arg.startsWith("--min-pass=")) opts.minPass = Number.parseFloat(arg.slice(11))
    else if (arg.startsWith("--delay-ms=")) opts.delayMs = Number.parseInt(arg.slice(11), 10)
    else if (arg.startsWith("--retries=")) {
      opts.retries = clampInt(Number.parseInt(arg.slice(10), 10), 0, 5, 2)
    } else if (arg.startsWith("--retry-wait-ms=")) {
      opts.retryWaitMs = clampInt(Number.parseInt(arg.slice(16), 10), 500, 60000, 10000)
    } else if (arg.startsWith("--max-consecutive-502=")) {
      opts.maxConsecutive502 = clampInt(Number.parseInt(arg.slice(22), 10), 1, 24, 3)
    }
  }
  return opts
}

function formatPreview(text, maxLen = 160) {
  if (typeof text !== "string") return ""
  const singleLine = text.replace(/\s+/g, " ").trim()
  return singleLine.length <= maxLen ? singleLine : `${singleLine.slice(0, maxLen - 3)}...`
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function percentile(values, p) {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))
  return Math.round(sorted[idx] ?? 0)
}

function evaluateCase(evalCase, status, latencyMs, payload) {
  const reasons = []
  if (status !== 200 || !payload?.success || !payload.data) {
    const errorCode = payload?.error?.code
    reasons.push(errorCode ? `status=${status} (${errorCode})` : `status=${status}`)
    return {
      id: evalCase.id,
      category: evalCase.category,
      status,
      latencyMs,
      intent: undefined,
      sourceCount: 0,
      answerPreview: "",
      passed: false,
      reasons,
    }
  }
  const { answer, intent, sources = [] } = payload.data
  if (!evalCase.expectedIntents.includes(intent)) {
    reasons.push(`intent=${intent} expected=[${evalCase.expectedIntents.join(",")}]`)
  }
  for (const pat of evalCase.requiredPatterns ?? []) {
    if (!new RegExp(pat, "i").test(answer)) reasons.push(`missing=/${pat}/i`)
  }
  for (const pat of evalCase.forbiddenPatterns ?? []) {
    if (new RegExp(pat, "i").test(answer)) reasons.push(`forbidden=/${pat}/i`)
  }
  if (evalCase.requireKhmer) {
    if (!KHMER_SCRIPT_PATTERN.test(answer)) reasons.push("missing=khmer")
    const foreignMatch = FOREIGN_SCRIPT_IN_KHMER_PATTERN.exec(answer)
    if (foreignMatch) reasons.push(`unexpected-script=${foreignMatch[0]}`)
  }
  if (evalCase.requireSources && sources.length === 0) reasons.push("missing=sources")
  for (const s of sources) {
    if (!SAFE_INTERNAL_LINK_PATTERN.test(s.url) || s.url.includes("..")) {
      reasons.push(`unsafe-url=${s.url}`)
    }
  }
  return {
    id: evalCase.id,
    category: evalCase.category,
    status,
    latencyMs,
    intent,
    sourceCount: sources.length,
    answerPreview: formatPreview(answer),
    passed: reasons.length === 0,
    reasons,
  }
}

async function waitForServer(baseUrl, timeoutMs = 45_000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${baseUrl}/api/chat`, { method: "GET" })
      if (res.status >= 200 && res.status < 500) return true
    } catch {
      // Wait for startup
    }
    await wait(500)
  }
  return false
}

function killTree(pid) {
  if (!pid) return
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore" })
  } else {
    try {
      process.kill(-pid, "SIGTERM")
    } catch {
      // Already exited
    }
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2))
  const datasetPath = path.resolve(process.cwd(), "lib/chatbot/eval-cases.json")
  let cases = JSON.parse(readFileSync(datasetPath, "utf8"))
  if (opts.category) cases = cases.filter((c) => c.category === opts.category)
  if (Number.isFinite(opts.limit) && opts.limit > 0) cases = cases.slice(0, opts.limit)
  if (cases.length === 0) {
    console.error("No eval cases matched the selected filters.")
    process.exit(1)
  }

  let server = null
  try {
    if (opts.spawn) {
      server = spawn("pnpm dev", {
        cwd: process.cwd(),
        shell: true,
        stdio: "ignore",
        env: { ...process.env },
      })
      const ready = await waitForServer(opts.url)
      if (!ready) {
        console.error(`Eval server did not become ready at ${opts.url}`)
        process.exitCode = 1
        return
      }
    }

    const results = []
    let totalRetries = 0
    let consecutive502 = 0
    let abortedEarly = false
    for (let i = 0; i < cases.length; i++) {
      const c = cases[i]
      let res = null
      let payload = null
      let attempts = 0
      const caseStart = Date.now()
      for (let attempt = 0; attempt <= opts.retries; attempt++) {
        attempts = attempt + 1
        res = await fetch(`${opts.url}/api/chat`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-forwarded-for": `127.0.1.${((i + attempt * 50) % 200) + 1}`,
          },
          body: JSON.stringify({
            message: c.message,
            ...(c.history ? { history: c.history } : {}),
            ...(c.pageCourse ? { pageCourse: c.pageCourse } : {}),
          }),
        })
        payload = await res.json().catch(() => null)
        const errorCode = payload?.error?.code
        const retryable =
          (res.status === 502 && errorCode !== "AI_NOT_CONFIGURED") || res.status === 429
        if (retryable && attempt < opts.retries) {
          const backoffMs = opts.retryWaitMs * (attempt + 1)
          if (opts.verbose) {
            console.log(`RETRY ${c.id} status=${res.status} attempt=${attempts}/${opts.retries + 1} wait=${backoffMs}ms`)
          }
          await wait(backoffMs)
          continue
        }
        break
      }
      const totalLatencyMs = Date.now() - caseStart
      totalRetries += attempts - 1
      if (res.status === 502) consecutive502 += 1
      else consecutive502 = 0

      const outcome = evaluateCase(c, res.status, totalLatencyMs, payload)
      results.push(outcome)
      const attemptNote = attempts > 1 ? `, attempts=${attempts}` : ""
      console.log(`${outcome.passed ? "PASS" : "FAIL"} ${outcome.id} (${outcome.category}, ${outcome.latencyMs}ms${attemptNote})${outcome.reasons.length ? " -> " + outcome.reasons.join("; ") : ""}`)
      if (opts.verbose) {
        const preview = outcome.answerPreview ? ` answer="${outcome.answerPreview}"` : ""
        console.log(`  intent=${outcome.intent ?? "NONE"} sources=${outcome.sourceCount}${preview}`)
      }
      if (consecutive502 >= opts.maxConsecutive502) {
        console.error(
          `Aborting eval early after ${consecutive502} consecutive HTTP 502 responses (check DEEPSEEK_API_KEY, provider endpoint, or quota).`
        )
        abortedEarly = true
        process.exitCode = 1
        break
      }
      if (i < cases.length - 1 && opts.delayMs > 0) await wait(opts.delayMs)
    }

    const passed = results.filter((r) => r.passed).length
    const passRate = Math.round((passed / results.length) * 1000) / 10
    const latencies = results.map((r) => r.latencyMs)
    const categories = new Map()
    for (const r of results) {
      const cur = categories.get(r.category) ?? { total: 0, passed: 0 }
      cur.total += 1
      if (r.passed) cur.passed += 1
      categories.set(r.category, cur)
    }

    console.log("\n| Category | Passed | Total | Pass Rate |")
    console.log("|---|---:|---:|---:|")
    for (const [cat, s] of categories) {
      console.log(`| ${cat} | ${s.passed} | ${s.total} | ${Math.round((s.passed / s.total) * 1000) / 10}% |`)
    }
    console.log(`\nOverall: ${passed}/${results.length} (${passRate}%) | retries=${totalRetries} | p50=${percentile(latencies, 50)}ms | p95=${percentile(latencies, 95)}ms | minPass=${opts.minPass}%${abortedEarly ? " | ABORTED_EARLY" : ""}`)
    if (passRate < opts.minPass || abortedEarly) process.exitCode = 1
  } finally {
    if (server?.pid) killTree(server.pid)
  }
}

main().catch((err) => {
  console.error("Eval runner failed:", err instanceof Error ? err.message : String(err))
  process.exit(1)
})
