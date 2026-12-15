import { toolMetadata } from "@/lib/tool-metadata"

export const metadata = toolMetadata("speech-to-text", {
  title: "Speech to Text: Transcribe Lectures, Recordings and Voice Notes",
  description: "Record or upload audio and video up to 90 minutes and get an accurate, editable transcript with timestamps, speaker labels and subtitle export.",
})

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
