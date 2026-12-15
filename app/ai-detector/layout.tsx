import { toolMetadata } from "@/lib/tool-metadata"

export const metadata = toolMetadata("ai-detector", { title: "AI Detector: Check if Text Was Written by AI" })

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
