"use client"

import { motion, useReducedMotion } from "framer-motion"
import { ArrowRight, Check, Sparkles } from "lucide-react"
import Link from "next/link"
import type { ReactNode } from "react"
import { ALL_TOOLS } from "@/lib/tools-catalog"

const CHAT_TOOL_COUNT = ALL_TOOLS.filter((t) => t.runsInChat).length

interface EmptyStateProps {
  children?: ReactNode
  /**
   * "marketing" — the signed-out landing hero (h1, value proposition, trust
   * row). "app" — the quieter greeting a signed-in user sees on a new chat.
   */
  variant?: "marketing" | "app"
  /** Rendered under the composer (suggestion chips). */
  footer?: ReactNode
}

const TRUST_POINTS = ["1,000 free tokens", "No credit card", "Never used to train models"]

export function EmptyState({ children, footer, variant = "app" }: EmptyStateProps) {
  const reduce = useReducedMotion()
  const rise = (delay: number) =>
    reduce
      ? {}
      : {
          initial: { opacity: 0, y: 14, filter: "blur(6px)" },
          animate: { opacity: 1, y: 0, filter: "blur(0px)" },
          transition: { duration: 0.6, delay, ease: [0.22, 1, 0.36, 1] as const },
        }

  const marketing = variant === "marketing"

  return (
    <div
      className={`flex-1 flex flex-col items-center justify-center px-1 sm:px-4 ${
        marketing ? "pt-10 pb-14 md:pt-16 md:pb-20 min-h-[560px]" : "py-10 min-h-[480px]"
      }`}
    >
      <div className="w-full max-w-3xl text-center">
        <motion.div {...rise(0)} className="flex justify-center">
          {marketing ? (
            <Link
              href="/all-tools"
              className="group inline-flex items-center gap-2 rounded-full border border-border/80 bg-background/60 py-1 pl-1 pr-3 text-xs font-medium text-muted-foreground backdrop-blur transition-colors hover:border-brand/40 hover:text-foreground"
            >
              <span className="inline-flex items-center gap-1 rounded-full bg-brand px-2 py-0.5 text-[11px] font-semibold text-brand-foreground">
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                PlagiaAI
              </span>
              One chat runs your writing tools
              <ArrowRight className="h-3 w-3 transition-transform motion-safe:group-hover:translate-x-0.5" aria-hidden="true" />
            </Link>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-background/60 px-3 py-1 text-xs font-medium text-muted-foreground backdrop-blur">
              <Sparkles className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
              One chat · {CHAT_TOOL_COUNT} tools
            </span>
          )}
        </motion.div>

        {marketing ? (
          <motion.h1
            {...rise(0.06)}
            className="mt-6 text-[42px] leading-[1] sm:text-6xl md:text-[68px] lg:text-[76px] font-semibold tracking-[-0.045em]"
          >
            Write it. <span className="marker marker-animate">Check it.</span>
            <br />
            <span className="font-accent text-[1.08em] tracking-[-0.02em] text-gradient-brand pr-[0.06em]">Own it.</span>
          </motion.h1>
        ) : (
          <motion.h1
            {...rise(0.06)}
            className="mt-5 text-3xl sm:text-4xl md:text-5xl font-semibold tracking-[-0.04em] leading-[1.05]"
          >
            What can I help with <span className="font-accent text-[1.06em] tracking-normal">today?</span>
          </motion.h1>
        )}

        <motion.p
          {...rise(0.12)}
          className={`mx-auto text-muted-foreground text-pretty ${
            marketing ? "mt-6 max-w-xl text-base sm:text-lg leading-relaxed" : "mt-4 max-w-md text-base"
          }`}
        >
          {marketing ? (
            <>
              A plagiarism checker, AI detector, paraphraser, summarizer, grammar checker and more, behind one
              chat. Ask <span className="text-foreground font-medium">PlagiaAI</span> in plain words; it picks the right
              tool and runs it.
            </>
          ) : (
            <>Describe a task or paste your text — PlagiaAI picks the right writing tool, runs it, and shows the result.</>
          )}
        </motion.p>

        <motion.div {...rise(0.18)} className={`text-left ${marketing ? "mt-9" : "mt-8"}`}>
          {children}
        </motion.div>

        {footer && (
          <motion.div {...rise(0.24)} className="mt-5">
            {footer}
          </motion.div>
        )}

        {marketing && (
          <motion.ul
            {...rise(0.3)}
            className="mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-[13px] text-muted-foreground"
            aria-label="What you get"
          >
            {TRUST_POINTS.map((p) => (
              <li key={p} className="inline-flex items-center gap-1.5">
                <Check className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
                {p}
              </li>
            ))}
          </motion.ul>
        )}
      </div>
    </div>
  )
}
