---
name: plagiacheck-tool-infographic-generator
description: How the Infographic Generator works. The /infographic-generator page, POST /api/generate-image with tool "infographic", the JSON spec the model returns (title, intro, stats, sections, conclusion), the three layouts (classic, cards, steps) and four themes (ocean, sunset, forest, midnight) rendered deterministically by renderInfographic in lib/svg-templates.ts, free in-browser editing, and PNG / SVG export. Use when the user asks about infographics, the spec schema, layouts, themes, editing sections or stats, or wants to change the infographic tool, its prompt or templates.
---

# Infographic Generator

Turns an article or notes into an editable infographic. The model extracts content as JSON; `lib/svg-templates.ts` draws it.

## Files

| File | Role |
|------|------|
| `app/infographic-generator/page.tsx` | Page: source text (import, handoff), layout picker with live thumbnails, theme, preview, content editor, export |
| `app/api/generate-image/route.ts` | Shared generator route; `tool: "infographic"` branch with `infographicSystem(layout)` and `INFOGRAPHIC_SCHEMA` |
| `lib/svg-templates.ts` | `InfographicSpec`, `INFOGRAPHIC_LIMITS`, `INFOGRAPHIC_LAYOUTS`, `INFOGRAPHIC_THEMES`, `normalizeInfographicSpec`, `isInfographicEmpty`, `renderInfographic` |
| `components/visual/` | `SvgPreview`, `ExportActions`, `VisualNotice`, `TokenCost` |
| `lib/visual/export.ts` | `svgDataUrl`, raster export helpers |

## API: `POST /api/generate-image` (infographic)

```
{ "text": "<source text>", "tool": "infographic",
  "options": { "layout": "cards", "theme": "forest" } }
```

- `text`: required, up to 10,000 chars (the page also requires at least 40).
- `layout`: `classic` (header band, stat cards, numbered sections; default), `cards` (stat tiles and a two-column card grid), `steps` (a vertical path for processes). The prompt asks for 3-5, 4-6 or 3-6 sections respectively.
- `theme`: `ocean` (default), `sunset`, `forest`, `midnight`.

Spec: `{ title, intro?, stats?: { value, label }[] (max 4), sections?: { heading, body }[] (max 6), conclusion? }`, with length caps in `INFOGRAPHIC_LIMITS`. The prompt says to use facts from the source only and return no stats when the text has no figures; same language as the source; no Markdown or emojis.

Response `{ result: { svg, title, pointCount, spec, layout, theme }, remainingImageTokens, tokensUsed }`. An empty spec returns 422 and refunds. Other errors and refunds are shared with the chart branch (see `plagiacheck-tool-chart-generator`).

Cost: `IMAGE_TOKEN_COST.infographic` = 2 image tokens. History tool `infographic`, metadata `{ layout, theme, sections }`.

## UI

- Layout cards preview each layout by rendering a built-in `SAMPLE` spec in the current theme.
- After generating, every field is editable (title, intro, stats, sections with reorder / add / remove, conclusion) and layout / theme can change; the SVG re-renders client-side with `renderInfographic`. Edits are free. "Undo edits" restores the generated spec.
- `ExportActions` for PNG / SVG / copy.

## Common edits

- Visual design: the layout renderers inside `renderInfographic` and the `INFOGRAPHIC_THEMES` palette table.
- New layout or theme: add it to `InfographicLayout` / `INFOGRAPHIC_LAYOUTS` or `InfographicTheme` / `INFOGRAPHIC_THEMES`, handle it in `renderInfographic`, and add layout guidance in `LAYOUT_GUIDANCE` in the route.
- All model text is escaped by the template layer; never render model-provided SVG.
