import { toolMetadata } from "@/lib/tool-metadata"

export const metadata = toolMetadata("grammar-checker", { title: "Grammar Checker: Spelling, Punctuation and Style" })

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
