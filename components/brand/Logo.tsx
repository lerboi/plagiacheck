import Link from "next/link"
import { cn } from "@/lib/utils"

/**
 * Plagiacheck mark: a "P" whose bowl closes into a highlighter-yellow tick —
 * a letter being checked. Pure SVG so it stays crisp at any size and needs
 * no asset request.
 */
export function LogoMark({ className, title }: { className?: string; title?: string }) {
  // The tile is drawn with CSS rather than an SVG <linearGradient>: gradient
  // ids are document-global, so several marks on one page (nav + footer +
  // mobile sheet) would share one definition and vanish if it is hidden.
  return (
    <span
      className={cn(
        "relative inline-flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-[28%]",
        "bg-[linear-gradient(135deg,#9384ff_0%,#5b44ea_100%)] shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_1px_2px_rgba(20,10,60,0.35),0_6px_16px_-6px_rgba(91,68,234,0.7)]",
        className,
      )}
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      <span className="pointer-events-none absolute inset-0 bg-gradient-to-b from-white/25 to-transparent to-55%" />
      <svg viewBox="0 0 32 32" className="relative h-full w-full" aria-hidden="true">
      <path
        d="M11 23.5V8.5h6.2a4.9 4.9 0 0 1 0 9.8H11"
        fill="none"
        stroke="#fff"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M15.5 21.2l2.4 2.4 4.6-4.9"
        fill="none"
        stroke="#ffe066"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      </svg>
    </span>
  )
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("text-[17px] font-semibold tracking-[-0.02em] leading-none", className)}>
      plagia<span className="text-muted-foreground/80 font-medium">check</span>
    </span>
  )
}

export function Logo({
  className,
  href = "/",
  onClick,
  markClassName,
}: {
  className?: string
  href?: string
  onClick?: () => void
  markClassName?: string
}) {
  return (
    <Link
      href={href}
      onClick={onClick}
      aria-label="Plagiacheck home"
      className={cn(
        "group inline-flex items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
        className,
      )}
    >
      <LogoMark className={cn("transition-transform duration-300 motion-safe:group-hover:-rotate-6", markClassName)} />
      <Wordmark />
    </Link>
  )
}
