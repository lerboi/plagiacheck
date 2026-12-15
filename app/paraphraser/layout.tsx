import { toolMetadata } from "@/lib/tool-metadata"

export const metadata = toolMetadata("paraphraser", { title: "Paraphrasing Tool with Six Modes" })

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
