import { z } from "zod"

import { ai, generateJson } from "@/lib/ai"
import { getUserFromRequest } from "@/lib/server-auth"
import { recordToolUse } from "@/lib/server-history"
import { IMAGE_TOKEN_COST, deductImageTokens, refundImageTokens } from "@/lib/server-tokens"
import { ILLEGIBLE_MARK, isOcrMode, matchOcrLanguage, type OcrMode } from "@/lib/visual/ocr-options"

/**
 * POST /api/image-to-text
 *
 * Body: { imageBase64, mimeType?, mode?: "plain" | "layout" | "markdown", translateTo? }
 * One image per request, 1 image token each. The page sends PDF pages one at
 * a time as images, so every page is billed like an image.
 *
 * The file type is read from the bytes, not trusted from `mimeType`, so a
 * HEIC photo is never mislabelled as PNG. Tokens are refunded on every
 * failure, and when the image turns out to contain no text.
 */

export const maxDuration = 60

// PlagiaAI forwards chat attachments of up to 8 MB, so keep accepting that.
const MAX_BASE64_CHARS = Math.floor(8 * 1024 * 1024 * 1.4)

type ImageMime = "image/png" | "image/jpeg" | "image/webp" | "image/heic" | "image/heif"
type Sniffed = ImageMime | "image/gif" | "application/pdf" | "unsupported"

function sniffMime(b: Uint8Array): Sniffed | null {
  if (b.length < 12) return null
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png"
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg"
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) return "image/gif"
  if (b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return "application/pdf"
  const ascii = (from: number, to: number) => String.fromCharCode(...b.slice(from, to))
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp"
  if (ascii(4, 8) === "ftyp") {
    const brand = ascii(8, 12)
    if (["heic", "heix", "hevc", "hevx", "heim", "heis"].includes(brand)) return "image/heic"
    if (["mif1", "msf1", "heif"].includes(brand)) return "image/heif"
    return "unsupported"
  }
  if (b[0] === 0x42 && b[1] === 0x4d) return "unsupported"
  return null
}

const MODE_RULES: Record<OcrMode, string> = {
  plain:
    "Return plain paragraphs. Join lines that belong to the same sentence or paragraph, and separate paragraphs with one blank line. Keep list items on their own lines. No Markdown.",
  layout:
    "Keep the original line breaks, blank lines, indentation and list markers. Line up table columns with spaces. No Markdown.",
  markdown:
    "Return GitHub-flavoured Markdown: # headings for titles, - or 1. for lists, **bold** only where the source is clearly bold, and tables as Markdown pipe tables with a header row. Do not wrap the output in code fences.",
}

function systemPrompt(mode: OcrMode, translateTo: string | null): string {
  return [
    "You transcribe text from images. Read every piece of visible text: printed pages, handwriting, screenshots, signs, receipts, forms and tables.",
    "",
    "Rules:",
    "- Transcribe exactly what is written. Do not summarise, correct, complete or comment on it.",
    "- Read top to bottom and left to right, and finish one column before starting the next.",
    `- If a word or passage cannot be read, write ${ILLEGIBLE_MARK} in its place. Never guess.`,
    '- If the image contains no readable text, set hasText to false and text to "".',
    `- Formatting: ${MODE_RULES[mode]}`,
    translateTo
      ? `- Also translate the transcribed text into ${translateTo} and put it in "translation", with the same formatting. Keep ${ILLEGIBLE_MARK} markers as they are. If the text is already in ${translateTo}, copy it unchanged.`
      : '- Leave "translation" empty.',
    '- "language" is the main language of the text, named in English.',
    "",
    "Return JSON only.",
  ].join("\n")
}

const OCR_JSON_SCHEMA = {
  type: "object",
  properties: {
    hasText: { type: "boolean", description: "False when there is no readable text in the image." },
    text: { type: "string", description: "The transcribed text, formatted as instructed." },
    translation: { type: "string", description: "The translation, only when one was requested." },
    language: { type: "string", description: "Main language of the text, in English, e.g. Spanish." },
    textType: { type: "string", enum: ["printed", "handwritten", "mixed", "screenshot"] },
  },
  required: ["hasText", "text", "textType"],
}

const OcrReply = z.object({
  hasText: z.boolean().catch(true),
  text: z.string(),
  translation: z.string().optional().catch(undefined),
  language: z.string().optional().catch(undefined),
  textType: z.enum(["printed", "handwritten", "mixed", "screenshot"]).catch("printed"),
})

// Older prompts returned a sentence instead of an empty string; treat those as "no text".
const NO_TEXT_RE = /^\s*(no (readable )?text (was )?(detected|found)( in (this|the) image)?\.?)\s*$/i

function countIllegible(text: string): number {
  return text.split(/\[illegible\]/i).length - 1
}

async function safeRefund(userId: string, amount: number): Promise<boolean> {
  try {
    return await refundImageTokens(userId, amount)
  } catch (error) {
    console.error("Image-to-text refund failed:", error)
    return false
  }
}

