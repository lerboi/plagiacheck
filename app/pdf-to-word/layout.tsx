import { toolMetadata } from "@/lib/tool-metadata"

export const metadata = toolMetadata("pdf-to-word", { title: "PDF to Word Converter (Editable .docx)" })

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
