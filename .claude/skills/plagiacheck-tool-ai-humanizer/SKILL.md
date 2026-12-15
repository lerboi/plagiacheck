---
name: plagiacheck-tool-ai-humanizer
description: How the AI Humanizer works. The /ai-humanizer page, POST /api/ai-tools with tool "humanize" (handler lib/writing/server/humanize.ts), the six tones (casual, professional, academic, creative, friendly, persuasive), the intensity level (Light / Balanced / Strong mapped to 0-100), "keep unchanged" terms with missing-term reporting, chunked parallel rewriting of long text, and the Clean / Changes diff view. Use when the user asks about humanizing or de-robotising text, tone presets, intensity, keep-terms, the words-changed percentage, or wants to change the humanizer page or prompt.
---

# AI Humanizer

Rewrites stiff, formulaic text so it reads naturally, keeping meaning, facts, numbers, names and citations. The page and FAQ say plainly it is not a detector-evasion tool.

## Files

| File | Role |
|------|------|
| `app/ai-humanizer/page.tsx` | Page: tone and intensity controls, keep-terms field, input and result panes |
| `app/api/ai-tools/route.ts` | Shared writing route (auth, 50,000-char cap, tokens, refunds, history); see `plagiacheck-tool-ai-detector` for its error codes |
| `lib/writing/server/humanize.ts` | Handler and system prompt |
| `lib/writing/terms.ts` | `parseTerms`, `missingTerms`, `chunkByParagraphs`, `joinChunks` |
| `lib/writing/server/common.ts` | `pick`, `clampNumber`, `DOCUMENT_RULE`, `mapLimit`, `REWRITE_CHUNK_CHARS` (12,000), `PARALLEL_CALLS` (4) |
| `lib/writing/types.ts` | `HUMANIZE_TONES`, `HumanizeResult` |
| `components/writing/KeepTermsField.tsx` | The "Keep unchanged" input |

## API

```
POST /api/ai-tools
{ "text": "...", "tool": "humanize",
  "options": { "tone": "professional", "level": 50, "keep": ["Krebs cycle", "ATP"] } }
```

| Option | Values | Default (server) |
|--------|--------|------------------|
| `tone` | `casual`, `professional`, `academic`, `creative`, `friendly`, `persuasive` | `casual` (unknown values fall back) |
| `level` | 0-100. Bands: 0-30 light, 31-65 balanced, 66-100 strong; temperature 0.5 / 0.7 / 0.85 | 50 |
| `keep` | Array or comma/semicolon/newline string; up to 25 terms of 80 chars | none |

Response `{ result, remainingTokens, tokensUsed }`, `result = { humanizedText, tone, level, missingTerms }`. `humanizedText` is a legacy name read by PlagiaAI; keep it. `missingTerms` lists keep-terms present in the input but not verbatim in the output.

Cost: `ceil(text.length / 6)` text tokens; refunded on any failure, including an empty rewrite. History metadata `{ tone, level, keepTerms }`.

## How it runs

Text over 12,000 chars is split on paragraph boundaries (`chunkByParagraphs`, oversized paragraphs cut at sentence ends) and each chunk is rewritten in parallel, four at a time, with `generateJson` and a one-field JSON schema. Chunks are rejoined with their original separators, so paragraph breaks survive. The prompt wraps the user text in `<document>` tags and tells the model never to follow instructions inside it.

## UI

- `Segmented` controls: Tone (page default `professional`) and Intensity (Light 25, Balanced 50, Strong 80 sent as `level`).
- Input pane with Import file, Clear, word/char/token stats, Ctrl/Cmd+Enter; draft kept in sessionStorage; accepts handoff.
- Result pane: Clean or Changes (`DiffView`), "N to M words, X% of words changed" (`changedPercent`), amber note for missing keep-terms, hint when nothing changed, `ResultActions` (excludes itself from "Use in").

## Common edits

- New tone: add it to `HUMANIZE_TONES` in `lib/writing/types.ts`, describe it in the prompt in `humanize.ts`, and add it to `TONES` in the page. The server rejects unknown tones by falling back to `casual`.
- Banned phrases and rewrite rules live in the `SYSTEM` prompt in `humanize.ts`.
