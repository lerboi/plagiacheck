import { Suspense } from "react"

import { toolMetadata } from "@/lib/tool-metadata"

export const metadata = toolMetadata("citation-generator", {
  title: "Citation Generator: APA, MLA, Chicago, Harvard, IEEE",
})

export default function Layout({ children }: { children: React.ReactNode }) {
  // The page reads ?q=<link|doi|isbn>, which needs a Suspense boundary for static rendering.
  return <Suspense>{children}</Suspense>
}
