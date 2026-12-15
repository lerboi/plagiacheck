import { Suspense } from "react"

import { toolMetadata } from "@/lib/tool-metadata"

export const metadata = toolMetadata("pdf-to-image", {
  title: "PDF to Image: Save Pages as PNG, JPG or WebP",
})

export default function Layout({ children }: { children: React.ReactNode }) {
  // The page reads ?to=jpg, which needs a Suspense boundary for static rendering.
  return <Suspense>{children}</Suspense>
}
