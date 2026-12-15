---
name: plagiacheck-tool-audio-summarizer
description: How the Audio Summarizer works. The /audio-summarizer page (Record, Upload audio or video, or Paste transcript; transcription through the shared /api/transcribe pipeline with optional speaker labels), POST /api/voice-tools with tool "audio-summarize" (recording type, detail level, optional sections for action items and decisions, questions and topics, study notes with key terms and review questions), the checklist-style result exported as Markdown, and PlagiaAI's audio_summarize tool. Use when the user asks about summarizing lectures, meetings, interviews or podcasts, action items, study notes from recordings, or wants to change this tool or its prompt.
---

# Audio Summarizer

Summarizes a recording's transcript into structured notes. Transcription is the shared pipeline (see `plagiacheck-tool-speech-to-text`); the summary is one call to `/api/voice-tools`.

## Files

| File | Role |
|------|------|
| `app/audio-summarizer/page.tsx` | Page: input switch (Record / Upload audio or video / Paste transcript), editable transcript with `ImportTextButton` and `ResultActions`, options sidebar, summary view, `toMarkdown` export |
| `app/api/voice-tools/route.ts` | Shared with Voice to Essay; `audio-summarize` branch (`parseSummaryOptions`, `summarySystem`, `summarySchema`) |
| `components/voice/AudioSourcePanel.tsx` | Recording / upload and transcription (settings: spoken language, speaker labels) |

## API: `POST /api/voice-tools` (audio-summarize)

```
{ "text": "<transcript>", "tool": "audio-summarize",
  "options": { "contentType": "lecture", "detail": "standard",
               "sections": { "actions": true, "questions": true, "studyNotes": false } } }
```

- `text`: required, max 120,000 chars (about a 90-minute lecture).
- `contentType`: `auto` (default; the model decides) or `lecture`, `interview`, `meeting`, `podcast`, `speech`, `other`. The prompt tailors focus per type (concepts for lectures, decisions for meetings, Q&A for interviews).
- `detail`: `brief` (3-6 points, short summary), `standard` (default, 5-10), `detailed` (8-15); summary word budget scales with transcript length.
- `sections`: `actions` (action items + decisions, default on), `questions` (open questions + topics, default on), `studyNotes` (key terms + review questions, default off). Switched-off sections are returned empty even if the model filled them.

Response `{ result: { title, overview, contentType, keyPoints, detailedSummary, actionItems, decisions, questions, topics, keyTerms: { term, definition }[], reviewQuestions }, remainingTokens, tokensUsed }`. Lists are capped (25 key points, 30 action items, 25 key terms, 15 review questions, etc.). Errors as for Voice to Essay (401, 400, 500, 503, 402 `INSUFFICIENT_TOKENS`, 502 refunded). `generateJson`, temperature 0.3, same language as the transcript, never invents action items.

Cost: `ceil(chars / 6)` of the transcript, plus the transcription cost. History tool `audio-summarize`, output the overview, metadata `{ tool, ...options }`.

## Page behaviour

- Transcript fills in as parts finish and stays editable; minimum 30 words to summarise.
- Result: title, recording type label, overview, key points, action items as tickable checkboxes, decisions, questions, topics, key terms, review questions, detailed summary. `toMarkdown` builds the export (ticked items become `[x]`), shared via `ResultActions` (file name from the title).
- Accepts handoff (switches to Paste transcript).
- PlagiaAI: `audio_summarize` sends `{ text: transcript, tool }` without options (defaults apply).
