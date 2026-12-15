import { toolMetadata } from "@/lib/tool-metadata"

export const metadata = toolMetadata("image-to-pdf", { title: "Image to PDF: JPG, PNG and HEIC to PDF" })

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
