import Link from "next/link"
import { Check, FileText } from "lucide-react"
import { LogoMark } from "@/components/brand/Logo"
import { ALL_TOOLS } from "@/lib/tools-catalog"
import { cn } from "@/lib/utils"

const PERKS = ["1,000 free tokens when you sign up", "No credit card required", "Your text is never used for training"]

const SAMPLE_CHECKS = [
  { label: "Plagiarism", value: "4%", note: "similarity", hue: 217, width: "4%" },
  { label: "AI detector", value: "88%", note: "human", hue: 271, width: "88%" },
  { label: "Grammar", value: "2", note: "fixes applied", hue: 160, width: "100%" },
]

/**
 * Brand panel for the auth screens. It always renders in the dark palette
 * (the `dark` class re-scopes the theme tokens for this subtree), so it reads
 * as the same object whichever theme the visitor uses.
 */
export function AuthShowcase({ className }: { className?: string }) {
  const chips = ALL_TOOLS.filter((t) =>
    ["plagiarism-checker", "ai-detector", "ai-humanizer", "paraphraser", "grammar-checker", "chart-generator"].includes(t.slug),
  )

  return (
    <div className={cn("dark relative flex flex-col justify-between overflow-hidden bg-background text-foreground", className)}>
      {/* Atmosphere */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="absolute inset-0 bg-grid opacity-50 mask-radial" />
        <div
          className="absolute -left-32 top-1/3 h-[34rem] w-[34rem] rounded-full opacity-70 blur-3xl"
          style={{ background: "radial-gradient(closest-side, hsl(var(--brand) / 0.45), transparent)" }}
        />
        <div
          className="absolute -right-40 -top-24 h-[26rem] w-[26rem] rounded-full opacity-60 blur-3xl"
          style={{ background: "radial-gradient(closest-side, hsl(318 80% 62% / 0.25), transparent)" }}
        />
        <div className="absolute inset-0 bg-noise" />
      </div>

      <Link href="/" aria-label="Plagiacheck home" className="relative inline-flex w-fit items-center gap-2.5">
        <LogoMark />
        <span className="text-[17px] font-semibold leading-none tracking-[-0.02em]">
          plagia<span className="font-medium text-muted-foreground">check</span>
        </span>
      </Link>

      <div className="relative">
        <h2 className="text-[44px] font-semibold leading-[1.02] tracking-[-0.04em] xl:text-[56px]">
          Write it. <span className="marker">Check it.</span>
          <br />
          <span className="font-accent font-normal italic tracking-[-0.02em] text-gradient-brand">Own it.</span>
        </h2>
        <p className="mt-5 max-w-sm text-[15px] leading-relaxed text-muted-foreground">
          Fifteen writing, image and voice tools — and PlagiaAI to run them for you.
        </p>

        {/* Sample result card */}
        <div aria-hidden="true" className="mt-10 max-w-sm motion-safe:animate-float">
          <div className="rounded-2xl border border-border bg-card/80 p-4 shadow-[0_30px_60px_-30px_rgba(0,0,0,0.8)] backdrop-blur-xl">
            <div className="flex items-center gap-2.5 border-b border-border pb-3">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-muted">
                <FileText className="h-3.5 w-3.5 text-muted-foreground" />
              </span>
              <span className="text-[13px] font-medium">essay-final.docx</span>
              <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-400">
                <Check className="h-3 w-3" />
                Ready
              </span>
            </div>
            <ul className="mt-3 space-y-3">
              {SAMPLE_CHECKS.map((c) => (
                <li key={c.label}>
                  <div className="flex items-baseline justify-between text-[12px]">
                    <span className="text-muted-foreground">{c.label}</span>
                    <span>
                      <span className="font-semibold tabular-nums">{c.value}</span>{" "}
                      <span className="text-muted-foreground">{c.note}</span>
                    </span>
                  </div>
                  <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full"
                      style={{ width: c.width, background: `hsl(${c.hue} 85% 62%)` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <ul className="mt-8 flex max-w-md flex-wrap gap-2" aria-label="Popular tools">
          {chips.map((t) => {
            const Icon = t.icon
            return (
              <li
                key={t.slug}
                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card/60 px-2.5 py-1 text-[12px] text-muted-foreground"
              >
                <Icon className={cn("h-3.5 w-3.5", t.color)} />
                {t.name}
              </li>
            )
          })}
        </ul>
      </div>

      <div className="relative space-y-5">
        <ul className="space-y-2">
          {PERKS.map((p) => (
            <li key={p} className="flex items-center gap-2.5 text-[13px] text-foreground/80">
              <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-brand/20 text-brand">
                <Check className="h-2.5 w-2.5" strokeWidth={3} />
              </span>
              {p}
            </li>
          ))}
        </ul>
        <p className="font-mono text-[11px] text-muted-foreground/70">© {new Date().getFullYear()} Plagiacheck</p>
      </div>
    </div>
  )
}
