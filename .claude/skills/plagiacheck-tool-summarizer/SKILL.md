---
name: plagiacheck-tool-summarizer
description: How the Summarizer works. The /summarizer page, POST /api/ai-tools with tool "summarize" (handler lib/writing/server/summarize.ts), the five formats (paragraph, bullets, takeaways, notes, outline), the length slider as a percentage of the input with a word target and one automatic length-correction pass, the optional focus, and the Markdown result used for copy, .docx download and handoff. Use when the user asks about summarizing, TL;DR, study notes, outlines of a text, summary length, focus, or wants to change the summarizer page or prompt.
---

# Summarizer

Condenses text to a chosen share of its length in one of five formats.

## Files

| File | Role |
|------|------|
| `app/summarizer/page.tsx` | Page: format, length slider with live word target, focus with presets, input and result panes |
| `app/api/ai-tools/route.ts` | Shared writing route (auth, 50,000-char cap, tokens, refunds, history); see `plagiacheck-tool-ai-detector` for its error codes |
| `lib/writing/server/summarize.ts` | Handler: per-format instructions and JSON schemas, shaping into Markdown, length correction |
| `lib/writing/types.ts` | `SUMMARY_FORMATS`, `SummaryResult`, `SummarySection` |
| `lib/writing/text-stats.ts` | `countWords`, reading time helpers |
| `components/writing/LabeledSlider.tsx` | Length slider |

## API

```
POST /api/ai-tools
{ "text": "...", "tool": "summarize",
  "options": { "format": "notes", "length": 25, "focus": "methods" } }
```

| Option | Values | Default |
|--------|--------|---------|
| `format` | `paragraph`, `bullets`, `takeaways` (TL;DR + takeaways), `notes` (sections + key terms), `outline` (numbered sections with sub-points) | `paragraph` |
| `length` | 5-100, percent of the input's words | 50 (the page slider is 5-90, default 25) |
| `focus` | Up to 120 chars; if the text says little about it, the summary says so | none |

Target words = `max(min(12, inputWords), round(inputWords * length / 100))`. If the first draft lands under 0.6x or over 1.5x the target (targets of 30+ words), one correction run is made and the closer draft kept; a failed correction keeps the first draft.

Response `{ result, remainingTokens, tokensUsed }`, `result`:

| Field | Notes |
|-------|-------|
| `format` | |
| `summary` | Paragraph text, or the TL;DR for takeaways (legacy, PlagiaAI reads it) |
| `bulletPoints` | Bullets or takeaways (legacy, PlagiaAI reads it) |
| `tldr?`, `sections?` (`{ heading, items: { text, sub[] }[] }`), `keyTerms?` | Format-specific |
| `markdown` | The whole summary as light Markdown, used for copy, download and handoff |
| `wordCount`, `targetWords`, `inputWords`, `lengthPercent`, `focus?` | For the stats line |

Cost: `ceil(text.length / 6)` regardless of summary length. History metadata `{ format, length, targetWords, words, focus }`.

## UI

- Format via `Segmented` with a hint line, length slider showing "N% of the text, about W words", focus input with presets (main argument, methods, findings, key terms, dates and events, causes and effects).
- Result renders per format, with a stats line (words vs target, share of the original) and `ResultActions` in Markdown mode (.docx keeps headings and lists).
- Import file, draft persistence, handoff and Ctrl/Cmd+Enter as on the other writing tools.
- PlagiaAI's `summarize` tool only offers `paragraph` / `bullets` and maps `length_percent` to `length`.

## Common edits

- Format wording, bullet ranges and schemas are in `SPECS` in `summarize.ts`; Markdown shaping is in `shape()`.
- New format: add to `SUMMARY_FORMATS`, a `SPECS` entry, a `shape()` case, and `FORMATS` plus a renderer in the page.
