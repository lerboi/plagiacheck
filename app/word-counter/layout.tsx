import { toolMetadata } from "@/lib/tool-metadata"

export const metadata = toolMetadata("word-counter", {
  title: "Word Counter: Words, Characters, Readability and Keyword Density",
  description: "Free word and character counter with sentences, pages, reading time, readability scores, keyword density and word goals.",
})

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
