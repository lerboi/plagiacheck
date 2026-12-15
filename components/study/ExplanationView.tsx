"use client"

import { useId, useState, type ComponentType, type ReactNode } from "react"
import { AlertTriangle, BookOpen, ChevronDown, FlaskConical, Lightbulb, ListChecks } from "lucide-react"

import { Markdown, renderInline } from "@/components/study/Markdown"
import type { Explanation } from "@/lib/study/config"
import { cn } from "@/lib/utils"

/** The explanation's sections: summary, explanation, analogy, worked example, terms, misconceptions, self-check. */
export function ExplanationView({ explanation: e }: { explanation: Explanation }) {
  return (
    <div className="space-y-4">
      <div className="rounded-xl border-l-4 border-amber-500 bg-amber-500/[0.07] px-4 py-3.5 sm:px-5">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">In short</p>
        <p className="mt-1 text-[15px] font-medium leading-relaxed">{renderInline(e.summary)}</p>
      </div>

      <Section icon={BookOpen} title="Explanation">
        <Markdown text={e.explanation} className="text-[15px] leading-[1.7]" />
      </Section>

      <div className="grid gap-4 md:grid-cols-2">
        {e.analogy ? (
          <Section icon={Lightbulb} title="Analogy" tone="amber">
            <Markdown text={e.analogy} />
          </Section>
        ) : null}
        {e.keyTerms.length ? (
          <Section icon={ListChecks} title="Key terms" className={cn(!e.analogy && "md:col-span-2")}>
            <dl className="space-y-2.5 text-sm">
              {e.keyTerms.map((k) => (
                <div key={k.term}>
                  <dt className="font-medium">{k.term}</dt>
                  <dd className="leading-relaxed text-muted-foreground">{renderInline(k.definition)}</dd>
                </div>
              ))}
            </dl>
          </Section>
        ) : null}
      </div>

      {e.example ? (
        <Section icon={FlaskConical} title="Worked example">
          <Markdown text={e.example} />
        </Section>
      ) : null}

      {e.misconceptions.length ? (
        <Section icon={AlertTriangle} title="Common misconceptions">
          <ul className="space-y-2.5 text-sm">
            {e.misconceptions.map((m, i) => (
              <li key={i} className="flex gap-2.5 leading-relaxed">
                <span className="mt-[0.55em] h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" aria-hidden="true" />
                <span>{renderInline(m, `m${i}`)}</span>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {e.checkQuestions.length ? (
        <Section icon={ListChecks} title="Check your understanding">
          <ol className="space-y-2">
            {e.checkQuestions.map((q, i) => (
              <CheckQuestion key={i} n={i + 1} question={q.question} answer={q.answer} />
            ))}
          </ol>
        </Section>
      ) : null}
    </div>
  )
}

function Section({
  icon: Icon,
  title,
  children,
  tone,
  className,
}: {
  icon: ComponentType<{ className?: string }>
  title: string
  children: ReactNode
  tone?: "amber"
  className?: string
}) {
  return (
    <section className={cn("rounded-xl border border-border bg-card p-4 sm:p-5", className)}>
      <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
        <Icon className={cn("h-4 w-4", tone === "amber" ? "text-amber-500" : "text-muted-foreground")} />
        {title}
      </h3>
      {children}
    </section>
  )
}

function CheckQuestion({ n, question, answer }: { n: number; question: string; answer: string }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  return (
    <li className="rounded-lg border border-border">
      <div className="flex items-start gap-3 px-3.5 py-3">
        <span className="mt-px font-mono text-xs tabular-nums text-muted-foreground">{n}.</span>
        <div className="min-w-0 flex-1 space-y-2">
          <p className="text-sm font-medium leading-snug">{renderInline(question, `q${n}`)}</p>
          <button
            type="button"
            aria-expanded={open}
            aria-controls={id}
            onClick={() => setOpen((o) => !o)}
            className="inline-flex items-center gap-1 rounded text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {open ? "Hide answer" : "Show answer"}
            <ChevronDown className={cn("h-3 w-3 transition-transform", open && "rotate-180")} />
          </button>
          <div id={id} hidden={!open} className="rounded-md bg-muted/50 px-3 py-2 text-sm leading-relaxed">
            {renderInline(answer, `a${n}`)}
          </div>
        </div>
      </div>
    </li>
  )
}
