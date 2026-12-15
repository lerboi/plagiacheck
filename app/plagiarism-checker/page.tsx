import type { Metadata } from "next"
import PlagiarismCheckerContent from "./content"

export const metadata: Metadata = {
  title: "Plagiarism Checker · Plagiacheck",
  description:
    "Check essays for plagiarism against real web sources. See every matching passage, its source and similarity, then rewrite or cite.",
  alternates: { canonical: "/plagiarism-checker" },
  openGraph: {
    title: "Plagiarism Checker · Plagiacheck",
    description:
      "Check essays for plagiarism against real web sources, with sentence-level highlights and source links.",
    type: "website",
    url: "/plagiarism-checker",
  },
}

export default function PlagiarismCheckerPage() {
  return <PlagiarismCheckerContent />
}
