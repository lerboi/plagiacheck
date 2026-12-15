/**
 * Options shared by the Image to Text page and /api/image-to-text. Pure data,
 * safe to import on both sides.
 */

export const OCR_MODES = ["plain", "layout", "markdown"] as const
export type OcrMode = (typeof OCR_MODES)[number]

export const OCR_MODE_OPTIONS: { value: OcrMode; label: string; hint: string }[] = [
  { value: "plain", label: "Plain text", hint: "Clean paragraphs, line breaks inside paragraphs removed" },
  { value: "layout", label: "Keep layout", hint: "Keeps line breaks, indentation and columns as they appear" },
  { value: "markdown", label: "Markdown", hint: "Headings, lists and tables as Markdown" },
]

export function isOcrMode(v: unknown): v is OcrMode {
  return typeof v === "string" && (OCR_MODES as readonly string[]).includes(v)
}

/** Languages offered for "Translate to". The route only accepts these. */
export const OCR_LANGUAGES = [
  "Arabic",
  "Bengali",
  "Chinese (Simplified)",
  "Chinese (Traditional)",
  "Czech",
  "Dutch",
  "English",
  "Filipino",
  "French",
  "German",
  "Greek",
  "Hebrew",
  "Hindi",
  "Indonesian",
  "Italian",
  "Japanese",
  "Korean",
  "Malay",
  "Persian",
  "Polish",
  "Portuguese",
  "Romanian",
  "Russian",
  "Spanish",
  "Swahili",
  "Swedish",
  "Thai",
  "Turkish",
  "Ukrainian",
  "Urdu",
  "Vietnamese",
] as const

export function matchOcrLanguage(v: unknown): string | null {
  if (typeof v !== "string") return null
  const s = v.trim().toLowerCase()
  if (!s) return null
  return OCR_LANGUAGES.find((l) => l.toLowerCase() === s) ?? null
}

/** Marker the model uses for words it cannot read. */
export const ILLEGIBLE_MARK = "[illegible]"

/** Largest base64 payload the page sends per request (keeps bodies under hosting limits). */
export const OCR_MAX_BASE64_CHARS = 3_500_000
