---
name: plagiacheck-tool-chart-generator
description: How the Chart Generator works. The /chart-generator page (Describe it with AI, or free Paste data from a spreadsheet or CSV), POST /api/generate-image with tool "chart", the JSON chart spec the model returns (never SVG), deterministic SVG rendering in lib/svg-templates.ts (bar, line, pie, flowchart, mindmap, timeline, comparison), themes and palettes, the editable data grid in lib/visual/chart-grid.ts, and PNG / SVG export. Use when the user asks about charts, diagrams, flowcharts, mind maps, timelines, comparison tables, chart palettes, editing chart data, pasting spreadsheet data, or wants to change the chart tool, its prompt, spec schema or SVG templates.
---

# Chart Generator

Turns a description into a chart spec with AI (2 image tokens), or charts pasted data for free; either way the SVG is drawn deterministically and stays editable in the browser.

## Files

| File | Role |
|------|------|
| `app/chart-generator/page.tsx` | Page: Describe / Paste data modes, type picker, examples, preview, data grid, style controls, export |
| `app/api/generate-image/route.ts` | Shared route for chart, infographic and thumbnail. `tool: "chart"` branch: prompt, JSON schema, `normalizeChartSpec`, render |
| `lib/svg-templates.ts` | `CHART_TYPES`, `DATA_CHART_TYPES`, `CHART_LIMITS`, `CHART_PALETTES`, `normalizeChartSpec`, `isChartSpecEmpty`, `buildChartSvg`, plus shared text measuring/wrapping and XML escaping |
| `lib/visual/chart-grid.ts` | Spec to editable grid and back (`specToDraft`, `draftToSpec`, `gridShape`, `switchDataType`), paste parsing (`parseDelimited`, `tableToDraft`), `gridToCsv`, `SAMPLE_TABLE` |
| `components/visual/GridEditor.tsx` | Spreadsheet-style editor for the grid |
| `components/visual/ExportActions.tsx`, `SvgPreview.tsx`, `VisualNotice.tsx` | Export menu, preview, notices and `TokenCost` |
| `lib/visual/api.ts`, `use-image-account.ts` | `postVisual` and the image-token balance |

## API: `POST /api/generate-image` (chart)

```
{ "text": "Quarterly revenue ...", "tool": "chart",
  "options": { "chartType": "bar", "theme": "light", "palette": "vivid" } }
```

- `text`: required, up to 10,000 chars.
- `chartType`: one of `bar`, `line`, `pie`, `flowchart`, `mindmap`, `timeline`, `comparison`; anything else (for example `"auto-detect"`) lets the model pick.
- `theme`: `light` (default) or `dark`. `palette`: `vivid` (default), `muted`, `accessible` (color-blind safe), `mono`.

Response `{ result: { svg, chartType, title, description, spec, theme, palette }, remainingImageTokens, tokensUsed }`. The `spec` is returned so the page can edit and re-render without another paid run.

Spec fields by type: bar / line / pie use `categories` + `series: { name, values[] }[]` (+ `xLabel`, `yLabel`); flowchart `nodes`; mindmap `center` + `branches`; timeline `events: { date, label }[]`; comparison `items` + `rows: { attribute, values[] }[]`. Limits (`CHART_LIMITS`): categories bar 40 / line 60 / pie 12, 6 series, 12 nodes, 10 branches, 12 events, 5 items, 12 rows.

The prompt forbids invented numbers. If the normalized spec is empty the route returns 422 with a message (different wording when a bar/line/pie was requested and there were no numbers) and refunds.

Shared route errors (all three generators): 401; 400 invalid tool, empty text or over 10,000 chars; 500 AI not configured; 402 `INSUFFICIENT_IMAGE_TOKENS` or `TOKEN_CHECK_FAILED`; 422 not enough content; 502 generator failure. Every failure after deduction refunds. `maxDuration = 60`, temperature 0.4, `generateJson` with a loose zod object (the `normalize*` functions do the real cleaning).

Cost: `IMAGE_TOKEN_COST.chart` = 2 image tokens. History tool `chart`, output the title, metadata `{ chartType, requested }`.

## Security model

The model only ever returns JSON. `lib/svg-templates.ts` escapes every string (`escapeXml`) and builds the SVG itself, so model text can never inject markup. Keep it that way: never render model-provided SVG.

## UI

- **Describe it**: type picker ("Pick for me" or a type), example prompts, `TokenCost`, accepts handoff.
- **Paste data**: paste cells from Excel / Sheets, or open a .csv/.tsv/.txt file (up to 200,000 chars). First column is labels, other columns are series. Free, no request.
- After a result: the grid editor (title, labels, values, rows, series; bar / line / pie switch for data charts), theme, palette, "show values" toggle; the SVG re-renders client-side with `buildChartSvg` as you type. "Undo edits" restores the generated version. Download the data as CSV.
- `ExportActions`: PNG at 2x, PNG at 1x, SVG, copy image (PNG to clipboard where supported), copy SVG code.

## Adding a chart type

1. Add it to `CHART_TYPES` (and `DATA_CHART_TYPES` if numeric), the `ChartSpec` union, `normalizeChartSpec`, `isChartSpecEmpty` and a renderer called from `buildChartSvg` in `lib/svg-templates.ts`.
2. Describe its fields in `CHART_SYSTEM` and add them to `CHART_SCHEMA` in the route.
3. Add grid support in `lib/visual/chart-grid.ts` (`gridShape`, `specToDraft`, `draftToSpec`).
4. Add it to `TYPE_OPTIONS` and `TYPE_NAMES` in the page, and to the `generate_chart` enum in `lib/plagia-ai/tools.ts` if chat should offer it.
