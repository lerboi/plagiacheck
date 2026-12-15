import { toolMetadata } from "@/lib/tool-metadata"

export const metadata = toolMetadata("summarizer", { title: "Text Summarizer: Paragraphs, Bullets, Study Notes" })

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
