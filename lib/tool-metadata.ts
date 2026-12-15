import type { Metadata } from "next"

import { findTool } from "./tools-catalog"

/**
 * Page metadata for a tool route, built from the catalog so titles and
 * descriptions stay in step with the menus. Used from each tool's layout.tsx
 * (tool pages themselves are client components and can't export metadata).
 */
export function toolMetadata(slug: string, extra: { title?: string; description?: string } = {}): Metadata {
  const tool = findTool(slug)
  const title = extra.title ?? tool?.name ?? "Plagiacheck"
  const description = extra.description ?? tool?.desc ?? ""
  return {
    title: `${title} · Plagiacheck`,
    description,
    alternates: { canonical: tool?.href ?? "/" },
    openGraph: { title: `${title} · Plagiacheck`, description, url: tool?.href },
  }
}