function fail(status: number, error: string, code?: string) {
  return Response.json(code ? { error, code } : { error }, { status })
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

  let base64 = typeof body.imageBase64 === "string" ? body.imageBase64.trim() : ""
  if (!base64) return fail(400, "No image provided.")
  if (base64.startsWith("data:")) {
    const comma = base64.indexOf(",")
    base64 = comma >= 0 ? base64.slice(comma + 1) : ""
  }
  if (/\s/.test(base64.slice(0, 200))) base64 = base64.replace(/\s+/g, "")
  if (!base64) return fail(400, "No image provided.")
  if (base64.length > MAX_BASE64_CHARS) {
    return fail(413, "This image is too large. Keep it under 8 MB, or resize it and try again.")
  }
  if (!/^[A-Za-z0-9+/_-]+={0,2}$/.test(base64.slice(0, 96).replace(/=+$/, "") || "x")) {
    return fail(400, "The image data is not valid base64.")
  }

  const sniffed = sniffMime(new Uint8Array(Buffer.from(base64.slice(0, 64), "base64")))
  if (sniffed === "image/gif") return fail(415, "GIF images aren't supported. Save it as PNG or JPG and try again.")
  if (sniffed === "application/pdf") {
    return fail(415, "Send PDF pages as images. The Image to Text page converts PDFs for you.")
  }
  if (!sniffed || sniffed === "unsupported") {
    return fail(415, "Unsupported file type. Use a PNG, JPG, WebP or HEIC image.")
  }
  const mimeType: ImageMime = sniffed

  const mode: OcrMode = isOcrMode(body.mode) ? body.mode : "layout"
  let translateTo: string | null = null
  if (body.translateTo != null && body.translateTo !== "") {
    translateTo = matchOcrLanguage(body.translateTo)
    if (!translateTo) return fail(400, "That translation language isn't supported.")
  }

  if (!ai.isConfigured()) return fail(500, "AI service not configured.")

  const cost = IMAGE_TOKEN_COST.imageToText
  let newBalance: number | null
  try {
    newBalance = await deductImageTokens(user.id, cost)
  } catch (error) {
    console.error("Image-to-text deduction failed:", error)
    return fail(402, "We couldn't check your image token balance. Nothing was charged. Please try again.", "TOKEN_CHECK_FAILED")
  }
  if (newBalance === null) {
    return fail(402, "You don't have enough image tokens for this.", "INSUFFICIENT_IMAGE_TOKENS")
  }

  try {
    let reply: z.infer<typeof OcrReply>
    try {
      reply = await generateJson(
        {
          system: systemPrompt(mode, translateTo),
          prompt: "Transcribe the text in this image.",
          media: [{ base64, mimeType }],
          temperature: 0.1,
          maxOutputTokens: translateTo ? 16_384 : 8_192,
          jsonSchema: OCR_JSON_SCHEMA,
        },
        OcrReply,
      )
    } catch (error) {
      console.error("Image-to-text AI error:", error)
      await safeRefund(user.id, cost)
      return fail(502, "We couldn't read this image right now. Your token was refunded. Please try again.")
    }

    const raw = reply.text.replace(/\r\n?/g, "\n").trim()
    const text = !reply.hasText || NO_TEXT_RE.test(raw) ? "" : raw
    const translation = translateTo && text ? (reply.translation ?? "").replace(/\r\n?/g, "\n").trim() : ""

    if (!text) {
      // Nothing to show, so don't charge for it.
      const refunded = await safeRefund(user.id, cost)
      return Response.json({
        result: {
          extractedText: "",
          noText: true,
          textType: reply.textType,
          wordCount: 0,
          illegibleCount: 0,
          mode,
        },
        remainingImageTokens: refunded ? newBalance + cost : newBalance,
        tokensUsed: refunded ? 0 : cost,
      })
    }

    const wordCount = text.split(/\s+/).filter(Boolean).length
    const illegibleCount = countIllegible(text)
    // Kept for older callers. Derived from how much the reader marked as
    // unreadable, not from the model grading itself.
    const ratio = illegibleCount / Math.max(1, wordCount)
    const confidence = illegibleCount === 0 ? "high" : ratio < 0.03 ? "medium" : "low"

    const result: Record<string, unknown> = {
      extractedText: text,
      noText: false,
      textType: reply.textType,
      wordCount,
      illegibleCount,
      confidence,
      mode,
    }
    const language = reply.language?.trim().slice(0, 40)
    if (language) result.language = language
    if (translateTo && translation) {
      result.translation = translation
      result.translatedTo = translateTo
    }

    void recordToolUse({
      userId: user.id,
      tool: "image-to-text",
      input: `[image, ${mimeType}, ${Math.round((base64.length * 0.75) / 1024)} KB, ${mode}${translateTo ? `, to ${translateTo}` : ""}]`,
      output: translation || text,
      metadata: { textType: reply.textType, mode, translateTo, illegibleCount, wordCount },
      tokensUsed: cost,
    })

    return Response.json({ result, remainingImageTokens: newBalance, tokensUsed: cost })
  } catch (error) {
    console.error("Image-to-text API error:", error)
    await safeRefund(user.id, cost)
    return fail(500, "Something went wrong reading this image. Your token was refunded.")
  }
}
