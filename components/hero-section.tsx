"use client"

import { motion, useReducedMotion, useScroll, useTransform } from "framer-motion"
import { Button } from "@/components/ui/button"
import { ArrowDown } from "lucide-react"
import Link from "next/link"
import { useState, useRef } from "react"
import { getMediaUrl } from "@/lib/utils"
import { TELEGRAM_URL } from "@/lib/seo"

// Background video configuration
// Fast native video streaming using new-banner.mp4 with instant poster placeholder
// Background video configuration
const USE_DIRECT_MP4 = true
const MP4_VIDEO_URL = "/assets/new-banner.mp4"
const HERO_POSTER_IMAGE = "/assets/new-banner-poster.jpg"

export function HeroSection() {
  const [isVideoLoaded, setIsVideoLoaded] = useState(false)
  const sectionRef = useRef<HTMLElement>(null)
  const reduceMotion = useReducedMotion()

  // Scrolling away moves the video slower than the page and lifts the text out
  const { scrollYProgress } = useScroll({ target: sectionRef, offset: ["start start", "end start"] })
  const mediaY = useTransform(scrollYProgress, [0, 1], ["0%", reduceMotion ? "0%" : "25%"])
  const contentY = useTransform(scrollYProgress, [0, 1], [0, reduceMotion ? 0 : -120])
  const contentOpacity = useTransform(scrollYProgress, [0, 0.7], [1, 0])
  
  return (
    <section ref={sectionRef} className="relative h-screen w-full overflow-hidden" suppressHydrationWarning>
      {/* Background Video / Image Container */}
      <motion.div style={{ y: mediaY }} className="absolute inset-0 bg-black overflow-hidden pointer-events-none select-none" suppressHydrationWarning>
        {/* Instant Poster Image (Exact 1st frame of new-banner.mp4 for 100% seamless transition) */}
        <img
          src={getMediaUrl(HERO_POSTER_IMAGE)}
          alt="Architectural visualization hero background"
          className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-1000 z-10 ${
            isVideoLoaded ? "opacity-0 pointer-events-none" : "opacity-100"
          }`}
        />

        {/* Native HTML5 Fast Streaming Video */}
        <video
          autoPlay
          muted
          playsInline
          loop
          preload="auto"
          onLoadedData={() => setIsVideoLoaded(true)}
          onCanPlay={() => setIsVideoLoaded(true)}
          onPlaying={() => setIsVideoLoaded(true)}
          className="w-full h-full object-cover pointer-events-none scale-105 z-0"
          style={{
            minWidth: '100%',
            minHeight: '100%',
            width: 'auto',
            height: 'auto',
          }}
        >
          <source src={getMediaUrl(MP4_VIDEO_URL)} type="video/mp4" />
        </video>

        {/* Dark Vignette Overlay for Contrast (Placed BEHIND text content) */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/30 to-black/40 z-20 pointer-events-none" />
      </motion.div>

      {/* Hero Content Layer (Placed ABOVE overlay with z-30 for maximum crispness) */}
      <motion.div style={{ y: contentY, opacity: contentOpacity }} className="relative z-30 h-full flex items-center justify-center pointer-events-auto">
        <div className="container mx-auto px-4 sm:px-6 text-center">
          <motion.h1
            className="text-4xl sm:text-6xl md:text-7xl lg:text-8xl font-bold text-white mb-6 tracking-tight break-words"
            initial="hidden"
            animate="visible"
            transition={{ staggerChildren: 0.045 }}
          >
            <span className="sr-only">ARCHTIPSBOX</span>
            {/* Each letter slides up from behind a mask */}
            <span aria-hidden="true" className="inline-flex overflow-hidden">
              {"ARCHTIPSBOX".split("").map((letter, index) => (
                <motion.span
                  key={index}
                  className={`inline-block ${index >= 4 ? "text-primary" : ""}`}
                  variants={{ hidden: { y: "110%" }, visible: { y: "0%" } }}
                  transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
                >
                  {letter}
                </motion.span>
              ))}
            </span>
          </motion.h1>

          <motion.p
            className="text-base sm:text-xl md:text-2xl text-white mb-8 sm:mb-12 max-w-3xl mx-auto font-semibold px-2"
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, delay: 0.5, ease: [0.22, 1, 0.36, 1] }}
          >
            Transforming architectural visions into photorealistic 3D visualizations
          </motion.p>

          <motion.div
            className="flex flex-col sm:flex-row gap-4 justify-center items-center px-4"
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, delay: 0.65, ease: [0.22, 1, 0.36, 1] }}
          >
            <Button asChild size="lg" variant="outline" className="w-full sm:w-auto text-base sm:text-lg px-6 sm:px-8 bg-transparent border-white text-white hover:bg-white/10">
              <Link href="#work">View Our Work</Link>
            </Button>
            <Button asChild size="lg" className="w-full sm:w-auto text-base sm:text-lg px-6 sm:px-8 bg-primary text-primary-foreground hover:bg-primary/90">
              <a href={TELEGRAM_URL} target="_blank" rel="noopener noreferrer">Get in Touch</a>
            </Button>
          </motion.div>
        </div>
      </motion.div>

      {/* Scroll Indicator */}
      <motion.div
        className="absolute bottom-8 left-1/2 -translate-x-1/2 z-30"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 1, duration: 0.5 }}
      >
        <button
          onClick={() => document.getElementById("courses")?.scrollIntoView({ behavior: "smooth" })}
          className="flex flex-col items-center gap-2 text-white/70 hover:text-white transition-colors"
          aria-label="Scroll down"
        >
          <span className="text-sm">Scroll</span>
          <ArrowDown className="animate-bounce" size={24} />
        </button>
      </motion.div>
    </section>
  )
}
