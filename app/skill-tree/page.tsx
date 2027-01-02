import type { Metadata } from "next"
import { SkillTree } from "@/components/play/skill-tree"
import { PlayPage } from "@/components/play/play-ui"

export const metadata: Metadata = {
  title: "Skill Tree",
  description: "Finish a course to open the ones that branch from it. Finished chapters unlock files you can keep.",
  alternates: { canonical: "/skill-tree" },
}

export default function Page() {
  return (
    <PlayPage title="Skill Tree" intro="Finish a course to open the ones that branch from it. Finished chapters unlock files you can keep." alwaysOpen>
      <SkillTree />
    </PlayPage>
  )
}
