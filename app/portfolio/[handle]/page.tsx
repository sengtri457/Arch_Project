import { cache } from "react"
import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { Footer } from "@/components/footer"
import { Navigation } from "@/components/navigation"
import { Medallion } from "@/components/play/medallion"
import { RenderReveal } from "@/components/play/render-reveal"
import { ShareButtons } from "@/components/play/share-buttons"
import { HANDLE_REGEX } from "@/lib/gamification/portfolio"
import { loadHiddenIds } from "@/lib/gamification/portfolio-store"
import { getServiceClient } from "@/lib/gamification/server-access"

export const dynamic = "force-dynamic"

type Props = { params: Promise<{ handle: string }> }

const getPortfolio = cache(async (handle: string) => {
  if (!HANDLE_REGEX.test(handle)) return null
  const service = getServiceClient()
  const { data } = await service
    .from("portfolios")
    .select("student_id, headline, bio, profiles(full_name)")
    .eq("handle", handle)
    .eq("is_public", true)
    .maybeSingle()
  if (!data) return null
  const hidden = await loadHiddenIds(service, [data.student_id])
  if (hidden.has(data.student_id)) return null
  const [items, badges] = await Promise.all([
    service
      .from("portfolio_items")
      .select("item_id, title, description, image_url, software_used")
      .eq("student_id", data.student_id)
      .order("created_at"),
    service
      .from("student_badges")
      .select("share_id, badge_id, title")
      .eq("student_id", data.student_id)
      .order("earned_at", { ascending: false }),
  ])
  return {
    name: ((data.profiles as any)?.full_name as string) || "Archtipsbox student",
    headline: data.headline as string,
    bio: data.bio as string,
    items: (items.data ?? []).filter((item) => !hidden.has(item.item_id)),
    badges: badges.data ?? [],
  }
})

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { handle } = await params
  const portfolio = await getPortfolio(handle)
  if (!portfolio) return { title: "Portfolio not found" }
  const title = `${portfolio.name}'s portfolio`
  const description = portfolio.headline || "Architectural visualization portfolio"
  return {
    title,
    description,
    alternates: { canonical: `/portfolio/${handle}` },
    openGraph: { title, description, images: portfolio.items.slice(0, 1).map((i) => i.image_url) },
  }
}

export default async function PortfolioPage({ params }: Props) {
  const { handle } = await params
  const portfolio = await getPortfolio(handle)
  if (!portfolio) notFound()

  return (
    <main className="flex min-h-screen flex-col bg-[#060010] text-white">
      <Navigation />
      <div className="container mx-auto w-full max-w-6xl flex-1 px-4 pb-24 pt-32 sm:px-6 md:pt-40">
        <header className="max-w-3xl">
          <h1 className="break-words text-4xl font-bold sm:text-5xl">{portfolio.name}</h1>
          {portfolio.headline && <p className="mt-3 text-xl text-[#9ACD32]">{portfolio.headline}</p>}
          {portfolio.bio && <p className="mt-5 whitespace-pre-line leading-relaxed text-zinc-300">{portfolio.bio}</p>}
          <div className="mt-6">
            <ShareButtons path={`/portfolio/${handle}`} />
          </div>
        </header>

        {portfolio.badges.length > 0 && (
          <ul aria-label="Badges" className="mt-10 flex flex-wrap gap-x-8 gap-y-4">
            {portfolio.badges.map((badge) => (
              <li key={badge.share_id}>
                <Link
                  href={`/badges/${badge.share_id}`}
                  className="group flex min-h-11 items-center gap-3 text-sm font-semibold transition-colors hover:text-[#9ACD32]"
                >
                  <Medallion badgeId={badge.badge_id} className="h-14 w-14 transition-transform duration-300 group-hover:-rotate-6" />
                  {badge.title}
                </Link>
              </li>
            ))}
          </ul>
        )}

        <ul className="mt-12 grid gap-10 md:grid-cols-2">
          {portfolio.items.map((item) => (
            <li key={item.item_id} className="group first:md:col-span-2">
              <a href={item.image_url} target="_blank" rel="noopener noreferrer">
                <RenderReveal src={item.image_url} alt={item.title} className="rounded-2xl" />
              </a>
              <h2 className="mt-4 text-xl font-bold">{item.title}</h2>
              {item.software_used && <p className="mt-1 text-sm text-zinc-400">{item.software_used}</p>}
              {item.description && <p className="mt-2 leading-relaxed text-zinc-300">{item.description}</p>}
            </li>
          ))}
        </ul>
      </div>
      <Footer />
    </main>
  )
}
