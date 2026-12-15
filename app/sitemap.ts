import type { MetadataRoute } from "next"

import { ALL_TOOLS } from "@/lib/tools-catalog"

const BASE_URL = "https://www.plagiacheck.online"

/** Every tool page comes from the catalog, so new tools are listed automatically. */
export default function sitemap(): MetadataRoute.Sitemap {
  const routes = ["/", ...ALL_TOOLS.map((t) => t.href), "/all-tools", "/pricing", "/privacy", "/terms"]

  return routes.map((route) => ({
    url: `${BASE_URL}${route === "/" ? "" : route}`,
    lastModified: new Date(),
    changeFrequency: route === "/" ? "weekly" : "monthly",
    priority: route === "/" ? 1 : route === "/pricing" || route === "/all-tools" ? 0.8 : 0.6,
  }))
}
