import type { SupabaseClient } from "@supabase/supabase-js"
import { DEFAULT_ARCADE_CONFIG, type ArcadeConfig } from "./hotkeys"
import { check } from "./play-server"

export const ARCADE_MIGRATION = "20270103000000_arcade_config.sql"

/** Version 0 means no admin has saved yet, so the starting list applies. */
export async function loadArcadeConfig(service: SupabaseClient): Promise<{ config: ArcadeConfig; version: number }> {
  const result = await service.from("arcade_config").select("config, version").eq("id", 1).maybeSingle()
  // The Arcade keeps working before the migration is run.
  if (["PGRST205", "42P01"].includes(result.error?.code ?? "")) return { config: DEFAULT_ARCADE_CONFIG, version: 0 }
  const row = check(result)
  return row ? { config: row.config, version: row.version } : { config: DEFAULT_ARCADE_CONFIG, version: 0 }
}
