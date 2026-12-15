import { z } from "zod"

import { ai, generateJson } from "@/lib/ai"
import { getUserFromRequest } from "@/lib/server-auth"
import { recordToolUse } from "@/lib/server-history"
import { IMAGE_TOKEN_COST, deductImageTokens, refundImageTokens } from "@/lib/server-tokens"
import {
  CHART_LIMITS,
  CHART_PALETTES,
  CHART_TYPES,
  INFOGRAPHIC_LAYOUTS,
  INFOGRAPHIC_LIMITS,
  INFOGRAPHIC_THEMES,
  THUMBNAIL_SIZES,
  buildChartSvg,
  isChartSpecEmpty,
  isChartType,
  isInfographicEmpty,
  normalizeChartSpec,
  normalizeInfographicSpec,
  normalizeThumbnailSize,
  normalizeThumbnailSpec,
  normalizeThumbnailStyle,
  renderInfographic,
  renderThumbnail,
  type ChartPalette,
  type ChartTheme,
  type InfographicLayout,
  type InfographicTheme,
  type ThumbnailSize,
  type ThumbnailStyle,
} from "@/lib/svg-templates"

/**
 * POST /api/generate-image
 *
 * Body: { text, tool: "chart" | "infographic" | "thumbnail", options? }
 *   chart:       options { chartType?: ChartType | "auto-detect", theme?: "light" | "dark", palette? }
 *   infographic: options { layout?: "classic" | "cards" | "steps", theme? }
 *   thumbnail:   options { style?, size?: "og" | "youtube" | "square" | "portrait" }
 *
 * The model only ever returns a JSON spec. The SVG is drawn here by
 * lib/svg-templates.ts, which escapes every string, so model text can never
 * inject markup. The spec is returned too, so the page can edit and re-render
 * it in the browser without another paid run.
 */

export const maxDuration = 60

const MAX_INPUT_LENGTH = 10_000
const THUMBNAIL_PROMPT_CHARS = 1_500

type Tool = "chart" | "infographic" | "thumbnail"

const TOOL_COST: Record<Tool, number> = {
  chart: IMAGE_TOKEN_COST.chart,
  infographic: IMAGE_TOKEN_COST.infographic,
  thumbnail: IMAGE_TOKEN_COST.thumbnail,
}

function isTool(v: unknown): v is Tool {
  return v === "chart" || v === "infographic" || v === "thumbnail"
}

// ---------------------------------------------------------------------------
// Prompts and response schemas
// ---------------------------------------------------------------------------

const CHART_SYSTEM = `You turn a description into a JSON spec for a chart. Output JSON only: no SVG, HTML or Markdown.

Chart types and the fields each one uses:
- "bar": compare numbers across categories. Fields: categories (labels), series (one or more { name, values }), optional xLabel and yLabel.
- "line": numbers over an ordered sequence such as years or months. Same fields as bar.
- "pie": parts of a whole. Same fields as bar with exactly one series of positive values.
- "flowchart": ordered steps of a process. Field: nodes (short step labels, in order).
- "mindmap": one central idea with branches. Fields: center, branches.
- "timeline": dated events in order. Field: events ({ date, label }).
- "comparison": several items compared across attributes. Fields: items (the things compared), rows ({ attribute, values }, one value per item, in the same order as items).

Rules:
- If the request names a chart type, you must use that type.
- Otherwise pick the type that fits the content best.
- For bar, line and pie, each series has exactly one value per category, in category order. Use several series when the description compares groups (for example two products across four quarters).
- Use only numbers stated in the description. Never estimate or invent numbers. If a value is missing, use 0 only when the text says it is zero; otherwise leave that category out.
- If no type was requested and the description has no numbers, use flowchart, mindmap, timeline or comparison instead of a number chart.
- Write plain numbers in values (12500, not "12.5k"). Put units in yLabel, for example "Revenue (USD)".
- Title: short and specific, at most 70 characters. Labels: short, at most 30 characters where possible.
- description: one sentence saying what the chart shows.
- Limits: ${CHART_LIMITS.categories.bar} categories, ${CHART_LIMITS.series} series, ${CHART_LIMITS.nodes} flowchart steps, ${CHART_LIMITS.branches} branches, ${CHART_LIMITS.events} events, ${CHART_LIMITS.items} compared items, ${CHART_LIMITS.rows} rows.
- Leave fields that the chosen type does not use empty.`

