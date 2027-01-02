import type { Metadata } from "next"
import { JamList } from "@/components/play/jams"
import { PlayPage } from "@/components/play/play-ui"

export const metadata: Metadata = {
  title: "Render Jams",
  description: "Each jam gives you one brief and 48 hours. After the deadline, everyone with an account can vote and the studio picks a winner.",
  alternates: { canonical: "/jams" },
}

export default function Page() {
  return (
    <PlayPage alwaysOpen title="Render Jams" intro="Each jam gives you one brief and 48 hours. After the deadline, everyone with an account can vote and the studio picks a winner.">
      <JamList />
    </PlayPage>
  )
}
