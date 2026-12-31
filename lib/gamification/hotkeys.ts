export type ArcadeSoftware = "sketchup" | "photoshop" | "indesign"

export interface Shortcut {
  id: string
  action: string
  combo: string
}

export const ARCADE_SOFTWARE: { id: ArcadeSoftware; name: string }[] = [
  { id: "sketchup", name: "SketchUp" },
  { id: "photoshop", name: "Photoshop" },
  { id: "indesign", name: "InDesign" },
]

export const DRILL_LENGTH = 10
export const DRILL_PASS_PCT = 80
export const DRILL_MAX_MS = 10 * 60 * 1000

function list(prefix: string, rows: [action: string, combo: string][]): Shortcut[] {
  return rows.map(([action, combo]) => ({
    id: `${prefix}:${action.toLowerCase().replace(/[^a-z]+/g, "-")}`,
    action,
    combo,
  }))
}

// Windows defaults. Ctrl+N, Ctrl+T and Ctrl+W are left out because browsers do not let a page catch them.
export const SHORTCUTS: Record<ArcadeSoftware, Shortcut[]> = {
  sketchup: list("sketchup", [
    ["Select", "Space"],
    ["Line", "L"],
    ["Eraser", "E"],
    ["Rectangle", "R"],
    ["Circle", "C"],
    ["Arc", "A"],
    ["Push/Pull", "P"],
    ["Move", "M"],
    ["Rotate", "Q"],
    ["Scale", "S"],
    ["Offset", "F"],
    ["Tape Measure", "T"],
    ["Paint Bucket", "B"],
    ["Orbit", "O"],
    ["Pan", "H"],
    ["Zoom", "Z"],
    ["Zoom Extents", "Shift+Z"],
    ["Make Component", "G"],
  ]),
  photoshop: list("photoshop", [
    ["Move Tool", "V"],
    ["Marquee Tool", "M"],
    ["Lasso Tool", "L"],
    ["Crop Tool", "C"],
    ["Eyedropper Tool", "I"],
    ["Healing Brush Tool", "J"],
    ["Brush Tool", "B"],
    ["Clone Stamp Tool", "S"],
    ["Gradient Tool", "G"],
    ["Pen Tool", "P"],
    ["Swap foreground and background colors", "X"],
    ["Reset default colors", "D"],
    ["Duplicate layer", "Ctrl+J"],
    ["Merge layers", "Ctrl+E"],
    ["Group layers", "Ctrl+G"],
    ["Levels", "Ctrl+L"],
    ["Curves", "Ctrl+M"],
    ["Hue/Saturation", "Ctrl+U"],
    ["Invert", "Ctrl+I"],
    ["Deselect", "Ctrl+D"],
  ]),
  indesign: list("indesign", [
    ["Selection Tool", "V"],
    ["Direct Selection Tool", "A"],
    ["Page Tool", "Shift+P"],
    ["Gap Tool", "U"],
    ["Type Tool", "T"],
    ["Rectangle Frame Tool", "F"],
    ["Rectangle Tool", "M"],
    ["Eyedropper Tool", "I"],
    ["Hand Tool", "H"],
    ["Zoom Tool", "Z"],
    ["Toggle Preview mode", "W"],
    ["Place a file", "Ctrl+D"],
    ["Group objects", "Ctrl+G"],
    ["Lock object", "Ctrl+L"],
    ["Text Frame Options", "Ctrl+B"],
    ["Open Links panel", "Ctrl+Shift+D"],
    ["Step and Repeat", "Ctrl+Alt+U"],
  ]),
}

export function isArcadeSoftware(value: unknown): value is ArcadeSoftware {
  return typeof value === "string" && Object.hasOwn(SHORTCUTS, value)
}

export function getShortcut(software: ArcadeSoftware, id: string): Shortcut | undefined {
  return SHORTCUTS[software].find((s) => s.id === id)
}

export function shuffle<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

export function pickDrill(software: ArcadeSoftware, random?: () => number): string[] {
  return shuffle(SHORTCUTS[software], random)
    .slice(0, DRILL_LENGTH)
    .map((s) => s.id)
}

/** Four answer buttons for touch screens: the right one plus three others. */
export function pickChoices(software: ArcadeSoftware, id: string, random?: () => number): string[] {
  const answer = getShortcut(software, id)
  if (!answer) return []
  const others = shuffle(
    SHORTCUTS[software].filter((s) => s.combo !== answer.combo).map((s) => s.combo),
    random
  ).slice(0, 3)
  return shuffle([answer.combo, ...others], random)
}

export interface KeyPress {
  key: string
  code: string
  ctrlKey: boolean
  metaKey: boolean
  altKey: boolean
  shiftKey: boolean
}

/** Turns a key press into "Ctrl+Shift+D" form. Returns null while only modifier keys are down. */
export function comboFromKeyPress(e: KeyPress): string | null {
  if (["Control", "Meta", "Alt", "Shift", "CapsLock", "AltGraph"].includes(e.key)) return null
  const codeLetter = /^Key([A-Z])$/.exec(e.code)?.[1]
  let key = e.key
  if (key === " ") key = "Space"
  else if (/^[a-z]$/i.test(key)) key = key.toUpperCase()
  // Alt and non-Latin layouts (Khmer) change e.key, so use the physical key instead.
  else if (codeLetter) key = codeLetter

  const parts: string[] = []
  if (e.ctrlKey || e.metaKey) parts.push("Ctrl")
  if (e.altKey) parts.push("Alt")
  if (e.shiftKey) parts.push("Shift")
  return [...parts, key].join("+")
}

function normalizeCombo(combo: string): string {
  const parts = combo.split("+")
  const key = parts.pop() ?? ""
  return [...parts.sort(), key].join("+").toLowerCase()
}

export function combosMatch(a: string, b: string): boolean {
  return normalizeCombo(a) === normalizeCombo(b)
}

export interface DrillResult {
  correct: number
  total: number
  accuracyPct: number
  score: number
  passed: boolean
}

export function gradeDrill(
  software: ArcadeSoftware,
  shortcutIds: string[],
  answers: unknown[],
  durationMs: number
): DrillResult {
  const total = shortcutIds.length
  const correct = shortcutIds.filter((id, i) => {
    const answer = answers[i]
    const shortcut = getShortcut(software, id)
    return Boolean(shortcut && typeof answer === "string" && combosMatch(answer, shortcut.combo))
  }).length
  const accuracy = total > 0 ? correct / total : 0
  // 100 points per right answer, plus up to 600 for finishing in under a minute, scaled by accuracy.
  const speedBonus = Math.round(accuracy * Math.max(0, 60 - durationMs / 1000) * 10)
  const accuracyPct = Math.round(accuracy * 100)
  return {
    correct,
    total,
    accuracyPct,
    score: correct * 100 + speedBonus,
    passed: total > 0 && accuracyPct >= DRILL_PASS_PCT,
  }
}
