import { cache } from "react"
import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { Footer } from "@/components/footer"
import { Navigation } from "@/components/navigation"
import { BadgeStage } from "@/components/play/medallion"
import { primaryButton } from "@/components/play/play-config"
import { ShareButtons } from "@/components/play/share-buttons"
import { getServiceClient, isUuid } from "@/lib/gamification/server-access"

export const dynamic = "force-dynamic"

type Props = { params: Promise<{ shareId: string }> }

const getBadge = cache(async (shareId: string) => {
  if (!isUuid(shareId)) return null
  const { data } = await getServiceClient()
    .from("student_badges")
    .select("badge_id, title, description, earned_at, profiles(full_name)")
    .eq("share_id", shareId)
    .maybeSingle()
  return data
})

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const badge = await getBadge((await params).shareId)
  if (!badge) return { title: "Badge not found" }
  const name = (badge.profiles as any)?.full_name || "A student"
  const title = `${name} earned ${badge.title}`
  return {
    title,
    description: badge.description,
    robots: { index: false },
    openGraph: { title, description: badge.description },
  }
}

export default async function BadgePage({ params }: Props) {
  const { shareId } = await params
  const badge = await getBadge(shareId)
  if (!badge) notFound()

  return (
    <main className="flex min-h-screen flex-col bg-[#060010] text-white">
      <Navigation />
      <div className="container mx-auto flex max-w-xl flex-1 flex-col items-center justify-center px-6 py-36 text-center">
        <BadgeStage badgeId={badge.badge_id} />
        <h1 className="mt-6 text-4xl font-bold tracking-tight sm:text-5xl">{badge.title}</h1>
        <p className="mt-3 text-lg text-zinc-300">{badge.description}</p>
        <p className="mt-6 text-zinc-300">
          Earned by <strong className="text-white">{(badge.profiles as any)?.full_name || "An Archtipsbox student"}</strong> on{" "}
          {new Date(badge.earned_at).toLocaleDateString("en-US", {
            year: "numeric",
            month: "long",
            day: "numeric",
            timeZone: "Asia/Phnom_Penh",
          })}
        </p>
        <div className="mt-8">
          <ShareButtons path={`/badges/${shareId}`} />
        </div>
        <Link href="/courses" className={`${primaryButton} mt-10`}>
          See the courses
        </Link>
      </div>
      <Footer />
    </main>
  )
}
