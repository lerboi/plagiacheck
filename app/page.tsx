import type { Metadata } from "next"
import { PlagiaAiApp } from "@/components/plagia-ai/PlagiaAiApp"
import { FAQ } from "@/components/FAQ"
import { FeatureBento } from "@/components/home/FeatureBento"
import { ClosingCta, HowItWorks, PrivacyBand } from "@/components/home/HomeSections"
import { HOME_FAQ } from "@/components/home/home-faq"

export const metadata: Metadata = {
  title: "Plagiacheck — AI plagiarism checker, paraphraser, summarizer & 12 more writing tools",
  description:
    "One chat for your writing: plagiarism checks against web sources, paraphrasing, summaries, AI detection and grammar, plus free PDF and image converters, flashcards, quizzes and citations.",
  alternates: { canonical: "/" },
  openGraph: {
    title: "Plagiacheck — One chat, every writing tool",
    description:
      "Chat with PlagiaAI to check plagiarism, paraphrase, summarize, detect AI writing and fix grammar, plus free converters and study tools.",
    type: "website",
    url: "/",
  },
}

export default function HomePage() {
  return (
    <PlagiaAiApp
      marketingFooter={
        <>
          <FeatureBento />
          <HowItWorks />
          <PrivacyBand />
          <FAQ items={HOME_FAQ} width="narrow" />
          <ClosingCta />
        </>
      }
    />
  )
}
