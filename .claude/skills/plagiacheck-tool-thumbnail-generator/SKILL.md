---
name: plagiacheck-tool-thumbnail-generator
description: How the Thumbnail Generator works. The /thumbnail-generator page, POST /api/generate-image with tool "thumbnail", the JSON spec the model returns (title, subtitle, vibe label, palette), five styles (gradient, minimal, editorial, tech, playful) and four sizes (Blog/OG 1200x630, YouTube 1280x720, Square 1080x1080, Portrait 1080x1350) rendered by renderThumbnail in lib/svg-templates.ts, contrast-safe palettes, free editing, and PNG / JPG / SVG export. Use when the user asks about thumbnails, cover or OG images, YouTube or social sizes, styles, palette and contrast, or wants to change the thumbnail tool, its prompt or template.
---

# Thumbnail Generator

Designs a cover image from a topic or title. The model picks wording and colours as JSON; `renderThumbnail` draws the SVG.

## Files

| File | Role |
|------|------|
| `app/thumbnail-generator/page.tsx` | Page: topic input (500 chars), style cards with live previews, size, preview, text and colour editor, export |
| `app/api/generate-image/route.ts` | Shared generator route; `tool: "thumbnail"` branch with `thumbnailSystem(style, size)` and `THUMBNAIL_SCHEMA` |
| `lib/svg-templates.ts` | `ThumbnailSpec`, `THUMBNAIL_STYLES`, `THUMBNAIL_SIZES`, `normalizeThumbnailStyle`, `normalizeThumbnailSize`, `sanitizePalette`, `THUMBNAIL_DEFAULT_PALETTE`, `normalizeThumbnailSpec`, `renderThumbnail`, `contrastRatio` |
| `components/visual/ExportActions.tsx` | Here with `jpeg` enabled and `primaryScale={1}` (exact-size PNG) |

## API: `POST /api/generate-image` (thumbnail)

```
{ "text": "How to write a literature review", "tool": "thumbnail",
  "options": { "style": "editorial", "size": "youtube" } }
```

- `text`: required; only the first 1,500 chars are used (the page caps input at 500).
- `style`: `gradient` (default), `minimal`, `editorial`, `tech`, `playful`. Legacy names map over (`dark` / `neon` to tech, `fun` to playful, `magazine` / `serif` to editorial, anything else to gradient).
- `size`: `og` (1200x630, default), `youtube` (1280x720), `square` (1080x1080), `portrait` (1080x1350).

Spec: `{ title, subtitle?, vibe? (small kicker label), palette: { from, to, text, accent } }` as hex colours. The user's own title wording is kept. `sanitizePalette` fills missing colours from the default and the renderer adjusts the background when text contrast would be too low.

Response `{ result: { svg, title, style, spec, size, width, height }, remainingImageTokens, tokensUsed }`. A spec that cannot be normalized returns 502 and refunds. Other errors are shared with the chart branch (see `plagiacheck-tool-chart-generator`).

Cost: `IMAGE_TOKEN_COST.thumbnail` = 2 image tokens. History tool `thumbnail`, metadata `{ style, size }`.

## UI

- Style cards preview each style with a sample spec; size via `Segmented`.
- After generating, title, subtitle, label and all four colours are editable and style or size can change without paying again; the SVG re-renders client-side. "Undo edits" restores the generated spec.
- Export: PNG at actual size, JPG (filled with the palette's `from` colour; smaller for upload limits), SVG, copy image / SVG code.
- Accepts handoff (trimmed to 500 chars).

## Common edits

- New style: add to `ThumbnailStyle` / `THUMBNAIL_STYLES`, implement it in `renderThumbnail`, and add `STYLE_GUIDANCE` in the route.
- New size: add to `ThumbnailSize` / `THUMBNAIL_SIZES`; layouts adapt by orientation (landscape, square, portrait).
- All model text is escaped by the template layer; never render model-provided SVG.
