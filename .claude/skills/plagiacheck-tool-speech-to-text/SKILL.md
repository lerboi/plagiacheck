---
name: plagiacheck-tool-speech-to-text
description: How Speech to Text works, plus the shared transcription pipeline used by all voice tools. The /speech-to-text page (record or upload audio / video up to 90 minutes, language, translation, speaker labels, free live preview, timestamped editable transcript, .srt export, Clean up / Format), browser-side audio prep in lib/voice (decode to 16 kHz mono WAV, split at pauses into ~110 s parts), POST /api/transcribe (Gemini audio via lib/ai, per-second pricing, no-speech refunds, multi-part history rows), POST /api/speech-to-text (tidy-up), and components/voice (AudioSourcePanel, TranscriptEditor). Use when the user asks about transcription, recording, microphone issues, uploading audio or video, speaker labels, subtitles, transcript cleanup, voice token costs, or wants to change any voice transcription code.
---

# Speech to Text (and the shared transcription pipeline)

Recording and transcription are server-side AI, not the browser speech API. The browser only records, decodes and splits audio, and (optionally) shows a free rough live preview. Voice to Essay and Audio Summarizer reuse the same pipeline through `AudioSourcePanel`.

## Files

| File | Role |
|------|------|
| `app/speech-to-text/page.tsx` | Page: source switch (Record / Upload audio or video), settings sidebar, transcript (timestamped segments or plain), tidy-up, exports. Prefs in `localStorage` `plagiacheck:speech-to-text:prefs` |
| `components/voice/AudioSourcePanel.tsx` | Record or pick a file, prepare it, transcribe part by part with progress, cancel / resume, retries, sign-in and token prompts, silent and over-length warnings, recording download, "Use the preview text instead (free)" |
| `components/voice/TranscriptEditor.tsx` | Editable segments with timestamps; click a time to seek; highlights the segment being played |
| `components/voice/AudioDropzone.tsx`, `controls.tsx` | File drop zone; `Switch`, `RangeField`, `LanguageSelect`, `OptionSelect`, `ApiErrorNotice`, `CostNote`, `AutoTextarea` |
| `lib/voice/use-recorder.ts` | MediaRecorder hook (permissions, insecure-context / unsupported detection, pause, 90 min cap) |
| `lib/voice/audio-prep.ts` | `prepareAudio(blob)`: decode audio or a video's audio track via `OfflineAudioContext` at 16 kHz, mono, plan parts, encode each part as WAV on demand. Limits: 500 MB source, 4 h decodable, 90 min transcribed (`truncated` flag), `silent` detection |
| `lib/voice/chunks.ts` | `planParts`: ~110 s parts (max 125 s, about 4 MB of WAV), split at the quietest moment within 6 s of the target, tiny tail folded in |
| `lib/voice/wav.ts` | WAV encode / parse, mixdown, resample |
| `lib/voice/transcribe-client.ts` | `transcribePart`: builds the form, one retry for temporary failures, validates the reply |
| `lib/voice/transcript.ts` | Segment cleanup, `segmentsToText` (optional timestamps), `buildSrt`, clock formatting |
| `lib/voice/use-live-preview.ts` | Free live preview with the browser's `SpeechRecognition` (Chrome, Edge, Safari) while recording |
| `lib/voice/languages.ts` | 29 languages plus `auto`; `speechTagFor` maps a code to a browser speech tag |
| `lib/voice/api.ts` | `postTool` / `postForm` with Bearer auth; `ToolApiError` kinds `auth`, `tokens`, `busy`, `invalid`, `network`, `aborted` |
| `lib/voice/cost.ts` | `transcriptionTokenCost`, `transcriptionCostForParts`, `textTokenCost` |
| `lib/voice/use-session-user.ts` | Current Supabase user for the voice pages |
| `app/api/transcribe/route.ts` | Transcribes one part |
| `app/api/speech-to-text/route.ts` | Tidies a finished transcript |

## API: `POST /api/transcribe` (multipart form, one part per request)

Fields: `audio` (file, max 4 MB, 413 otherwise), `durationSec`, `language` (`auto` or a code), `translateTo` (optional code), `speakers` (`"1"` to label speakers), `chunkIndex` / `chunkCount` (max 60 parts), `context` (end of the previous part's transcript, last 600 chars), `runId` (groups parts in history).

- Formats WAV, WebM, OGG, MP3, M4A / MP4, AAC, FLAC; the type is sniffed from the bytes (415 if unreadable). For WAV the duration is read from the header; for compressed audio the claimed duration is floored by size. Max 5 minutes per request, min 0.2 s.
- Cost: `max(5, ceil(seconds / 2))` text tokens per part (about 30 per minute). 503 if the balance check fails, 402 `INSUFFICIENT_TOKENS` with `tokensNeeded`.
- Asks Gemini (audio media part, so `GEMINI_VISION_MODEL` applies) for JSON segments `{ start "M:SS", speaker, text }` with verbatim transcription rules; if the JSON is unusable, one plain-text attempt is parsed into paragraphs. Default temperature on purpose (lower temperatures make audio models loop). 502 and refund on failure.
- No speech: refund and `{ text: "", segments: [], noSpeech: true, tokensUsed: 0 }`.
- Success: `{ text, segments: [{ start, speaker?, text }], durationSec, remainingTokens, tokensUsed }`, starts in seconds from the start of the part (the client offsets them).
- History: tool `speech-to-text`, one row per part with metadata `{ source: "audio", part, parts, runId?, durationSec, language, translateTo?, speakers }`. `/history` folds parts of one run into a single card. Transcriptions started from Voice to Essay or Audio Summarizer are logged the same way.

## API: `POST /api/speech-to-text` (tidy-up)

Body `{ transcript, action: "clean" | "format" }` (max 50,000 chars). `clean` removes fillers and false starts, fixes misheard words, punctuation and paragraphs; `format` only adds punctuation, capitalization and paragraph breaks. Both keep the language, speaker labels and timestamps. Cost `ceil(chars / 6)`; response `{ result: { cleanedText, changes }, remainingTokens, tokensUsed }`; 502 with refund on failure. History tool `speech-to-text`, metadata `{ action }`.

## Page behaviour

- Sidebar: spoken language, transcript language ("Same as spoken" or translate), "Label speakers", "Live preview" (record mode only, browser-dependent, free). Settings apply to the next run.
- Long audio is transcribed part by part; the transcript fills in as parts finish. Cancel keeps what is done; "Resume from part N" continues with the same `runId`. Re-running the same source with new settings restarts.
- Transcript view: segments with timestamps (toggle), editable; or plain text when the free preview was used. Exports: `ResultActions` (copy, .docx / .txt, send to other tools) with or without timestamps, and `.srt` subtitles.
- Tidy-up: Clean up or Format, shown with its token cost, result in its own panel with `ResultActions`.

## Gotchas

- The browser must allow microphone access on HTTPS (or localhost); `useRecorder` reports `insecure` / `unsupported`.
- Long uploads are decoded fully in memory; very long or large videos fail early with a friendly `AudioPrepError`.
- The page's hint for "Format" says it also adds paragraphs and headings, while the route only adds punctuation, capitalization and paragraphs.
