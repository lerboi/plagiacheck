import { Suspense } from "react"

import { toolMetadata } from "@/lib/tool-metadata"

export const metadata = toolMetadata("image-converter", {
  title: "Image Converter: PNG, JPG, WebP, HEIC, AVIF",
})

export default function Layout({ children }: { children: React.ReactNode }) {
  // The page reads ?to=png, which needs a Suspense boundary for static rendering.
  return <Suspense>{children}</Suspense>
}
