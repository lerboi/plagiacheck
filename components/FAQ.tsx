"use client"

import type React from "react"
import * as AccordionPrimitive from "@radix-ui/react-accordion"
import { Plus } from "lucide-react"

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
 * Plain two-column FAQ: heading on the left, a divided accordion list on the
 * right. Used at the bottom of every tool page and on marketing pages.
 */
export const FAQ: React.FC<{
  items?: FAQItem[]
  title?: React.ReactNode
  description?: React.ReactNode
  /** "wide" lines up with the full-width tool pages; "narrow" with marketing sections. */
  width?: "wide" | "narrow"
}> = ({ items = faqs, title, description, width = "wide" }) => {
  return (
    <section className="border-t border-border/60 py-16 md:py-20">
      <div
        className={`mx-auto grid w-full gap-8 px-4 sm:px-6 lg:grid-cols-[minmax(0,0.75fr)_minmax(0,1.25fr)] lg:gap-16 lg:px-8 ${
          width === "narrow" ? "max-w-6xl" : "max-w-screen-2xl"
        }`}
      >
        <div>
          <h2 className="text-2xl font-semibold tracking-[-0.03em] md:text-3xl">
            {title ?? "Frequently asked questions"}
          </h2>
          {description && (
            <p className="mt-3 max-w-sm text-[15px] leading-relaxed text-muted-foreground">{description}</p>
          )}
        </div>

        <AccordionPrimitive.Root type="single" collapsible className="border-t border-border">
          {items.map((faq, index) => (
            <AccordionPrimitive.Item key={index} value={`item-${index}`} className="border-b border-border">
              <AccordionPrimitive.Header className="flex">
                <AccordionPrimitive.Trigger className="flex flex-1 items-center justify-between gap-6 py-4 text-left text-[15px] font-medium tracking-tight transition-colors hover:text-foreground/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&[data-state=open]>svg]:rotate-45">
                  {faq.question}
                  <Plus className="h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200" />
                </AccordionPrimitive.Trigger>
              </AccordionPrimitive.Header>
              <AccordionPrimitive.Content className="overflow-hidden data-[state=closed]:animate-accordion-up data-[state=open]:animate-accordion-down">
                <p className="pb-5 pr-10 text-[14.5px] leading-relaxed text-muted-foreground">{faq.answer}</p>
              </AccordionPrimitive.Content>
            </AccordionPrimitive.Item>
          ))}
        </AccordionPrimitive.Root>
      </div>
    </section>
  )
}
