import type { Metadata } from "next"
import { Navigation } from "@/components/navigation"
import { MotionPreferences } from "@/components/reveal"
import { HeroSection } from "@/components/hero-section"
import { FeaturedCoursesSection } from "@/components/featured-courses-section"
import { AnimatedTextSection } from "@/components/animated-text-section"
import { WorksGallery } from "@/components/works-gallery"
import { ServicesSection } from "@/components/services-section"
import { TestimonialCarousel } from "@/components/testimonial-carousel"
import { ContactSection } from "@/components/contact-section"
import { Footer } from "@/components/footer"
import { getCachedCourses, getCachedTestimonials, getCachedFeaturedProjects } from "@/lib/supabase/cached-queries"
import { generateItemListSchema, JsonLd } from "@/lib/seo"

export const metadata: Metadata = {
  alternates: {
    canonical: "/",
  },
}

export default async function Home() {
  const [testimonials, projects, courses] = await Promise.all([
    getCachedTestimonials(),
    getCachedFeaturedProjects(8),
    getCachedCourses()
  ])

  const featuredProjectsSchema = generateItemListSchema(
    projects.map((p) => ({
      name: p.title,
      url: `/projects/${p.id}`,
    }))
  )

  return (
    <main className="min-h-screen bg-background" suppressHydrationWarning>
      <JsonLd data={featuredProjectsSchema} />
      <Navigation />
      <MotionPreferences>
        <HeroSection />
        <FeaturedCoursesSection courses={courses} />
        <AnimatedTextSection />
        <WorksGallery projects={projects} />
        <ServicesSection />
        <TestimonialCarousel initialTestimonials={testimonials} />
        <ContactSection />
      </MotionPreferences>
      <Footer />
    </main>
  )
}