const CHART_SCHEMA = {
  type: "object",
  properties: {
    chartType: { type: "string", enum: [...CHART_TYPES] },
    title: { type: "string" },
    description: { type: "string" },
    xLabel: { type: "string" },
    yLabel: { type: "string" },
    categories: { type: "array", items: { type: "string" } },
    series: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string" },
          values: { type: "array", items: { type: "number" } },
        },
        required: ["name", "values"],
      },
    },
    nodes: { type: "array", items: { type: "string" } },
    center: { type: "string" },
    branches: { type: "array", items: { type: "string" } },
    events: {
      type: "array",
      items: {
        type: "object",
        properties: { date: { type: "string" }, label: { type: "string" } },
        required: ["date", "label"],
      },
    },
    items: { type: "array", items: { type: "string" } },
    rows: {
      type: "array",
      items: {
        type: "object",
        properties: {
          attribute: { type: "string" },
          values: { type: "array", items: { type: "string" } },
        },
        required: ["attribute", "values"],
      },
    },
  },
  required: ["chartType", "title"],
}

const LAYOUT_GUIDANCE: Record<InfographicLayout, string> = {
  classic: "3 to 5 sections, each a distinct point.",
  cards: "4 to 6 short sections that work as stand-alone cards. Keep each body to one or two sentences.",
  steps: "3 to 6 sections written as ordered steps. Start each heading with a verb.",
}

function infographicSystem(layout: InfographicLayout): string {
  const L = INFOGRAPHIC_LIMITS
  return `You turn source text into a JSON spec for an infographic. Output JSON only: no SVG, HTML or Markdown.

Fields:
- title: a short, specific headline, at most 60 characters.
- intro: one or two sentences of context, at most ${L.intro - 40} characters.
- stats: 0 to ${L.stats} key figures taken from the text, each { value, label }. value is short (at most ${L.statValue - 4} characters, for example "82%", "12M", "$4.2B", "3x"); label says what it measures in a few words.
- sections: ${LAYOUT_GUIDANCE[layout]} Each { heading, body }; heading at most 60 characters, body at most ${L.body - 60} characters.
- conclusion: one or two sentences with the main takeaway, at most ${L.conclusion - 40} characters.

Rules:
- Use facts from the source text only. Never invent statistics. If the text has no figures, return an empty stats list.
- Write in the same language as the source text.
- Plain sentences, no Markdown, no emojis.`
}

const INFOGRAPHIC_SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string" },
    intro: { type: "string" },
    stats: {
      type: "array",
      items: {
        type: "object",
        properties: { value: { type: "string" }, label: { type: "string" } },
        required: ["value", "label"],
      },
    },
    sections: {
      type: "array",
      items: {
        type: "object",
        properties: { heading: { type: "string" }, body: { type: "string" } },
        required: ["heading", "body"],
      },
    },
    conclusion: { type: "string" },
  },
  required: ["title", "sections"],
}

const STYLE_GUIDANCE: Record<ThumbnailStyle, string> = {
  gradient: "Bold gradient: two saturated colours that blend well; text colour must read on both.",
  minimal: "Minimal: the background is drawn light, so pick one strong, dark-ish accent as 'from' and a related shade as 'to'; text should be a near-black or a deep tone of the accent.",
  editorial: "Editorial: muted, classy colours (ink, burgundy, forest, navy, ochre). 'from' is the colour panel; text is dark.",
  tech: "Dark tech: the background is drawn near-black, so pick neon-like 'from', 'to' and 'accent' colours (cyan, violet, lime, magenta) that glow on dark; text is white.",
  playful: "Playful: bright, cheerful colours (coral, sunflower, sky, mint, grape); text must read on 'from'.",
}

