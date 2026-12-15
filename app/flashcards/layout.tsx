import { toolMetadata } from "@/lib/tool-metadata"

export const metadata = toolMetadata("flashcards", { title: "Flashcard Generator: Notes to Flashcards" })

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
