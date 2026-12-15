---
name: plagiacheck-tools-convert
description: How Plagiacheck's seven free Convert & PDF tools work (/image-converter, /pdf-to-word, /word-to-pdf, /pdf-to-image, /image-to-pdf, /merge-pdf, /split-pdf) and the shared browser-side file infrastructure in lib/files/ (pdf.ts, pdf-structure.ts, docx-build.ts, doc-model.ts, image.ts, extract-text.ts, download.ts, format.ts), lib/pdf-tools/, lib/word-to-pdf/ (with bundled DejaVu fonts in public/fonts), components/files/ and components/pdf-tools/. Everything runs in the browser: no API route, no tokens, no sign-in. Use when the user asks about converting images or PDFs, HEIC, ICO, PDF to Word or Word to PDF quality, merging or splitting PDFs, password-protected PDFs, page ranges, fonts or missing characters in generated PDFs, the "Import file" text extraction, .docx export, or wants to change any converter.
---

# Convert & PDF Tools

Seven tools in the `convert` catalog category. All are `isFree` and `localOnly`: files are read, converted and downloaded inside the browser. There are no API routes, no token checks and nothing in `tool_history`. Every page is a client component with a `layout.tsx` calling `toolMetadata`.

| Tool | Libraries | Key files |
|------|-----------|-----------|
| `/image-converter` | canvas, heic2any | `lib/files/image.ts` `convertImage` |
| `/pdf-to-word` | pdf.js, docx | `lib/files/pdf.ts`, `lib/files/pdf-structure.ts`, `lib/files/docx-build.ts` |
| `/word-to-pdf` | mammoth, pdf-lib + fontkit | `lib/word-to-pdf/*`, `public/fonts/DejaVu*.ttf` |
| `/pdf-to-image` | pdf.js | `lib/pdf-tools/raster.ts`, `components/pdf-tools/*` |
| `/image-to-pdf` | pdf-lib, heic2any | `lib/pdf-tools/prepare-image.ts`, `layout.ts`, `jpeg.ts`, `pdf-build.ts` |
| `/merge-pdf` | pdf-lib, pdf.js | `lib/pdf-tools/pdf-build.ts`, `sniff.ts`, `raster.ts` |
| `/split-pdf` | pdf-lib, pdf.js | `lib/pdf-tools/ranges.ts`, `pdf-build.ts`, `raster.ts` |

Heavy libraries are imported with `await import(...)` inside handlers so they only ship when used. Keep that pattern.

## Shared infrastructure: `lib/files/`

| File | What it gives you |
|------|-------------------|
| `pdf.ts` | Lazy pdf.js loader (worker served from our origin), `openPdf(data, password?)`, `PdfPasswordError`, `PdfReadError`, `renderPage`, `renderThumbnail`, `getPageContent` (positioned text + images), `pdfToPlainText`, `parsePageRange("1-3, 5", total)` |
| `pdf-structure.ts` | Pure layout heuristics: `pdfPagesToBlocks` turns positioned fragments into headings, paragraphs and lists; `blocksToPlainText` |
| `doc-model.ts` | Small shared block model (`heading`, `paragraph`, `list-item`, `table`, `image`, `page-break` with bold/italic/underline runs), `blocksFromMarkdown`, `inlineMarkdown` |
| `docx-build.ts` | `blocksToDocx`, `markdownToDocx` (the `docx` library). Used by PDF to Word, `ResultActions`, the plagiarism report and the quiz export (citations have their own `lib/citations/docx.ts`) |
| `image.ts` | `OUTPUT_FORMATS` (PNG, JPG, WebP, AVIF, BMP, ICO), `IMAGE_ACCEPT`, `isHeic`, `decodeImage` (browser decoders plus heic2any on demand), `canEncode`, `targetSize`, `drawToCanvas`, `convertImage`, `imageForPdf`; hand-written BMP and ICO encoders |
| `extract-text.ts` | `extractTextFromFile` for `ImportTextButton`: .txt/.md/.csv/.html/.rtf/.pdf/.docx, 40 MB cap, rejects scanned PDFs, password PDFs and old .doc with clear messages |
| `download.ts` | `downloadBlob`, `downloadText`, `zipFiles` (fflate, store-only), `copyToClipboard` |
| `format.ts` | `formatBytes`, `baseName`, `extensionOf`, `withExtension`, `uniqueNames`, `percentChange` |

Components: `components/files/FileDropzone.tsx` (drag, browse, optional paste, `matchesAccept`, privacy note), `PdfPasswordPrompt.tsx`, `BlocksPreview.tsx`. PDF page tools: `components/pdf-tools/` (`use-single-pdf` open/password phases, `usePageSelection` keeps the range box and thumbnail clicks in step, `useReorder` drag and keyboard reordering, `thumbs.ts` lazy cached thumbnail queue, `PdfThumb`, `FileBar`, `PageSelectionBar`, `ProgressPanel`, `InlineUnlock`).

