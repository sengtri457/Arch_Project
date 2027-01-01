"use client"

import { RenderIcon } from "@/components/render-icon"
import { useState, useEffect } from "react"
import Link from "next/link"
import { Menu, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { FaPinterest, FaInstagram, FaTiktok, FaFacebook, FaYoutube, FaBehance, FaWeixin, FaTelegram, FaGlobe, FaWhatsapp } from "react-icons/fa"
import { getMediaUrl } from "@/lib/utils"
import { useAuth } from "@/components/auth-provider"
import { siteConfig, TELEGRAM_URL } from "@/lib/seo"

export function Navigation() {
  const [isScrolled, setIsScrolled] = useState(false)
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false)
  const [mounted, setMounted] = useState(false)
  const { user, profile } = useAuth()

  useEffect(() => {
    setMounted(true)
  }, [])

  useEffect(() => {
    if (!mounted) return

    const handleScroll = () => {
      setIsScrolled(window.scrollY > 50)
    }
    window.addEventListener("scroll", handleScroll)
    return () => window.removeEventListener("scroll", handleScroll)
  }, [mounted])

  // While the mobile menu is open: lock page scroll, close on Escape, and close
  // when the screen grows to the desktop layout (e.g. a tablet is rotated).
  useEffect(() => {
    if (!isMobileMenuOpen) return

    const desktop = window.matchMedia("(min-width: 64rem)")
    const handleResize = () => {
      if (desktop.matches) setIsMobileMenuOpen(false)
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsMobileMenuOpen(false)
    }
    const previousOverflow = document.documentElement.style.overflow
    document.documentElement.style.overflow = "hidden"
    desktop.addEventListener("change", handleResize)
    window.addEventListener("keydown", handleKeyDown)
    return () => {
      document.documentElement.style.overflow = previousOverflow
      desktop.removeEventListener("change", handleResize)
      window.removeEventListener("keydown", handleKeyDown)
    }
  }, [isMobileMenuOpen])

  const navLinks = [
    { href: "/courses", label: "Courses" },
    { href: "/projects", label: "Project" },
    { href: "/student-work", label: "Student Work" },
    { href: "/play", label: "Play" },
    { href: "/media", label: "Media" },
    { href: "/about", label: "About" },
    { href: "#contact", label: "Contact" },
  ]

  const socialLinks = [
    { href: siteConfig.socials.facebook, icon: FaFacebook, label: "Facebook" },
    { href: "https://www.pinterest.com/archtipsbox/", icon: FaPinterest, label: "Pinterest" },
    { href: "https://www.instagram.com/archtipsbox?igsh=bTgwbHJxaHoyNGpv&utm_source=qr", icon: FaInstagram, label: "Instagram" },
    { href: "https://www.tiktok.com/@archtipsbox?_t=ZS-90p29Q9jQxx&_r=1", icon: FaTiktok, label: "TikTok" },
    { href: "http://www.youtube.com/@ArchTipsbox-x7h", icon: FaYoutube, label: "YouTube" },
    { href: "https://www.behance.net/archtipsbox", icon: FaBehance, label: "Behance" },
    { href: TELEGRAM_URL, icon: FaTelegram, label: "Telegram" },
  ]

  const navClassName = `fixed top-0 left-0 right-0 z-50 transition-all duration-300 ${
    mounted && (isScrolled || isMobileMenuOpen) ? "bg-background/95 backdrop-blur-md border-b border-border shadow-lg" : "bg-transparent"
  }`

  return (
    <nav className={navClassName} suppressHydrationWarning>
      <div className="container mx-auto px-4 sm:px-6 py-2">
        <div className="flex items-center justify-between">
          {/* Logo */}
          <Link href="/" className="flex shrink-0 items-center">
            <img
              src={getMediaUrl("/projects/Tipsbox logo png.png")}
              alt="Tipsbox Logo"
              className="h-12 sm:h-16 md:h-20 w-auto hover:opacity-80 transition-opacity object-contain"
            />
          </Link>

          {/* Desktop Navigation and Social Media Icons */}
          <div className="hidden lg:flex items-center gap-4 whitespace-nowrap">
            {/* Social Media Icons (hidden on small laptops, where they do not fit) */}
            <div className="hidden xl:flex items-center gap-2.5 pr-4 2xl:gap-3 2xl:mr-4 border-r border-border">
              {socialLinks.map((social) => {
                const IconComponent = social.icon
                return (
                  <a
                    key={social.label}
                    href={social.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-white hover:text-primary transition-all duration-300 hover:scale-110"
                    aria-label={social.label}
                  >
                    <RenderIcon icon={IconComponent} className="w-5 h-5 2xl:w-6 2xl:h-6" />
                  </a>
                )
              })}
            </div>

            {navLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="text-white hover:text-primary transition-colors font-medium"
              >
                {link.label}
              </Link>
            ))}

            <a
              href={TELEGRAM_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center px-5 2xl:px-8 py-2 bg-primary text-primary-foreground hover:bg-primary/90 transition-colors font-medium rounded-md"
            >
              Get in Touch
            </a>

            {user ? (
              <Link
                href={profile?.role === 'admin' ? '/admin' : '/dashboard'}
                className="inline-flex items-center justify-center px-5 2xl:px-6 py-2 border transition-all duration-300 font-medium rounded-md text-white hover:text-primary hover:border-primary/80"
                style={{ borderColor: 'rgba(255,255,255,0.15)' }}
              >
                Portal
              </Link>
            ) : (
              <Link
                href="/login"
                className="inline-flex items-center justify-center px-5 2xl:px-6 py-2 border transition-all duration-300 font-medium rounded-md text-white hover:text-primary hover:border-primary/80"
                style={{ borderColor: 'rgba(255,255,255,0.15)' }}
              >
                Login
              </Link>
            )}
          </div>

          {/* Mobile Menu Button */}
          <button
            type="button"
            className="lg:hidden inline-flex size-11 items-center justify-center text-foreground rounded-lg hover:bg-white/10 transition-colors"
            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
            aria-label={isMobileMenuOpen ? "Close menu" : "Open menu"}
            aria-expanded={isMobileMenuOpen}
            aria-controls="mobile-menu"
          >
            {isMobileMenuOpen ? <X size={24} /> : <Menu size={24} />}
          </button>
        </div>

        {/* Mobile Menu */}
        {isMobileMenuOpen && (
          <div
            id="mobile-menu"
            className="lg:hidden mt-2 pb-6 flex flex-col gap-1 max-h-[calc(100dvh-5rem)] sm:max-h-[calc(100dvh-6rem)] md:max-h-[calc(100dvh-7rem)] overflow-y-auto overscroll-contain px-1 border-t border-border/40 pt-2"
          >
            {navLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="text-white hover:text-primary transition-colors font-medium text-base py-2.5"
                onClick={() => setIsMobileMenuOpen(false)}
              >
                {link.label}
              </Link>
            ))}

            {/* Mobile Social Media Icons */}
            <div className="flex flex-wrap items-center gap-x-1 mt-2 pt-2 border-t border-border/50">
              {socialLinks.map((social) => {
                const IconComponent = social.icon
                return (
                  <a
                    key={social.label}
                    href={social.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-white hover:text-primary transition-all duration-300 hover:scale-110 p-2.5"
                    aria-label={social.label}
                  >
                    <RenderIcon icon={IconComponent} className="w-5 h-5" />
                  </a>
                )
              })}
            </div>

            <a
              href={TELEGRAM_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center px-8 py-2.5 bg-primary text-primary-foreground hover:bg-primary/90 transition-colors font-medium rounded-md w-full mt-2"
            >
              Get in Touch
            </a>

            {user ? (
              <Link
                href={profile?.role === 'admin' ? '/admin' : '/dashboard'}
                className="inline-flex items-center justify-center px-8 py-2.5 border border-zinc-800 text-white hover:border-primary/80 hover:text-primary transition-all duration-300 font-medium rounded-md w-full"
                onClick={() => setIsMobileMenuOpen(false)}
              >
                Portal
              </Link>
            ) : (
              <Link
                href="/login"
                className="inline-flex items-center justify-center px-8 py-2.5 border border-zinc-800 text-white hover:border-primary/80 hover:text-primary transition-all duration-300 font-medium rounded-md w-full"
                onClick={() => setIsMobileMenuOpen(false)}
              >
                Login
              </Link>
            )}
          </div>
        )}
      </div>
    </nav>
  )
}
