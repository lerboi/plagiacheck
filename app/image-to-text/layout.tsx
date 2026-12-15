import { toolMetadata } from "@/lib/tool-metadata"

export const metadata = toolMetadata("image-to-text", {
  title: "Image to Text: Extract Text from Photos, Screenshots and PDFs",
})

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
