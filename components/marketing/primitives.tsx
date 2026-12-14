import type { ReactNode } from "react"
import { cn } from "@/lib/utils"

/** Small mono uppercase label that sits above a section title. */
export function Eyebrow({
  children,
  className,
  dot = true,
}: {
  children: ReactNode
  className?: string
  dot?: boolean
}) {
  return (
    <p
      className={cn(
        "inline-flex items-center gap-2 font-mono text-[11px] font-medium uppercase tracking-[0.18em] text-muted-foreground",
        className,
      )}
    >
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-brand shadow-[0_0_10px_hsl(var(--brand))]" aria-hidden="true" />}
      {children}
    </p>
  )
}

/** Rounded pill badge used in heroes. */
export function Pill({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 rounded-full border border-border bg-background/60 px-3 py-1 text-xs font-medium text-muted-foreground shadow-sm backdrop-blur",
        className,
      )}
    >
      {children}
    </span>
  )
}

export function SectionHeading({
  eyebrow,
  title,
  description,
  align = "center",
  className,
  as: Tag = "h2",
}: {
  eyebrow?: ReactNode
  title: ReactNode
  description?: ReactNode
  align?: "center" | "left"
  className?: string
  as?: "h1" | "h2" | "h3"
}) {
  return (
    <div
      className={cn(
        "flex flex-col gap-4",
        align === "center" ? "items-center text-center mx-auto max-w-2xl" : "items-start text-left max-w-xl",
        className,
      )}
    >
      {eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}
      <Tag className="text-3xl sm:text-4xl md:text-[44px] font-semibold tracking-[-0.035em] leading-[1.05]">
        {title}
      </Tag>
      {description && (
        <p className="text-base md:text-[17px] leading-relaxed text-muted-foreground text-pretty">{description}</p>
      )}
    </div>
  )
}

/**
 * Atmospheric backdrop for hero areas: a slow aurora glow in the brand
 * colours, a faint grid faded with a radial mask, and film grain on top so
 * the gradients don't band. Purely decorative and pointer-transparent.
 */
export function HeroBackdrop({
  className,
  intensity = "normal",
}: {
  className?: string
  intensity?: "normal" | "subtle"
}) {
  const subtle = intensity === "subtle"
  return (
    <div aria-hidden="true" className={cn("pointer-events-none absolute inset-0 overflow-hidden", className)}>
      <div className="absolute inset-0 bg-grid mask-radial opacity-70 dark:opacity-60" />
      {/* Outer box centres; the inner box drifts (its keyframes own
          `transform`, which would otherwise clobber the centring). */}
      <div className="absolute left-1/2 top-[-20rem] h-[40rem] w-[min(72rem,140vw)] -translate-x-1/2">
        <div
          className={cn(
            "h-full w-full rounded-full blur-3xl animate-aurora",
            subtle ? "opacity-40 dark:opacity-35" : "opacity-70 dark:opacity-60",
          )}
          style={{
            background:
              "radial-gradient(closest-side at 50% 55%, hsl(var(--brand) / 0.55), transparent 72%), radial-gradient(closest-side at 72% 62%, hsl(318 80% 66% / 0.32), transparent 70%), radial-gradient(closest-side at 26% 68%, hsl(200 95% 60% / 0.26), transparent 70%)",
          }}
        />
      </div>
      <div className="absolute inset-0 bg-noise" />
      <div className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-b from-transparent to-background" />
    </div>
  )
}

/** Thin labelled divider used between dense blocks. */
export function HairlineLabel({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-center gap-4">
      <span className="h-px flex-1 bg-gradient-to-r from-transparent to-border" />
      <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-muted-foreground">{children}</span>
      <span className="h-px flex-1 bg-gradient-to-l from-transparent to-border" />
    </div>
  )
}
