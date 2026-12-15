/**
 * zod schemas for citation data that crosses a trust boundary: lookup
 * results leaving the server, and bibliographies loaded from localStorage.
 */
import { z } from "zod"

const text = (max: number) => z.string().max(max).optional()

export const SourceTypeSchema = z.enum(["website", "book", "journal", "newspaper", "video", "report", "thesis"])
export const StyleIdSchema = z.enum(["apa", "mla", "chicago-nb", "chicago-ad", "harvard", "ieee"])

export const ContributorSchema = z.object({
  kind: z.enum(["person", "org"]),
  given: text(200),
  family: text(200),
  name: text(300),
})

export const FieldsSchema = z.object({
  authors: z.array(ContributorSchema).max(200),
  title: text(1000),
  container: text(500),
  publisher: text(500),
  place: text(200),
  year: text(20),
  month: text(2),
  day: text(2),
  volume: text(50),
  issue: text(50),
  pages: text(50),
  edition: text(50),
  number: text(100),
  degree: z.enum(["phd", "masters"]).optional(),
  doi: text(300),
  url: text(2000),
  accessed: text(10),
})

export const LookupResultSchema = z.object({
  type: SourceTypeSchema,
  fields: FieldsSchema,
})

export const CitationSchema = z.object({
  id: z.string().min(1).max(64),
  type: SourceTypeSchema,
  fields: FieldsSchema,
  createdAt: z.number(),
})

export const ProjectSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().max(120),
  style: StyleIdSchema,
  items: z.array(CitationSchema).max(2000),
  updatedAt: z.number(),
})

export const StoreSchema = z.object({
  version: z.literal(1),
  activeId: z.string(),
  projects: z.array(ProjectSchema).min(1).max(100),
})

/** Trim strings, cap lengths and drop empty values so the result always passes the schema. */
export function sanitizeFields(input: Record<string, unknown>): z.infer<typeof FieldsSchema> {
  const caps: Record<string, number> = {
    title: 1000,
    container: 500,
    publisher: 500,
    place: 200,
    year: 20,
    month: 2,
    day: 2,
    volume: 50,
    issue: 50,
    pages: 50,
    edition: 50,
    number: 100,
    doi: 300,
    url: 2000,
    accessed: 10,
  }
  const out: Record<string, unknown> = { authors: [] }
  for (const [key, max] of Object.entries(caps)) {
    const v = input[key]
    if (typeof v === "string" || typeof v === "number") {
      const s = String(v).replace(/\s+/g, " ").trim().slice(0, max)
      if (s) out[key] = s
    }
  }
  if (input.degree === "phd" || input.degree === "masters") out.degree = input.degree
  const authors = Array.isArray(input.authors) ? input.authors : []
  out.authors = authors
    .slice(0, 200)
    .map((a) => {
      if (!a || typeof a !== "object") return null
      const r = a as Record<string, unknown>
      const s = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "")
      if (r.kind === "org") return s(r.name, 300) ? { kind: "org", name: s(r.name, 300) } : null
      const given = s(r.given, 200)
      const family = s(r.family, 200)
      return given || family ? { kind: "person", given, family } : null
    })
    .filter(Boolean)
  return FieldsSchema.parse(out)
}
