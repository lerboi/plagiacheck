import { toolMetadata } from "@/lib/tool-metadata"

export const metadata = toolMetadata("thumbnail-generator", {
  title: "Thumbnail Generator: Blog, YouTube and Social Covers",
  description:
    "Create cover images for blog posts, YouTube videos and social posts. Five styles, four sizes, editable text and colours, PNG, JPG or SVG.",
})

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
