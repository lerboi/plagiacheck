import { toolMetadata } from "@/lib/tool-metadata"

export const metadata = toolMetadata("audio-summarizer", {
  title: "Audio Summarizer: Summarize Lectures, Meetings and Podcasts",
  description: "Upload or record a lecture, meeting or podcast and get key points, action items and study notes, with the full transcript.",
})

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
