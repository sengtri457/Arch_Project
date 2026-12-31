import type { Metadata } from "next"
import { Arcade } from "@/components/play/arcade"
import { PlayPage } from "@/components/play/play-ui"

export const metadata: Metadata = {
  title: "Hotkey Arcade",
  description: "Ten random shortcuts against the clock. Get 8 right to pass, and earn XP once a day for each program.",
  alternates: { canonical: "/arcade" },
}

export default function Page() {
  return (
    <PlayPage title="Hotkey Arcade" intro="Ten random shortcuts against the clock. Get 8 right to pass, and earn XP once a day for each program.">
      <Arcade />
    </PlayPage>
  )
}
