export interface Shortcut {
  id: string
  action: string
  combo: string
  hidden?: boolean
}

export interface ArcadeProgram {
  /** Saved with every score, so it never changes after the program is added. */
  id: string
  name: string
  hidden?: boolean
  shortcuts: Shortcut[]
}

/** Everything an admin can change in Admin > Hotkey Arcade. */
export interface ArcadeConfig {
  drillLength: number
  passPct: number
  software: ArcadeProgram[]
}

export const DRILL_MAX_MS = 10 * 60 * 1000
/** A game needs four different answer buttons. */
export const MIN_SHORTCUTS = 4
export const DRILL_LENGTH_RANGE = { min: 4, max: 20 }
export const PASS_PCT_RANGE = { min: 10, max: 100 }
const MAX_PROGRAMS = 12
const MAX_SHORTCUTS = 200

function list(prefix: string, rows: [action: string, combo: string][]): Shortcut[] {
  return rows.map(([action, combo]) => ({
    id: `${prefix}:${action.toLowerCase().replace(/[^a-z]+/g, "-")}`,
    action,
    combo,
  }))
}

// Windows defaults. Ctrl+N, Ctrl+T and Ctrl+W are left out because browsers do not let a page catch them.
const SHORTCUTS = {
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

/** The starting list. It is used until an admin saves changes. */
export const DEFAULT_ARCADE_CONFIG: ArcadeConfig = {
  drillLength: 10,
  passPct: 80,
  software: [
    { id: "sketchup", name: "SketchUp", shortcuts: SHORTCUTS.sketchup },
    { id: "photoshop", name: "Photoshop", shortcuts: SHORTCUTS.photoshop },
    { id: "indesign", name: "InDesign", shortcuts: SHORTCUTS.indesign },
  ],
}

/** What students see: no hidden items, and no program with too few shortcuts for a game. */
export function getPlayableConfig(config: ArcadeConfig): ArcadeConfig {
  return {
    ...config,
    software: config.software
      .filter((program) => !program.hidden)
      .map((program) => ({ ...program, shortcuts: program.shortcuts.filter((s) => !s.hidden) }))
      .filter((program) => program.shortcuts.length >= MIN_SHORTCUTS),
  }
}

export function shuffle<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

export function pickDrill(shortcuts: readonly Shortcut[], length: number, random?: () => number): Shortcut[] {
  return shuffle(shortcuts, random)
    .slice(0, length)
    .map(({ id, action, combo }) => ({ id, action, combo }))
}

/** Four answer buttons for touch screens: the right one plus three others. */
export function pickChoices(shortcuts: readonly Shortcut[], combo: string, random?: () => number): string[] {
  const others = shuffle(
    shortcuts.filter((s) => s.combo !== combo).map((s) => s.combo),
    random
  ).slice(0, 3)
  return shuffle([combo, ...others], random)
}

export interface KeyPress {
  key: string
  code: string
  ctrlKey: boolean
  metaKey: boolean
  altKey: boolean
  shiftKey: boolean
}

// Physical keys whose character changes with Shift or with the keyboard language.
const KEY_BY_CODE: Record<string, string> = {
  Minus: "-", Equal: "=", BracketLeft: "[", BracketRight: "]", Backslash: "\\", Semicolon: ";",
  Quote: "'", Backquote: "`", Comma: ",", Period: ".", Slash: "/", NumpadAdd: "=",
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
  else key = /^Digit(\d)$/.exec(e.code)?.[1] ?? KEY_BY_CODE[e.code] ?? key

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

const MODIFIERS = ["Ctrl", "Alt", "Shift"]
const MODIFIER_NAMES: Record<string, string> = { ctrl: "Ctrl", control: "Ctrl", cmd: "Ctrl", alt: "Alt", option: "Alt", shift: "Shift" }
const NAMED_KEYS = [
  "Space", "Delete", "Insert", "Home", "End", "PageUp", "PageDown",
  "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight",
  "F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "F10",
]

/** Writes a typed shortcut in the "Ctrl+Shift+D" form. Returns null when a game cannot read it. */
export function parseCombo(text: string): string | null {
  const parts = text.split("+").map((part) => part.trim())
  const last = parts.pop() ?? ""
  if (parts.some((part) => !Object.hasOwn(MODIFIER_NAMES, part.toLowerCase()))) return null
  const modifiers = new Set(parts.map((part) => MODIFIER_NAMES[part.toLowerCase()]))
  const key = /^[a-z0-9]$/i.test(last)
    ? last.toUpperCase()
    : (NAMED_KEYS.find((name) => name.toLowerCase() === last.toLowerCase()) ??
      Object.values(KEY_BY_CODE).find((name) => name === last))
  if (!key) return null
  // The browser or Windows takes these before the page sees them.
  if (modifiers.has("Ctrl") && ["N", "T", "W"].includes(key)) return null
  if (modifiers.has("Alt") && ["F4", "Space"].includes(key)) return null
  if (modifiers.has("Ctrl") && modifiers.has("Alt") && key === "Delete") return null
  return [...MODIFIERS.filter((name) => modifiers.has(name)), key].join("+")
}

function readName(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, max) : ""
}

function readNumber(value: unknown, range: { min: number; max: number }, label: string): number {
  if (!Number.isInteger(value) || Number(value) < range.min || Number(value) > range.max) {
    throw new Error(`${label} must be a whole number from ${range.min} to ${range.max}`)
  }
  return Number(value)
}

/** Checks a config sent by the admin page. Throws an error the admin can read. */
export function parseArcadeConfig(input: any): ArcadeConfig {
  const programs = input?.software
  if (!Array.isArray(programs) || programs.length > MAX_PROGRAMS) {
    throw new Error(`You can have up to ${MAX_PROGRAMS} software programs`)
  }
  const programIds = new Set<string>()
  const programNames = new Set<string>()
  const software = programs.map((program: any): ArcadeProgram => {
    const id = String(program?.id ?? "")
    const name = readName(program?.name, 40)
    if (!name) throw new Error("Software name is required")
    if (programNames.has(name.toLowerCase())) throw new Error(`${name} is already in the list`)
    if (!/^[a-z0-9-]{1,60}$/.test(id) || programIds.has(id)) throw new Error(`${name} has an invalid id`)
    programIds.add(id)
    programNames.add(name.toLowerCase())
    if (!Array.isArray(program.shortcuts) || program.shortcuts.length > MAX_SHORTCUTS) {
      throw new Error(`${name} can have up to ${MAX_SHORTCUTS} shortcuts`)
    }

    const ids = new Set<string>()
    const actions = new Set<string>()
    const actionByCombo = new Map<string, string>()
    const shortcuts = program.shortcuts.map((row: any): Shortcut => {
      const action = readName(row?.action, 60)
      if (!action) throw new Error("Tool name is required")
      if (actions.has(action.toLowerCase())) throw new Error(`${action} is already in ${name}`)
      const combo = parseCombo(String(row.combo ?? ""))
      if (!combo) throw new Error(`The game cannot use the shortcut "${readName(row.combo, 40)}" for ${action}. Try a form like Ctrl+Shift+D.`)
      const usedBy = actionByCombo.get(combo)
      if (usedBy) throw new Error(`${combo} is already used by ${usedBy}`)
      const shortcutId = String(row.id ?? "")
      if (!/^[a-z0-9:-]{1,120}$/.test(shortcutId) || ids.has(shortcutId)) throw new Error(`${action} has an invalid id`)
      ids.add(shortcutId)
      actions.add(action.toLowerCase())
      actionByCombo.set(combo, action)
      return { id: shortcutId, action, combo, ...(row.hidden === true && { hidden: true }) }
    })
    return { id, name, ...(program.hidden === true && { hidden: true }), shortcuts }
  })
  return {
    drillLength: readNumber(input.drillLength, DRILL_LENGTH_RANGE, "Questions in one game"),
    passPct: readNumber(input.passPct, PASS_PCT_RANGE, "Pass score"),
    software,
  }
}

export interface DrillResult {
  correct: number
  total: number
  accuracyPct: number
  score: number
  passed: boolean
}

export function neededToPass(total: number, passPct: number): number {
  return Math.ceil((total * passPct) / 100)
}

export function gradeDrill(
  shortcuts: readonly Shortcut[],
  answers: unknown[],
  durationMs: number,
  passPct: number
): DrillResult {
  const total = shortcuts.length
  const correct = shortcuts.filter((shortcut, i) => {
    const answer = answers[i]
    return typeof answer === "string" && combosMatch(answer, shortcut.combo)
  }).length
  const accuracy = total > 0 ? correct / total : 0
  // 100 points per right answer, plus up to 600 for finishing in under a minute, scaled by accuracy.
  const speedBonus = Math.round(accuracy * Math.max(0, 60 - durationMs / 1000) * 10)
    return {
    correct,
    total,
    accuracyPct: Math.round(accuracy * 100),
    score: correct * 100 + speedBonus,
    passed: total > 0 && correct >= neededToPass(total, passPct),
  }
}
