import type { Metadata } from "next"
import { Quest } from "@/components/play/quest"
import { PlayPage } from "@/components/play/play-ui"

export const metadata: Metadata = {
  title: "Portfolio Quest",
  description: "Collect your best renders on one public page and share the badges you earn along the way.",
  alternates: { canonical: "/quest" },
}

export default function Page() {
  return (
    <PlayPage title="Portfolio Quest" intro="Collect your best renders on one public page and share the badges you earn along the way.">
      <Quest />
    </PlayPage>
  )
}
