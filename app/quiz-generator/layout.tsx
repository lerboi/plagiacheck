import { toolMetadata } from "@/lib/tool-metadata"

export const metadata = toolMetadata("quiz-generator", { title: "Quiz Generator: Practice Questions from Your Notes" })

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
