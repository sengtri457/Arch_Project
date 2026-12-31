#!/usr/bin/env node
import { spawn, spawnSync } from "node:child_process"
import { readFileSync } from "node:fs"
import path from "node:path"

const KHMER_SCRIPT_PATTERN = /[\u1780-\u17FF]/
const SAFE_INTERNAL_LINK_PATTERN =
  /^\/(?:about|courses|projects|pricing|student-work|play|arcade|jams|quest|skill-tree|media|terms|privacy|#contact)(?:\/[a-z0-9-]+)?$/i

function parseArgs(argv) {
  const opts = {
    url: "http://localhost:3000",
    spawn: false,
    category: null,
    limit: null,
    minPass: 85,
    delayMs: 7000,
  }
  for (const arg of argv) {
    if (arg === "--spawn") opts.spawn = true
    else if (arg.startsWith("--url=")) opts.url = arg.slice(6).replace(/\/+$/, "")
    else if (arg.startsWith("--category=")) opts.category = arg.slice(11).trim()
    else if (arg.startsWith("--limit=")) opts.limit = Number.parseInt(arg.slice(8), 10)
    else if (arg.startsWith("--min-pass=")) opts.minPass = Number.parseFloat(arg.slice(11))
    else if (arg.startsWith("--delay-ms=")) opts.delayMs = Number.parseInt(arg.slice(11), 10)
  }
  return opts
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
    reasons.push(`status=${status}`)
    return { ...evalCase, status, latencyMs, passed: false, reasons }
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
  if (evalCase.requireKhmer && !KHMER_SCRIPT_PATTERN.test(answer)) reasons.push("missing=khmer")
  if (evalCase.requireSources && sources.length === 0) reasons.push("missing=sources")
  for (const s of sources) {
    if (!SAFE_INTERNAL_LINK_PATTERN.test(s.url) || s.url.includes("..")) {
      reasons.push(`unsafe-url=${s.url}`)
    }
  }
  return { id: evalCase.id, category: evalCase.category, status, latencyMs, intent, passed: reasons.length === 0, reasons }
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
    for (let i = 0; i < cases.length; i++) {
      const c = cases[i]
      const t0 = Date.now()
      const res = await fetch(`${opts.url}/api/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": `127.0.1.${(i % 200) + 1}`,
        },
        body: JSON.stringify({
          message: c.message,
          ...(c.history ? { history: c.history } : {}),
          ...(c.pageCourse ? { pageCourse: c.pageCourse } : {}),
        }),
      })
      const payload = await res.json().catch(() => null)
      const outcome = evaluateCase(c, res.status, Date.now() - t0, payload)
      results.push(outcome)
      console.log(`${outcome.passed ? "PASS" : "FAIL"} ${outcome.id} (${outcome.category}, ${outcome.latencyMs}ms)${outcome.reasons.length ? " -> " + outcome.reasons.join("; ") : ""}`)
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
    console.log(`\nOverall: ${passed}/${results.length} (${passRate}%) | p50=${percentile(latencies, 50)}ms | p95=${percentile(latencies, 95)}ms | minPass=${opts.minPass}%`)
    if (passRate < opts.minPass) process.exitCode = 1
  } finally {
    if (server?.pid) killTree(server.pid)
  }
}

main().catch((err) => {
  console.error("Eval runner failed:", err instanceof Error ? err.message : String(err))
  process.exit(1)
})
