import { toolMetadata } from "@/lib/tool-metadata"

export const metadata = toolMetadata("gpa-calculator", {
  title: "GPA Calculator and Final Grade Calculator",
})

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
