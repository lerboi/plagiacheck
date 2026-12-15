---
name: plagiacheck-tool-plagiarism-checker
description: How the Plagiacheck plagiarism checker works end-to-end — the /plagiarism-checker page, the SSE /api/check-plagiarism route, the web search + n-gram comparison engine in lib/plagiarism, the SSRF-safe page fetcher, the AI-estimate fallback, the report component and token deduction. Use whenever the user asks about the plagiarism checker, `/api/check-plagiarism`, similarity scores, sources, the streaming progress, report export, or plagiarism detection accuracy.
---

# Plagiarism Checker

Lives at `/plagiarism-checker` (the home page `/` hosts PlagiaAI, which can also run this tool through `lib/plagia-ai/dispatcher.ts`).

## How a check works

1. **Sentences.** `splitSentences` (`lib/plagiarism/analysis.ts`) uses `Intl.Segmenter` plus newline splits. Each sentence is flagged `quoted` (>60% inside quotation marks) and `inReferences` (after a References / Works Cited / Bibliography heading in the back 60% of the text). Both are excluded by default.
2. **Probes.** `selectProbes` picks distinctive sentences spread evenly through the text: 4 / 8 / 14 for the `quick` / `standard` / `deep` depth.
3. **Web search.** `webPlagiarismCheck` (`lib/plagiarism/web-check.ts`) sends probes in batches of 4 to `ai.search()` (Gemini with Google Search grounding). The model answers each probe `P<n>: MATCH | PARAPHRASE | NONE`, and grounding supports map each verdict to source URLs.
4. **Fetch.** The top pages (5 / 9 / 14 by depth) are fetched with `safeFetchText` (`lib/server/safe-fetch.ts`): http(s) on ports 80/443 only, DNS-resolved addresses must all be public, every redirect re-checked, size and time capped. Never replace it with a plain `fetch` of a user- or model-supplied URL.
5. **Compare.** Every sentence (not just probes) is compared with every fetched page using 5-word shingles (`matchSentences`): overlap ≥ 0.8 is `exact`, ≥ 0.35 is `partial`. Paraphrase verdicts that have a fetched source but no n-gram overlap count at half weight.
6. **Report.** `buildReport` merges adjacent matched sentences into spans and returns `plagiarismPercentage`, `matches[]` (text, startIndex, endIndex, similarity, kind, source, reason), `sources[]` (with whole-number `percent` of the text), and `totals` (`exactPercent`, `paraphrasePercent`).

If every search fails (no grounding access on the key, quota, etc.) the route falls back to `aiEstimateCheck`: Gemini flags passages it recognises as well-known published text. The result has `method: "ai-estimate"`, the UI labels it as an estimate, and **the tokens are refunded**.

## API: `POST /api/check-plagiarism`

- Auth: Bearer JWT via `getUserFromRequest`.
- Body (zod): `{ text: string (≤ 50,000 chars, ≥ 15 words), options?: { excludeQuotes?, excludeReferences?, depth?: "quick" | "standard" | "deep" } }`.
- Cost: `calculateTextTokenCost(text)` (ceil(len/6)), deducted with `deductTextTokens` before the stream starts. 402 when insufficient, 503 if the AI provider is not configured.
- Response: `text/event-stream`. Progress events `{ progress, message }`, then a final `{ progress: 100, message, result, remainingTokens, tokensUsed }`, or `{ progress: 100, error }` (tokens refunded).
- `maxDuration = 60`.
- History: `recordToolUse` with tool `"plagiarism"` and metadata (percentage, match count, top sources, method).
- PlagiaAI reads `result.plagiarismPercentage` and `result.matches[].text/similarity`; keep those fields.

## UI

- `app/plagiarism-checker/content.tsx`: editor with Import file (PDF, DOCX, RTF, HTML, TXT via `lib/files/extract-text.ts`), depth control, the two ignore toggles, token cost on the run button, Ctrl+Enter, staged progress, handoff from other tools (`useHandoff`), How it works, related tools, FAQ.
- `components/plagiarism/PlagiarismReport.tsx`: score ring and verdict (≥ 40 high, ≥ 15 some), method badge and stats, highlighted document with a colour per source, a selected-match panel ("Rewrite in my words" hands the passage to `/paraphraser`; "Cite this source" opens `/citation-generator?q=<url>`), sources list, flagged passages, and a Report menu (.docx via `blocksToDocx`, or a print view for Save as PDF).

## Environment

- `GEMINI_API_KEY` (required). Google Search grounding may need billing enabled on the key.
- `GEMINI_SEARCH_MODEL` (optional) overrides the model used for grounded search.

## Testing tip

Live search can't run without a real key. To test the UI, intercept `/api/check-plagiarism` in Playwright and return an SSE body built from `buildReport` on sample text and sample sources.
