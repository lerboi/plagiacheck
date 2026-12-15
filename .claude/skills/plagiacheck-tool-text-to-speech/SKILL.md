---
name: plagiacheck-tool-text-to-speech
description: How Text to Speech works. The free /text-to-speech page reads text aloud with the browser's SpeechSynthesis voices (no API route, no tokens, no sign-in), with a read-along view that highlights the current sentence and word, voice filtering by language and gender, speed and pitch, file import, keyboard shortcuts, and the chunked speech engine in lib/voice/use-speech.ts and lib/voice/tts.ts that avoids browser cut-offs. Use when the user asks about reading text aloud, voices, speed or pitch, the read-along highlight, long text being cut off, or wants to change this tool.
---

# Text to Speech

Free and fully in the browser (`isFree`, `localOnly`). Text never leaves the device. There is no audio download: browser voices cannot be recorded to a file.

## Files

| File | Role |
|------|------|
| `app/text-to-speech/page.tsx` | Page: Edit / Read along views, `ImportTextButton` (Word, PDF, text), voice picker with language and gender filters, speed, pitch, voice preview, progress and time left. Prefs in `localStorage` `plagiacheck:text-to-speech:prefs` (voice, rate, pitch, language, gender) |
| `lib/voice/use-speech.ts` | `useSpeechVoices()` (support check, voice list once loaded), `createSpeechEngine` / `useSpeech` (play, pause, stop, next, prev, playFrom, preview) |
| `lib/voice/tts.ts` | `sentencesForSpeech`, `maxPieceChars(rate)` (90-240 chars), `piecesForSentence` (split at clause breaks, then spaces), `voiceGender` (name heuristics), `primaryLanguage`, `languageName`, `pickDefaultVoice` (saved voice, then browser language) |
| `lib/voice/text-stats.ts` | `splitSentences` (Intl.Segmenter based) |

## How the engine works

- Speaks one short piece at a time, so Chrome's online voices (which stop after about 15 s) and long texts are never cut off.
- Changing voice, rate or pitch restarts from the current word, so changes apply immediately.
- Pause cancels speech and remembers the position (native pause is unreliable across browsers). An 8 s watchdog reports an error when speech never starts ("pick another voice"); the current utterance is held in a variable so it is not garbage collected mid-speech (which drops its events).
- Word highlighting uses `boundary` events where the voice provides them; otherwise only the sentence is highlighted.

## UI

- Read-along view: sentences clickable to start from there; current sentence scrolled into view. Shortcuts: Space play / pause, Left / Right previous / next sentence, Escape stop.
- Rate 0.5-2, pitch 0.5-1.5 (clamped when loading prefs). Time left estimated at 14.5 chars per second divided by rate.
- States for unsupported browsers and for browsers with no voices installed.
- Accepts handoff from other tools. Related tools: speech to text, word counter, grammar checker, summarizer.

## Gotchas

- Voice lists differ by OS and browser and load asynchronously (`voiceschanged`); always wait for `ready`.
- Some voices are network voices and need a connection.
