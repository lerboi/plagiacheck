"use client"

import type React from "react"
import Link from "next/link"
import { motion } from "framer-motion"
import * as AccordionPrimitive from "@radix-ui/react-accordion"
import { ArrowRight, Plus, Sparkles } from "lucide-react"
import { Eyebrow } from "@/components/marketing/primitives"

const faqs = [
  {
    question: "What is plagiarism?",
    answer:
      "Plagiarism is the act of using someone else's words, ideas, or work without proper attribution or permission, presenting it as your own original work.",
  },
  {
    question: "How does the plagiarism checker work?",
    answer:
      "Plagiacheck uses a language model to review your text for similarity signals — phrasing patterns, repetition, and stylistic markers that suggest text may not be wholly original. It's a writing aid, not a definitive verdict.",
  },
  {
    question: "Is my content safe and confidential?",
    answer:
      "Yes. Your content is sent over HTTPS. A short preview of each run is saved to your private history so you can revisit results — your documents are never shared, published, or used to train models, and you can delete history entries at any time.",
  },
  {
    question: "How accurate is the detection?",
    answer:
      "Treat the score as a signal worth investigating, not a verdict. Some matches may be coincidental or common phrases — always review the highlighted passages yourself.",
  },
  {
    question: "Can I check multiple documents at once?",
    answer:
      "Currently you can check one document at a time. You can run multiple checks back-to-back.",
  },
  {
    question: "What file formats are supported for upload?",
    answer:
      "Plain-text files (.txt, .md) can be uploaded directly. For Word, Google Docs, or PDF, paste the text into the editor — full document parsing is on the roadmap.",
  },
  {
    question: "How long does it take to check a document?",
    answer:
      "Most checks finish within a few seconds. Longer documents may take up to a minute.",
  },
  {
    question: "Can I use this for academic papers?",
    answer:
      "Yes — but always follow your institution's guidelines for academic integrity. The score is a writing aid, not a substitute for proper citation practices.",
  },
  {
    question: "What should I do if matches are flagged in my work?",
    answer:
      "Review the highlighted passages, add citations where appropriate, or rephrase to make the wording your own. Make sure you're not unintentionally borrowing others' phrasing.",
  },
  {
    question: "Is there a limit to how many checks I can perform?",
    answer:
      "Each check costs tokens based on the length of your text. Your token balance is shown in the navbar. You can top up or subscribe on the pricing page.",
  },
]

export interface FAQItem {
  question: string
  answer: string
}

/**
 * Two-column FAQ: a sticky heading block on the left, the accordion on the
 * right. Used at the bottom of every tool page (with tool-specific items)
 * and on the home page.
 */
export const FAQ: React.FC<{
  items?: FAQItem[]
  title?: React.ReactNode
  description?: React.ReactNode
  /** "wide" lines up with the full-width tool pages; "narrow" with marketing sections. */
  width?: "wide" | "narrow"
}> = ({ items = faqs, title, description, width = "wide" }) => {
  return (
    <section className="relative border-t border-border/60 py-16 md:py-24">
      <div
        className={`mx-auto grid w-full gap-10 px-4 sm:px-6 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-16 lg:px-8 ${
          width === "narrow" ? "max-w-7xl" : "max-w-screen-2xl"
        }`}
      >
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.5 }}
          className="lg:sticky lg:top-24 lg:self-start"
        >
          <Eyebrow>FAQ</Eyebrow>
          <h2 className="mt-4 text-3xl font-semibold leading-[1.05] tracking-[-0.035em] sm:text-4xl md:text-[44px]">
            {title ?? (
              <>
                Questions, <span className="font-accent text-[1.08em]">answered.</span>
              </>
            )}
          </h2>
          <p className="mt-4 max-w-sm text-base leading-relaxed text-muted-foreground">
            {description ?? "Can't find what you're looking for? Ask PlagiaAI — it knows how every tool works."}
          </p>
          <Link
            href="/"
            className="group mt-6 inline-flex items-center gap-2 rounded-full border border-border bg-background/60 px-4 py-2 text-sm font-medium shadow-sm transition-colors hover:border-brand/40"
          >
            <Sparkles className="h-3.5 w-3.5 text-brand" />
            Ask PlagiaAI
            <ArrowRight className="h-3.5 w-3.5 transition-transform motion-safe:group-hover:translate-x-0.5" />
          </Link>
        </motion.div>

        <AccordionPrimitive.Root type="single" collapsible className="space-y-2.5">
          {items.map((faq, index) => (
            <motion.div
              key={index}
              initial={{ opacity: 0, y: 14 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-40px" }}
              transition={{ duration: 0.4, delay: Math.min(index, 5) * 0.04 }}
            >
              <AccordionPrimitive.Item
                value={`item-${index}`}
                className="group/item rounded-2xl border border-border bg-card/50 transition-colors hover:border-foreground/15 data-[state=open]:border-foreground/15 data-[state=open]:bg-card"
              >
                <AccordionPrimitive.Header className="flex">
                  <AccordionPrimitive.Trigger className="flex flex-1 items-center justify-between gap-6 rounded-2xl px-5 py-4 text-left text-[15px] font-medium tracking-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 [&[data-state=open]_.faq-icon]:rotate-45 [&[data-state=open]_.faq-icon]:bg-foreground [&[data-state=open]_.faq-icon]:text-background">
                    {faq.question}
                    <span className="faq-icon inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-border text-muted-foreground transition-[transform,background-color,color] duration-300">
                      <Plus className="h-3.5 w-3.5" />
                    </span>
                  </AccordionPrimitive.Trigger>
                </AccordionPrimitive.Header>
                <AccordionPrimitive.Content className="overflow-hidden text-sm data-[state=closed]:animate-accordion-up data-[state=open]:animate-accordion-down">
                  <p className="px-5 pb-5 pr-16 text-[14.5px] leading-relaxed text-muted-foreground">{faq.answer}</p>
                </AccordionPrimitive.Content>
              </AccordionPrimitive.Item>
            </motion.div>
          ))}
        </AccordionPrimitive.Root>
      </div>
    </section>
  )
}
