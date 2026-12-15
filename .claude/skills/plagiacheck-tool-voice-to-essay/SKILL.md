---
name: plagiacheck-tool-voice-to-essay
description: How Voice to Essay works. The /voice-to-essay page (Record, Upload audio, or Paste notes; recordings are transcribed through the shared /api/transcribe pipeline and appended to editable notes), POST /api/voice-tools with tool "voice-to-essay" (essay type, tone, length, level, section headings, optional essay question; never invents facts), the editable essay result, and PlagiaAI's voice_to_essay tool. Use when the user asks about dictating an essay, turning spoken notes or a voice memo into an essay, essay type / tone / length options, or wants to change this tool or its prompt.
---

# Voice to Essay

Spoken or pasted notes become a structured essay draft. Transcription is the shared pipeline (see `plagiacheck-tool-speech-to-text`); the essay step is one call to `/api/voice-tools`.

## Files

| File | Role |
|------|------|
| `app/voice-to-essay/page.tsx` | Page: input switch (Record / Upload audio / Paste notes), notes editor with `ImportTextButton`, essay options sidebar, essay result |
| `app/api/voice-tools/route.ts` | Shared with Audio Summarizer; `voice-to-essay` branch (`parseEssayOptions`, `essaySystem`, `essayWordTarget`) |
| `components/voice/AudioSourcePanel.tsx` | Recording / upload and transcription (settings: spoken language only) |
| `lib/voice/text-stats.ts` | `countWords` (page and route) |

## API: `POST /api/voice-tools` (voice-to-essay)

```
{ "text": "<notes or transcript>", "tool": "voice-to-essay",
  "options": { "essayType": "argumentative", "tone": "academic", "length": "medium",
               "level": "undergraduate", "headings": true, "prompt": "Should homework be banned?" } }
```

- `text`: required, max 50,000 chars.
- `essayType`: `auto` (default), `argumentative`, `expository`, `persuasive`, `compare`, `narrative`, `descriptive`, `reflective`, `report`.
- `tone`: `match` (default, keeps the speaker's formality), `academic`, `formal`, `neutral`, `conversational`.
- `length`: `match` (default, about 0.9 x input words, clamped 250-1,500), `short` (~350), `medium` (~700), `long` (~1,200).
- `level`: `auto`, `high-school`, `undergraduate`, `postgraduate`.
- `headings`: adds 2-5 `## ` section headings. `prompt`: optional essay question or brief (600 chars).
- `options` may be omitted (PlagiaAI sends only `text`).

Prompt rules: only ideas from the notes (no invented facts, quotes or sources; shorter rather than padded), intro / body / conclusion, fix speech-recognition errors and fillers, same language as the notes. `generateJson`, temperature 0.5.

Response `{ result: { essay, title, wordCount, paragraphCount }, remainingTokens, tokensUsed }`. Errors: 401, 400 (missing / invalid / too long), 500 AI not configured, 503 balance check failed, 402 `INSUFFICIENT_TOKENS`, 502 refunded.

Cost: `ceil(chars / 6)` of the notes, plus whatever the transcription cost. History tool `voice-to-essay`, metadata `{ tool, ...options }`.

## Page behaviour

- New transcripts are appended to the existing notes; re-transcribing the same recording replaces its earlier text. Notes stay editable.
- Minimum 15 words before writing; 50,000-char cap shown with how much to remove. Cost shown from `textTokenCost`.
- Result: editable title and essay body, word count, `ResultActions` (when the essay has `## ` headings it is exported as Markdown with the title as `# `, otherwise as plain text with the title as the .docx title; file name from the title).
- Accepts handoff (switches to Paste notes). Related tools: essay outliner, grammar checker, speech to text, paraphraser.
- PlagiaAI: `voice_to_essay` sends `{ text: transcript, tool }` without options.
