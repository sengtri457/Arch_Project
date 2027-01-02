import type { Metadata } from "next"
import { JamDetail } from "@/components/play/jams"
import { PlayPage } from "@/components/play/play-ui"

export const metadata: Metadata = { title: "Render Jam" }

export default async function Page({ params }: { params: Promise<{ jamId: string }> }) {
  const { jamId } = await params
  return (
    <PlayPage alwaysOpen title="Render Jam" intro="Submit your render before the timer ends. Then vote for your favorite.">
      <JamDetail jamId={jamId} />
    </PlayPage>
  )
}
