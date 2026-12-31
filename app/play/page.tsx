import type { Metadata } from "next"
import { HubCards } from "@/components/play/hub-cards"
import { PlayPage } from "@/components/play/play-ui"

export const metadata: Metadata = {
  title: "Play",
  description: "Skill tree, shortcut drills, 48-hour render jams and portfolio badges for Archtipsbox students.",
  alternates: { canonical: "/play" },
}

export default function Page() {
  return (
    <PlayPage title="Play" intro="Practice between lessons, earn XP and climb the career ranks.">
      <HubCards />
    </PlayPage>
  )
}