`lib/pdf-tools/`: `pdf-build.ts` (`openForCopy`, `appendPages`, `appendPictureOfPage`, `appendImagePage`, `savePdf`), `raster.ts` (`pageToImage`, `pagePicture`), `ranges.ts` (`parseRangeGroups`, `planSplit`, `compressRanges`, `pagesFileName`), `layout.ts` (page geometry for Image to PDF), `jpeg.ts` (EXIF orientation and size without decoding), `prepare-image.ts`, `sniff.ts` (`looksEncrypted`). Pure modules have no DOM so they can be tested in Node.

## Per tool

**Image Converter.** Batch up to 100 files, 60 MB each. Inputs include HEIC/HEIF, AVIF, WebP, GIF (first frame), BMP, SVG, ICO (TIFF in Safari only). Options: target format, quality (lossy formats), resize (none / percent / fit within width and height), background fill for formats without alpha, ICO sizes (16, 32, 48, 256 by default). AVIF and WebP output are offered only when `canEncode` says the browser can write them. Results show before/after size; several files download as a zip. `?to=png` preselects the format.

**PDF to Word.** Up to 80 MB and 300 pages. Modes: Editable text (rebuilds headings, paragraphs, lists, bold/italic and embedded images into real Word text; optional page breaks) or Exact layout (each page as a picture, sized to the first page). Detects scanned PDFs and points to Image to Text. Password PDFs prompt for the password (used locally only).

**Word to PDF.** Accepts .docx, .txt and .md (old .doc is rejected with advice), 50 MB. `read-docx.ts` runs mammoth to HTML and plants invisible private-use markers carrying paragraph formatting that `docx-props.ts` read from the raw XML (alignment, indents, spacing, numbering, sizes, section and page setup); `html-to-model.ts` builds the layout model (`model.ts`); `images.ts` redraws GIF/BMP/WebP/TIFF/SVG to PNG and skips EMF/WMF; `layout.ts` `renderPdf` paginates with pdf-lib (keep-with-next, widow/orphan control, repeated table headers, split tall rows). `text-input.ts` handles .txt and .md. Settings (`PdfSettings`): page size letter / A4, margins normal / narrow, font sans (Helvetica) / serif (Times), page numbers; page size, font and margins are matched to the document when it says so. The result lists replaced characters and skipped pictures, and shows a preview.

**Fonts (Word to PDF).** `lib/word-to-pdf/fonts.ts`: text uses the standard PDF fonts first (no file size cost). Characters outside WinAnsi fall back per character to a Unicode font, then Symbol, then ZapfDingbats, then the nearest WinAnsi look-alike, then "?", and every substitution is reported. The Unicode fonts are DejaVu Sans and DejaVu Serif in `public/fonts/` (licence file alongside), fetched with `fetchFontLoader` only when the document needs them, and subset on embed. DejaVu is used because fontkit's subsetter drops glyphs from some fonts, Noto Sans included, which leaves gaps. If you swap fonts, test `embedFont(bytes, { subset: true })` and open the output in a second viewer first. Arabic, Hebrew, CJK and emoji are not supported.

**PDF to Image.** Up to 100 MB. PNG, JPG or WebP (WebP only if the browser can encode it), 72 / 150 / 300 DPI, pages capped at about 14 megapixels. Select pages by click, Shift+click or a range. One page downloads directly, several as a zip named `<file>-page-<n>.<ext>`. `?to=jpg` preselects the format.

**Image to PDF.** Up to 100 images, 60 MB each, drag or arrow-key reordering, sort by name, per-image rotate. Page size fit / A4 / Letter, orientation auto / portrait / landscape, margins none / small / large (geometry in `lib/pdf-tools/layout.ts`, shared by preview and output). JPG/PNG up to 3000 px are embedded untouched; others are re-encoded once and capped at 3000 px. EXIF orientation is applied. Output: one PDF, or one PDF per image (zipped).

**Merge PDF.** Up to 50 files, 100 MB each. Reorder by drag or arrows, sort by name, optional per-file page range. Pages are copied with pdf-lib (text stays selectable). Encrypted or edit-locked files are unlocked in place and their pages added as high-resolution pictures (`appendPictureOfPage`). Bookmarks and form fields are not carried over.

**Split PDF.** Up to 100 MB. Modes (`SplitMode`): `extract` (selected pages as one PDF), `single` (one PDF per page), `every` (every N pages), `ranges` ("1-3, 4-8, 9-" gives three files). Rotate or remove pages before saving. Protected PDFs fall back to pictures as in Merge. Several outputs download as a zip.

## Gotchas

- Never send these files to a server. "Files never leave your device" is a product promise repeated in every FAQ and in `FileDropzone`'s note.
- Pages that read `useSearchParams()` (image-converter, pdf-to-image) need `<Suspense>` in their `layout.tsx`.
- pdf.js and pdf-lib disagree on encrypted files: pdf.js opens them with the password, pdf-lib cannot copy their pages. That is why Merge and Split rasterize protected pages instead of failing.
- Image to Text (`/image-to-text`) is not a converter: it uses image tokens and the AI. PDF tools link to it for scanned documents, and it links back to PDF to Word when a PDF already has a text layer.
