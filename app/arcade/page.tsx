import type { Metadata } from "next"
import { Arcade } from "@/components/play/arcade"
import { PlayPage } from "@/components/play/play-ui"
import { loadArcadeConfig } from "@/lib/gamification/arcade-config"
import { DEFAULT_ARCADE_CONFIG, getPlayableConfig, neededToPass } from "@/lib/gamification/hotkeys"
import { getServiceClient } from "@/lib/gamification/server-access"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "Hotkey Arcade",
  description: "Random shortcuts against the clock. Pass a drill to earn XP once a day for each program.",
  alternates: { canonical: "/arcade" },
}

async function loadConfig() {
  try {
    return (await loadArcadeConfig(getServiceClient())).config
  } catch {
    return DEFAULT_ARCADE_CONFIG
  }
}

export default async function Page() {
  const config = getPlayableConfig(await loadConfig())
  const { drillLength, passPct } = config
  return (
    <PlayPage
      title="Hotkey Arcade"
      intro={`${drillLength} random shortcuts against the clock. Get ${neededToPass(drillLength, passPct)} right to pass, and earn XP once a day for each program.`}
    >
      <Arcade config={config} />
    </PlayPage>
  )
}
