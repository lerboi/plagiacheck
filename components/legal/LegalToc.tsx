"use client"

import { useEffect, useState } from "react"
import { cn } from "@/lib/utils"

interface Heading {
  id: string
  text: string
}

function slugify(text: string) {
  return text
    .toLowerCase()
    .replace(/^\d+\.\s*/, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
}

/**
 * Builds an "On this page" list from the h2s inside #legal-article, giving
 * each one an id so the sections are linkable, and highlights the section
 * currently in view.
 */
export function LegalToc() {
  const [headings, setHeadings] = useState<Heading[]>([])
  const [active, setActive] = useState<string | null>(null)

  useEffect(() => {
    const nodes = Array.from(document.querySelectorAll<HTMLHeadingElement>("#legal-article h2"))
    const list = nodes.map((node) => {
      if (!node.id) node.id = slugify(node.textContent || "")
      return { id: node.id, text: node.textContent || "" }
    })
    setHeadings(list)

    // The active section is the last heading that has scrolled past the
    // sticky nav; above the first heading, the first one is active.
    let frame = 0
    const update = () => {
      frame = 0
      let current = list[0]?.id ?? null
      for (const node of nodes) {
        if (node.getBoundingClientRect().top <= 120) current = node.id
        else break
      }
      setActive(current)
    }
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }
    update()
    window.addEventListener("scroll", onScroll, { passive: true })
    return () => {
      window.removeEventListener("scroll", onScroll)
      if (frame) cancelAnimationFrame(frame)
    }
  }, [])

  if (headings.length === 0) return null

  return (
    <nav aria-label="On this page">
      <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-muted-foreground">On this page</p>
      <ol className="mt-4 space-y-0.5 border-l border-border">
        {headings.map((h) => (
          <li key={h.id}>
            <a
              href={`#${h.id}`}
              aria-current={active === h.id ? "location" : undefined}
              className={cn(
                "-ml-px block border-l py-1.5 pl-4 text-[13px] leading-snug transition-colors",
                active === h.id
                  ? "border-brand font-medium text-foreground"
                  : "border-transparent text-muted-foreground hover:border-foreground/30 hover:text-foreground",
              )}
            >
              {h.text}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  )
}
