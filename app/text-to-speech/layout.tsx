import { toolMetadata } from "@/lib/tool-metadata"

export const metadata = toolMetadata("text-to-speech", {
  title: "Text to Speech: Read Text Aloud Free",
  description: "Listen to notes, essays and documents read aloud with any voice on your device, with word-by-word highlighting. Free, no sign-up.",
})

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
