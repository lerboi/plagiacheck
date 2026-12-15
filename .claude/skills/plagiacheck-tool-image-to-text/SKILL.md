---
name: plagiacheck-tool-image-to-text
description: How Image to Text (OCR) works. The /image-to-text page (batch photos, screenshots, HEIC and scanned PDF pages, page ranges, stop and resume), browser-side image shrinking in lib/visual/prepare-image.ts, POST /api/image-to-text (Gemini vision via lib/ai media parts, output modes plain / layout / markdown, optional translation, byte sniffing, [illegible] markers), one image token per image or PDF page with refunds for failures and blank images. Use when the user asks about OCR, extracting text from images or scanned PDFs, handwriting, translation of extracted text, the output modes, image upload limits, image-token cost, or wants to change the image-to-text tool or its prompt.
---

# Image to Text (OCR)

Reads text from photos, screenshots and scanned PDF pages, in one of three output formats, with optional translation. Costs one image token per image or page.

## Files

| File | Role |
|------|------|
| `app/image-to-text/page.tsx` | Page: queue of files, per-PDF page ranges and passwords, run / stop / resume, per-file results with edit and translation views |
| `app/api/image-to-text/route.ts` | One image per request: validate, sniff type, deduct, `generateJson` with a media part, refund on failure or no text |
| `lib/visual/ocr-options.ts` | Shared by page and route: `OCR_MODES` and labels, `OCR_LANGUAGES` (31 accepted translation targets), `matchOcrLanguage`, `ILLEGIBLE_MARK` (`[illegible]`), `OCR_MAX_BASE64_CHARS` (3,500,000) |
| `lib/visual/prepare-image.ts` | `prepareImageForOcr(file)`: decode (HEIC via heic2any), cap the long side at 3072 px, re-encode to stay under the body limit; `canvasToOcrImage` for rendered PDF pages; `imageThumbnail`. Also used by PlagiaAI chat attachments |
| `lib/visual/api.ts` | `postVisual()`: POST with the Bearer header, maps errors to `signin` / `tokens` / `input` / `retry` |
| `lib/visual/use-image-account.ts` | Session + image-token balance (`balanceKnown` avoids flashing 0) |
| `components/visual/` | `UploadDropzone`, `MarkdownPreview`, `VisualNotice`, `TokenCost` |
| `lib/files/pdf.ts` | Opens PDFs and renders chosen pages to canvas in the browser (`parsePageRange`) |

## API: `POST /api/image-to-text`

Body: `{ imageBase64, mimeType?, mode?: "plain" | "layout" | "markdown", translateTo? }`.

- `imageBase64`: raw base64 or a data URL. Max about 8 MB decoded (413). The type is sniffed from the bytes, `mimeType` is ignored: PNG, JPEG, WebP, HEIC/HEIF accepted; GIF, PDF and anything else get 415 (PDF pages must be sent as images; the page does that).
- `mode`: `plain` (joined paragraphs), `layout` (line breaks, indentation, aligned columns; the default), `markdown` (headings, lists, pipe tables).
- `translateTo`: one of `OCR_LANGUAGES` by name (case-insensitive), else 400. Translation is included in the same token.

Response `{ result, remainingImageTokens, tokensUsed }`:

| Field | Notes |
|-------|-------|
| `extractedText` | Transcription; unreadable words are `[illegible]`, never guessed |
| `noText` | True when the image has no readable text; the token is refunded and `tokensUsed` is 0 |
| `textType` | `printed` / `handwritten` / `mixed` / `screenshot` |
| `wordCount`, `illegibleCount`, `mode` | |
| `confidence` | Legacy (`high` / `medium` / `low`), derived from the share of `[illegible]` markers, not self-graded |
| `language?`, `translation?`, `translatedTo?` | When detected / requested |

Errors: 401 sign in; 400 bad body or language; 413 too large; 415 type; 500 AI not configured; 402 `INSUFFICIENT_IMAGE_TOKENS`, or 402 `TOKEN_CHECK_FAILED` when the balance RPC fails (nothing charged); 502 AI failure and 500 unexpected error, both refunded. `maxDuration = 60`.

Cost: `IMAGE_TOKEN_COST.imageToText` = 1 image token per request. History tool `image-to-text`, input recorded as `[image, <mime>, <KB> KB, <mode>, to <language>]` (never the image), output the translation or text.

## UI

- Drop, browse or paste up to 20 files: images up to 40 MB, PDFs up to 100 MB. Each PDF gets a page-range box (max 50 pages per run) and a password prompt if locked; pages render at 2200 px on the long side. If a PDF already has a text layer, the page suggests the free PDF to Word.
- Settings: output format (`Segmented`) and Translate to.
- Pages are sent one request at a time with `TokenCost` shown up front. Stop halts the queue; resuming skips pages already read, so nothing is charged twice. Out of tokens or signed out halts the run.
- Results per file: editable text, Original / Translation toggle, Markdown preview in markdown mode, page headings for multi-page PDFs, illegible count, `ResultActions` (copy, .docx, .txt, Use in).
- Balance updates from `remainingImageTokens` via `syncImageBalance`.

## PlagiaAI

`image_to_text` runs on an image attached in chat. The browser shrinks it with `prepareImageForOcr` before sending, and the attachment is carried for two more turns (for a "yes" or the image-token confirmation) until OCR has run.

## Environment

`GEMINI_API_KEY` (required). `GEMINI_VISION_MODEL` optionally overrides the model used for any call with media parts; otherwise `GEMINI_MODEL` (or the adapter default) is used. See `plagiacheck-env`.

## Common edits

- Prompt and mode rules: `MODE_RULES` and `systemPrompt` in the route. Options and languages: `lib/visual/ocr-options.ts` (the route only accepts what is listed there).
- Never trust `mimeType` from the client; extend `sniffMime` for a new format.
