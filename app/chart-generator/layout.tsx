import { toolMetadata } from "@/lib/tool-metadata"

export const metadata = toolMetadata("chart-generator", {
  title: "Chart Generator: Bar, Line, Pie Charts and Diagrams",
})

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
