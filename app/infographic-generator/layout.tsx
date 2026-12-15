import { toolMetadata } from "@/lib/tool-metadata"

export const metadata = toolMetadata("infographic-generator", {
  title: "Infographic Generator: Turn Text into an Infographic",
})

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
