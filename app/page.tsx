import type { Metadata } from "next"
import { PlagiaAiApp } from "@/components/plagia-ai/PlagiaAiApp"
import { OneChatAllTools } from "@/components/plagia-ai/OneChatAllTools"
import { FAQ } from "@/components/FAQ"
import { FeatureBento } from "@/components/home/FeatureBento"
import { Audiences, ClosingCta, HowItWorks, PrivacyBand, ToolMarquee } from "@/components/home/HomeSections"
import { HOME_FAQ } from "@/components/home/home-faq"

export const metadata: Metadata = {
  title: "Plagiacheck — AI plagiarism checker, paraphraser, summarizer & 12 more writing tools",
  description:
    "One chat, 15 AI writing tools. Plagiarism detection, paraphrasing, summarization, AI detection, grammar checking, charts, infographics, and more — all driven by PlagiaAI.",
  alternates: { canonical: "/" },
  openGraph: {
    title: "Plagiacheck — One chat, every writing tool",
    description:
      "Chat with PlagiaAI to run any of 15 tools: plagiarism checker, paraphraser, summarizer, AI detector, grammar checker, and more.",
    type: "website",
    url: "/",
  },
}

export default function HomePage() {
  return (
    <PlagiaAiApp
      marketingFooter={
        <>
          <ToolMarquee />
          <FeatureBento />
          <HowItWorks />
          <OneChatAllTools />
          <Audiences />
          <PrivacyBand />
          <FAQ items={HOME_FAQ} width="narrow" />
          <ClosingCta />
        </>
      }
    />
  )
}