function thumbnailSystem(style: ThumbnailStyle, size: ThumbnailSize): string {
  const { width, height } = THUMBNAIL_SIZES[size]
  return `You design a ${width}x${height} cover image by returning a JSON spec. Output JSON only: no SVG, HTML or Markdown.

Fields:
- title: the main headline. If the user gave a title, keep their wording (fix only obvious typos). Otherwise write a clear, specific title, at most 60 characters.
- subtitle: an optional supporting line, at most 70 characters. Use an empty string if it adds nothing.
- vibe: one or two words for a small label above the title, such as GUIDE, TUTORIAL, CASE STUDY, NEWS, REVIEW, or the topic area.
- palette: { from, to, text, accent }, all as #rrggbb hex colours. from and to must differ. text must be readable on the background.

Style: ${STYLE_GUIDANCE[style]}

Choose colours that suit the topic. Write in the same language as the user's text. No emojis.`
}

const THUMBNAIL_SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string" },
    subtitle: { type: "string" },
    vibe: { type: "string" },
    palette: {
      type: "object",
      properties: {
        from: { type: "string" },
        to: { type: "string" },
        text: { type: "string" },
        accent: { type: "string" },
      },
      required: ["from", "to", "text", "accent"],
    },
  },
  required: ["title", "palette"],
}

// The svg-templates normalisers do the real cleaning; zod only checks it is an object.
const AnyObject = z.record(z.string(), z.unknown())

// ---------------------------------------------------------------------------
// Option parsing
// ---------------------------------------------------------------------------

type Options = Record<string, unknown>

function chartOptions(o: Options) {
  const requested = isChartType(o.chartType) ? o.chartType : null
  const theme: ChartTheme = o.theme === "dark" ? "dark" : "light"
  const palette: ChartPalette =
    typeof o.palette === "string" && o.palette in CHART_PALETTES ? (o.palette as ChartPalette) : "vivid"
  return { requested, theme, palette }
}

function infographicOptions(o: Options) {
  const layout: InfographicLayout = INFOGRAPHIC_LAYOUTS.some((l) => l.value === o.layout)
    ? (o.layout as InfographicLayout)
    : "classic"
  const theme: InfographicTheme =
    typeof o.theme === "string" && o.theme in INFOGRAPHIC_THEMES ? (o.theme as InfographicTheme) : "ocean"
  return { layout, theme }
}

function thumbnailOptions(o: Options) {
  return { style: normalizeThumbnailStyle(o.style), size: normalizeThumbnailSize(o.size) }
}

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------

class UserFacingError extends Error {
  constructor(readonly status: number, message: string) {
    super(message)
  }
}

function fail(status: number, error: string, code?: string) {
  return Response.json(code ? { error, code } : { error }, { status })
}

async function safeRefund(userId: string, amount: number) {
  try {
    await refundImageTokens(userId, amount)
  } catch (error) {
    console.error("Generate-image refund failed:", error)
  }
}

