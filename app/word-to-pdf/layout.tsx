import { toolMetadata } from "@/lib/tool-metadata"

export const metadata = toolMetadata("word-to-pdf", { title: "Word to PDF Converter (.docx to PDF)" })

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
