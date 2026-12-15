import type { Metadata } from "next"
import { notFound } from "next/navigation"
import Link from "next/link"
import { ArrowLeft, ExternalLink } from "lucide-react"
import { createClient as createServerClient } from "@/lib/supabase/server"
import { createClient as createClientClient } from "@/lib/supabase/client"
import { db } from "@/lib/supabase/db"
import { EnhancedProjectGallery } from "@/components/enhanced-project-gallery"
import { EnhancedCategorizedGallery } from "@/components/enhanced-categorized-gallery"
import { VideoGallery } from "@/components/video-gallery"
import { Button } from "@/components/ui/button"
import { ProjectHeroMedia } from "@/components/project-hero-media"
import { generateProjectSchema, generateBreadcrumbSchema, JsonLd, getSiteUrl } from "@/lib/seo"

export async function generateStaticParams() {
  const supabase = createClientClient()
  const projectsList = await db.getProjects(supabase)
  return projectsList.map((project) => ({
    id: project.id,
  }))
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params
  const supabase = await createServerClient()
  const project = await db.getProjectBySlug(supabase, id)

  if (!project) {
    return {
      title: "Project not found - Archtipsbox",
    }
  }

  const base = getSiteUrl()
  const title = `${project.title} | Architectural Visualization`
  const description =
    project.description ||
    `Explore ${project.title}, high-end architectural rendering and 3D visualization showcase produced by Archtipsbox.`
  const imageUrl = project.image
    ? project.image.startsWith("http")
      ? project.image
      : `${base}${project.image.startsWith("/") ? "" : "/"}${project.image}`
    : `${base}/opengraph-image`

  return {
    title,
    description,
    alternates: {
      canonical: `/projects/${id}`,
    },
    keywords: [
      project.title,
      project.category || "Architecture",
      project.location || "Phnom Penh",
      "Architectural Visualization",
      "3D Rendering Portfolio",
      "Archtipsbox",
    ].filter(Boolean),
    openGraph: {
      type: "article",
      title,
      description,
      url: `/projects/${id}`,
      images: [
        {
          url: imageUrl,
          width: 1200,
          height: 630,
          alt: project.title,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [imageUrl],
    },
  }
}

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createServerClient()
  const project = await db.getProjectBySlug(supabase, id)

  if (!project) {
    notFound()
  }

  const projectSchema = generateProjectSchema({
    title: project.title,
    description: project.description,
    slug: id,
    image: project.image,
    category: project.category,
    year: project.year,
    location: project.location,
  })

  const breadcrumbSchema = generateBreadcrumbSchema([
    { name: "Home", url: "/" },
    { name: "Projects", url: "/projects" },
    { name: project.title, url: `/projects/${id}` },
  ])

  const hasCategorizedGallery = Boolean(
    project.gallery &&
      ((project.gallery.exterior?.length ?? 0) > 0 ||
        (project.gallery.interior?.length ?? 0) > 0 ||
        (project.gallery.details?.length ?? 0) > 0 ||
        (project.gallery.aerial?.length ?? 0) > 0)
  )
  const hasLocalGallery = hasCategorizedGallery || Boolean(project.images && project.images.length > 0)

  return (
    <main className="min-h-screen bg-background">
      <JsonLd data={projectSchema} />
      <JsonLd data={breadcrumbSchema} />
      {/* Hero Image/Video - Scrollable Full Natural Size */}
      <div className="relative w-full bg-background" style={{ height: "100vh", overflow: "hidden", position: "relative" }}>
        {/* Back Button - Fixed on top */}
        <div className="absolute top-6 left-6 z-30">
          <Link href="/#work">
            <Button variant="ghost" className="bg-background/80 backdrop-blur-sm text-foreground hover:bg-background/90 border border-border/50">
              <ArrowLeft className="mr-2" size={20} />
              Back to Projects
            </Button>
          </Link>
        </div>

        {/* Scrollable Container for Video/Image */}
        <div 
          className="relative w-full h-full overflow-y-auto overflow-x-hidden"
          style={{
            scrollBehavior: "smooth",
          }}
        >
          {/* Video/Image - Full natural size, scrollable */}
          <ProjectHeroMedia project={project} />

          {/* Project Title Overlay - Sticky at bottom */}
          <div className="sticky bottom-0 left-0 right-0 p-8 md:p-12 z-20 pointer-events-none">
            <div className="container mx-auto">
              <div className="mb-2">
                <span className="text-primary font-medium text-lg">{project.category}</span>
                <span className="text-white/80 ml-3 text-lg">{project.year}</span>
              </div>
              <h1 className="text-4xl md:text-6xl lg:text-7xl font-bold text-white mb-4 drop-shadow-2xl">
                {project.title}
              </h1>
            </div>
          </div>
        </div>
      </div>

      {/* Project Info */}
      <div className="container mx-auto px-6 py-16">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-12 mb-16">
          {/* Main Content */}
          <div className="lg:col-span-2">
            {project.description ? (
              <p className="text-xl text-muted-foreground leading-relaxed mb-8">{project.description}</p>
            ) : project.behanceUrl ? (
              <p className="text-xl text-muted-foreground leading-relaxed mb-8">
                Explore this architectural visualization showcase on Behance or browse the preview below.
              </p>
            ) : null}

            {project.behanceUrl && (
              <div className="mb-8">
                <a
                  href={project.behanceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-xl bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground hover:bg-primary/90 transition-colors"
                >
                  <span>View Full Project on Behance</span>
                  <ExternalLink size={16} />
                </a>
              </div>
            )}
            
            {/* Project Features */}
            {project.details.features && project.details.features.length > 0 && (
              <div className="mb-8">
                <h3 className="text-lg font-semibold text-foreground mb-4">Key Features</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {project.details.features.map((feature, index) => (
                    <div key={index} className="flex items-center text-muted-foreground">
                      <span className="w-2 h-2 bg-primary rounded-full mr-3"></span>
                      {feature}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Project Challenges & Solutions */}
            {((project.details.challenges && project.details.challenges.length > 0) || 
              (project.details.solutions && project.details.solutions.length > 0)) && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mb-8">
                {project.details.challenges && project.details.challenges.length > 0 && (
                  <div>
                    <h3 className="text-lg font-semibold text-foreground mb-4">Challenges</h3>
                    <ul className="space-y-2">
                      {project.details.challenges.map((challenge, index) => (
                        <li key={index} className="text-muted-foreground flex items-start">
                          <span className="text-red-500 mr-2">•</span>
                          {challenge}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {project.details.solutions && project.details.solutions.length > 0 && (
                  <div>
                    <h3 className="text-lg font-semibold text-foreground mb-4">Solutions</h3>
                    <ul className="space-y-2">
                      {project.details.solutions.map((solution, index) => (
                        <li key={index} className="text-muted-foreground flex items-start">
                          <span className="mr-2" style={{ color: '#9ACD32' }}>•</span>
                          {solution}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Project Details Sidebar */}
          <div className="space-y-8">
            {project.location && (
              <div>
                <h3 className="text-sm font-medium text-muted-foreground mb-2">Location</h3>
                <p className="text-foreground">{project.location}</p>
              </div>
            )}
            {project.details.scope && (
              <div>
                <h3 className="text-sm font-medium text-muted-foreground mb-2">Scope</h3>
                <p className="text-foreground">{project.details.scope}</p>
              </div>
            )}
            {project.details.duration && (
              <div>
                <h3 className="text-sm font-medium text-muted-foreground mb-2">Duration</h3>
                <p className="text-foreground">{project.details.duration}</p>
              </div>
            )}
            {(project.details.bedrooms || project.details.bathrooms || project.details.floors) && (
              <div>
                <h3 className="text-sm font-medium text-muted-foreground mb-2">Specifications</h3>
                <div className="space-y-1">
                  {project.details.bedrooms && (
                    <p className="text-foreground">Bedrooms: {project.details.bedrooms}</p>
                  )}
                  {project.details.bathrooms && (
                    <p className="text-foreground">Bathrooms: {project.details.bathrooms}</p>
                  )}
                  {project.details.floors && (
                    <p className="text-foreground">Floors: {project.details.floors}</p>
                  )}
                </div>
              </div>
            )}
            {project.details.software.length > 0 && (
              <div>
                <h3 className="text-sm font-medium text-muted-foreground mb-2">Software</h3>
                <div className="flex flex-wrap gap-2">
                  {project.details.software.map((software) => (
                    <span key={software} className="px-3 py-1 bg-secondary text-foreground text-sm">
                      {software}
                    </span>
                  ))}
                </div>
              </div>
            )}
            {project.behanceUrl && (
              <div>
                <h3 className="text-sm font-medium text-muted-foreground mb-2">Behance</h3>
                <a
                  href={project.behanceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
                >
                  <span>View on Behance</span>
                  <ExternalLink size={14} />
                </a>
              </div>
            )}
            {project.testimonials && (
              <div className="border-t pt-8">
                <h3 className="text-sm font-medium text-muted-foreground mb-2">Client Testimonial</h3>
                <blockquote className="text-foreground italic mb-2">
                  "{project.testimonials.quote}"
                </blockquote>
                <div className="text-sm text-muted-foreground">
                  <p className="font-medium">{project.testimonials.author}</p>
                  <p>{project.testimonials.role}</p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Video Gallery - If project has videos */}
      {project.videos && project.videos.length > 0 && (
        <div className="container mx-auto px-6 mb-16">
          <h2 className="text-3xl font-bold text-foreground mb-12 text-center">Animation & Video Showcase</h2>
          <p className="text-center text-muted-foreground mb-8 max-w-2xl mx-auto">
            Experience our architectural visualizations through cinematic animations and dynamic presentations
          </p>
          <VideoGallery videos={project.videos} title={project.title} />
        </div>
      )}

      {/* Image Gallery - Enhanced with View Modes */}
      {hasLocalGallery ? (
        <div className="container mx-auto px-6 mb-16">
          <h2 className="text-3xl font-bold text-foreground mb-12 text-center">Project Gallery</h2>
          
          {/* Categorized Gallery with View Modes */}
          {hasCategorizedGallery && (
            <EnhancedCategorizedGallery gallery={project.gallery} title={project.title} />
          )}

          {/* Fallback to enhanced gallery if categorized gallery is not available */}
          {!hasCategorizedGallery && project.images && project.images.length > 0 && (
            <EnhancedProjectGallery images={project.images} title={project.title} />
          )}
        </div>
      ) : project.behanceId && project.behanceUrl ? (
        <div className="container mx-auto px-6 mb-16">
          <h2 className="text-3xl font-bold text-foreground mb-4 text-center">Behance Showcase</h2>
          <p className="text-center text-muted-foreground mb-8 max-w-2xl mx-auto">
            Preview the project card below or open the full multi-image presentation directly on Behance.
          </p>
          <div className="max-w-3xl mx-auto aspect-[4/3] rounded-xl overflow-hidden border border-border bg-card">
            <iframe
              src={`https://www.behance.net/embed/project/${project.behanceId}?ilo0=1`}
              title={`${project.title} — Behance Showcase`}
              loading="lazy"
              allowFullScreen
              referrerPolicy="no-referrer-when-downgrade"
              className="w-full h-full border-0"
            />
          </div>
          <div className="text-center mt-6">
            <a
              href={project.behanceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline"
            >
              <span>Open Full Project on Behance</span>
              <ExternalLink size={15} />
            </a>
          </div>
        </div>
      ) : null}

      {/* CTA Section */}
      <div className="text-center py-16 border-t border-border">
        <h2 className="text-3xl font-bold text-foreground mb-4">Ready to Start Your Project?</h2>
        <p className="text-muted-foreground mb-8 max-w-2xl mx-auto">
          Let's bring your architectural vision to life with stunning photorealistic visualizations
        </p>
        <Link href="/#contact">
          <Button size="lg" className="bg-primary text-primary-foreground hover:bg-primary/90">
            Get in Touch
          </Button>
        </Link>
      </div>
    </main>
  )
}