export async function POST(req: Request) {
  const user = await getUserFromRequest(req)
  if (!user) return fail(401, "Please sign in to use this tool.")

  let body: Record<string, unknown>
  try {
    const parsed = await req.json()
    if (!parsed || typeof parsed !== "object") throw new Error("not an object")
    body = parsed as Record<string, unknown>
  } catch {
    return fail(400, "Invalid request body.")
  }

  const tool = body.tool
  if (!isTool(tool)) return fail(400, "Invalid tool.")
  const text = typeof body.text === "string" ? body.text.trim() : ""
  if (!text) return fail(400, "Add some text first.")
  if (text.length > MAX_INPUT_LENGTH) {
    return fail(400, `Text is too long. Keep it under ${MAX_INPUT_LENGTH.toLocaleString("en-US")} characters.`)
  }
  const options: Options =
    body.options && typeof body.options === "object" && !Array.isArray(body.options) ? (body.options as Options) : {}

  if (!ai.isConfigured()) return fail(500, "AI service not configured.")

  const cost = TOOL_COST[tool]
  let newBalance: number | null
  try {
    newBalance = await deductImageTokens(user.id, cost)
  } catch (error) {
    console.error("Generate-image deduction failed:", error)
    return fail(402, "We couldn't check your image token balance. Nothing was charged. Please try again.", "TOKEN_CHECK_FAILED")
  }
  if (newBalance === null) {
    return fail(402, "You don't have enough image tokens for this.", "INSUFFICIENT_IMAGE_TOKENS")
  }

  try {
    let result: Record<string, unknown>
    let historyOutput: string
    let metadata: Record<string, unknown>

    if (tool === "chart") {
      const { requested, theme, palette } = chartOptions(options)
      const raw = await askModel({
        system: CHART_SYSTEM,
        prompt: `${requested ? `Requested chart type: ${requested}\n\n` : ""}Description:\n${text}`,
        jsonSchema: CHART_SCHEMA,
        maxOutputTokens: 8_192,
      })
      const spec = normalizeChartSpec(raw, requested)
      if (!spec || isChartSpecEmpty(spec)) {
        throw new UserFacingError(
          422,
          requested === "bar" || requested === "line" || requested === "pie"
            ? "There were no numbers to chart in your description. Add the values (or paste a table) and try again. Your tokens were refunded."
            : "We couldn't find enough to chart in your description. Add more detail and try again. Your tokens were refunded.",
        )
      }
      result = {
        svg: buildChartSvg(spec, { theme, palette }),
        chartType: spec.chartType,
        title: spec.title,
        description: spec.description ?? "",
        spec,
        theme,
        palette,
      }
      historyOutput = spec.title
      metadata = { chartType: spec.chartType, requested: requested ?? "auto" }
    } else if (tool === "infographic") {
      const { layout, theme } = infographicOptions(options)
      const raw = await askModel({
        system: infographicSystem(layout),
        prompt: `Source text:\n${text}`,
        jsonSchema: INFOGRAPHIC_SCHEMA,
        maxOutputTokens: 8_192,
      })
      const spec = normalizeInfographicSpec(raw)
      if (!spec || isInfographicEmpty(spec)) {
        throw new UserFacingError(
          422,
          "There wasn't enough content for an infographic. Add more detail and try again. Your tokens were refunded.",
        )
      }
      result = {
        svg: renderInfographic(spec, { layout, theme }),
        title: spec.title,
        pointCount: spec.sections?.length ?? 0,
        spec,
        layout,
        theme,
      }
      historyOutput = spec.title
      metadata = { layout, theme, sections: spec.sections?.length ?? 0 }
    } else {
      const { style, size } = thumbnailOptions(options)
      const raw = await askModel({
        system: thumbnailSystem(style, size),
        prompt: `Topic or title:\n${text.slice(0, THUMBNAIL_PROMPT_CHARS)}`,
        jsonSchema: THUMBNAIL_SCHEMA,
        maxOutputTokens: 1_024,
      })
      const spec = normalizeThumbnailSpec(raw)
      if (!spec) throw new UserFacingError(502, "We couldn't design this thumbnail. Your tokens were refunded. Please try again.")
      const { width, height } = THUMBNAIL_SIZES[size]
      result = {
        svg: renderThumbnail(spec, { style, size }),
        title: spec.title,
        style,
        spec,
        size,
        width,
        height,
      }
      historyOutput = spec.title
      metadata = { style, size }
    }

    void recordToolUse({
      userId: user.id,
      tool,
      input: text,
      output: historyOutput,
      metadata,
      tokensUsed: cost,
    })

    return Response.json({ result, remainingImageTokens: newBalance, tokensUsed: cost })
  } catch (error) {
    await safeRefund(user.id, cost)
    if (error instanceof UserFacingError) return fail(error.status, error.message)
    console.error(`Generate-image (${tool}) error:`, error)
    return fail(502, "The generator is unavailable right now. Your tokens were refunded. Please try again.")
  }
}

async function askModel(o: {
  system: string
  prompt: string
  jsonSchema: Record<string, unknown>
  maxOutputTokens: number
}): Promise<Record<string, unknown>> {
  return generateJson(
    {
      system: o.system,
      prompt: o.prompt,
      jsonSchema: o.jsonSchema,
      temperature: 0.4,
      maxOutputTokens: o.maxOutputTokens,
    },
    AnyObject,
  )
}
