import type { SupabaseClient } from "@supabase/supabase-js"
import { check } from "./play-server"
import { DEFAULT_RENDERS_NEEDED } from "./portfolio"

export const PORTFOLIO_MIGRATION = "20270104000000_portfolio_admin.sql"
export const RENDERS_NEEDED_KEY = "portfolio_renders_needed"

const isMissingTable = (error: { code?: string } | null) => ["PGRST205", "42P01"].includes(error?.code ?? "")

/** The quest keeps its starting rule before the migration is run. */
export async function loadRendersNeeded(service: SupabaseClient): Promise<number> {
  const result = await service.from("play_settings").select("value").eq("key", RENDERS_NEEDED_KEY).maybeSingle()
  if (isMissingTable(result.error)) return DEFAULT_RENDERS_NEEDED
  return check(result)?.value ?? DEFAULT_RENDERS_NEEDED
}

/**
 * Ids an admin took off the website: a student id for a whole portfolio, an item id for one render.
 * Other database errors are thrown, so hidden work never appears by accident.
 */
export async function loadHiddenIds(service: SupabaseClient, studentIds: string[]): Promise<Set<string>> {
  if (studentIds.length === 0) return new Set()
  const result = await service.from("portfolio_hidden").select("target_id").in("student_id", studentIds)
  if (isMissingTable(result.error)) return new Set()
  return new Set((check(result) ?? []).map((row) => row.target_id as string))
}
