"use client"

import { useEffect, useState } from "react"
import { cn } from "@/lib/utils"

interface CourseSectionNavProps {
  sections: { id: string; label: string }[]
}

export function CourseSectionNav({ sections }: CourseSectionNavProps) {
  const [activeId, setActiveId] = useState(sections[0]?.id)

  useEffect(() => {
    // A section is active while it crosses a thin band in the upper part of the screen
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.find((entry) => entry.isIntersecting)
        if (visible) setActiveId(visible.target.id)
      },
      { rootMargin: "-20% 0px -75% 0px" }
    )
    sections.forEach(({ id }) => {
      const element = document.getElementById(id)
      if (element) observer.observe(element)
    })
    return () => observer.disconnect()
  }, [sections])

  return (
    <nav aria-label="Course sections">
      <p className="mb-2 text-xs text-zinc-400">Sections:</p>
      <ul>
        {sections.map(({ id, label }) => (
          <li key={id}>
            <a
              href={`#${id}`}
              aria-current={activeId === id ? "location" : undefined}
              className={cn(
                "block py-1.5 text-sm font-semibold uppercase tracking-wide transition-colors duration-200 hover:text-primary focus-visible:outline-2 focus-visible:outline-primary",
                activeId === id ? "text-white" : "text-zinc-400"
              )}
            >
              {label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  )
}
