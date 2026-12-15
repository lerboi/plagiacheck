import { toolMetadata } from "@/lib/tool-metadata"

export const metadata = toolMetadata("voice-to-essay", {
  title: "Voice to Essay: Turn Spoken Ideas Into an Essay Draft",
  description: "Record your ideas or upload a voice note and get a structured essay draft in the type, tone and length you choose.",
})

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
