---
name: plagiacheck-tool-ai-detector
description: How the AI Detector works. The /ai-detector page, POST /api/ai-tools with tool "ai-detect" (handler lib/writing/server/detect.ts), the blended score (model sentence reading 65% plus stylometry patterns 35% from lib/writing/stylometry.ts), thresholds and verdicts in lib/writing/detector.ts, confidence and the short-text adjustment, the sentence heat map and signal list in components/writing/DetectorParts.tsx, and the printable PDF report. Use when the user asks about AI or GPT detection, the score, verdict thresholds, confidence, per-sentence scoring, writing-pattern signals, false positives, or wants to change the detector page, prompt or report.
---

# AI Detector

Estimates how likely a text is AI-written, sentence by sentence, with the evidence shown. The UI frames it as a signal, never proof.

## Files

| File | Role |
|------|------|
| `app/ai-detector/page.tsx` | Page (input pane, estimate pane, sentence breakdown, writing patterns) |
| `app/api/ai-tools/route.ts` | Shared writing route (auth, limits, tokens, refunds, history) |
| `lib/writing/server/detect.ts` | Handler: numbered sentences to the model, zod-validated scores |
| `lib/writing/detector.ts` | `AI_THRESHOLDS`, `bandFor`, `VERDICT_BY_BAND`, `BAND_LABEL`, weights, `blendDetection` |
| `lib/writing/stylometry.ts` | `analyzeStyle`: measurable pattern signals per document and per sentence |
| `lib/writing/sentences.ts` | `splitSentences`, `numberedSentences` (shared with grammar) |
| `components/writing/DetectorParts.tsx` | `ScoreSummary`, `SentenceBreakdown` (heat map), `SignalList`, `BandLegend`, `detectionReport` (text export), `DETECTOR_DISCLAIMER` |
| `lib/pdf-generator.ts` | `generateAIDetectorReport` (opens a print window; returns false if the popup is blocked) |

## API

`POST /api/ai-tools` with `{ "text": "...", "tool": "ai-detect" }`. No options.

Shared route behaviour (all five writing tools): Bearer JWT required (401 `UNAUTHORIZED`); `text` up to 50,000 chars (`MAX_INPUT_CHARS`, 400 `TOO_LONG`); 503 `AI_UNAVAILABLE` when the provider is not configured; 503 `TOKENS_UNAVAILABLE` when the balance RPC fails (nothing charged); 402 `INSUFFICIENT_TOKENS` with `tokensNeeded`; 502 `AI_FAILED` with `refunded` after any AI or validation failure. Cost: `ceil(text.length / 6)` text tokens. `maxDuration = 60`. History is written with `after()` once the response is sent.

Response `{ result: DetectionResult, remainingTokens, tokensUsed }`:

| Field | Meaning |
|-------|---------|
| `overallScore` | 0-100 after the short-text adjustment |
| `verdict` | Legacy strings `"Likely Human"` / `"Possibly AI"` / `"Likely AI"` (PlagiaAI shows these; keep them) |
| `confidence` | `low` / `medium` / `high` |
| `analysis` | Model notes plus reliability caveats and "Treat this as one signal, not proof." |
| `sentences[]` | `text, score, type ("human" \| "mixed" \| "ai"), start, end, modelScore, patternScore, flags[]` |
| `signals[]` | `id` (burstiness, phrases, transitions, repetition, vocabulary, punctuation), `label`, `display`, `score`, `weight`, `note` |
| `modelScore`, `patternScore`, `rawScore`, `wordCount`, `thresholds`, `weights` | The parts behind the number |

## How the score is built

1. `splitSentences` then `numberedSentences` ("[n] text"). The model returns `{ sentences: [{ i, score }], analysis }` (JSON schema + zod, temperature 0.1). If fewer than 60% of sentences get a score, validation fails, `generateJson` retries once, then the run fails and is refunded.
2. `blendDetection`: document model score = length-weighted mean of sentence scores. Overall raw = 0.65 model + 0.35 pattern (`MODEL_WEIGHT`, `PATTERN_WEIGHT`). Per sentence = 0.7 model + 0.3 pattern (`SENTENCE_MODEL_WEIGHT`).
3. Short text: below 150 words (`FULL_EVIDENCE_WORDS`) scores above 50 are pulled toward 50 (reliability floor 0.5). Low scores are never pushed up.
4. Confidence: low under 150 words or when model and patterns disagree by more than 40; medium under 350 words or disagreement over 25; otherwise high.
5. Bands from `AI_THRESHOLDS = { human: 30, ai: 70 }`: under 30 human, 30-69 mixed, 70+ AI. The page, heat map, FAQ and PDF report all use these.

History: preview `"<verdict>: <score>% AI (<confidence> confidence)"`, metadata `{ overallScore, confidence, sentences }`.

## UI

- Built on `components/writing/` (`useWritingTool`, `Pane`, `InputStats`, `RunButton`, `ToolNotice`, `useDraft`, `useRunShortcut` for Ctrl/Cmd+Enter) plus `ImportTextButton` and `useHandoff`.
- Client-side minimum of 30 words (shown as an input failure, no request); under 150 words a reliability hint.
- Results: score summary, sentence heat map with hover/click details, writing-pattern list with each signal's value and weight. A note appears if the text changed since the analysis.
- Exports: `ResultActions` with the `detectionReport` text (Word/.txt, no "Use in"), and a PDF button using `generateAIDetectorReport` (print-to-PDF window).

## Common edits

- Sensitivity: edit the prompt in `lib/writing/server/detect.ts` or the weights/thresholds in `lib/writing/detector.ts`. Change thresholds only there; everything else reads them.
- New pattern signal: add it in `lib/writing/stylometry.ts` (`SignalId`, weight, note); `SignalList` renders whatever comes back.
- Don't rename `overallScore`, `verdict` or `sentences[].text/score/type`: PlagiaAI and the PDF report read them.
