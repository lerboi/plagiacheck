---
name: plagiacheck-history
description: How tool usage is logged in Plagiacheck. The tool_history Supabase table, the best-effort recordToolUse helper in lib/server-history.ts (service-role key with anon fallback, 600-char previews), the ToolHistoryTool union (writing, visual, voice and study tools), and the /history page (TOOL_META labels, tool filter, search, 20 per page, delete, grouping of multi-part transcription runs). Use when the user asks about tool history, the /history page, logging runs, preview length, history not saving, or wants to add a new tool to history.
---

# Plagiacheck History

Paid, server-side tool runs are logged to `tool_history` and shown on `/history`. Free browser-only tools (word counter, text to speech, citation generator, GPA calculator, all Convert & PDF tools) are never logged.

## Files

| File | Role |
|------|------|
| `lib/server-history.ts` | `recordToolUse()` and the `ToolHistoryTool` union |
| `app/history/page.tsx` | History dashboard: filter, search, pagination, delete |
| `tool_history` table | Storage (see `plagiacheck-database`) |

## `recordToolUse`

```ts
import { recordToolUse } from "@/lib/server-history"

await recordToolUse({
  userId: user.id,
  tool: "humanize",      // must be in ToolHistoryTool
  input: text,           // trimmed, cut to 600 chars + "…"
  output: resultText,    // optional; same truncation, null when missing
  metadata: { tone },    // jsonb, tool-specific
  tokensUsed: cost,
})
```

- **Never throws.** Errors are logged with `console.error`. A missing history row must never fail the user's request.
- **Key:** uses `SUPABASE_SERVICE_ROLE_KEY` (server-only) when set, otherwise the anon key. `tool_history` has RLS with no insert policy, so without the service-role key inserts are rejected and history silently stays empty. "History is not saving" almost always means this env var is missing.
- **How routes call it:** `/api/ai-tools` inside `after()`; `/api/generate-image` and `/api/image-to-text` with `void` (fire and forget); `/api/check-plagiarism`, `/api/study-tools`, `/api/voice-tools`, `/api/speech-to-text` and `/api/transcribe` with `await` (safe because it never throws; on serverless an awaited or `after()` write is the reliable option).

## `ToolHistoryTool`

`plagiarism`, `ai-detect`, `humanize`, `paraphrase`, `summarize`, `grammar`, `audio-summarize`, `voice-to-essay`, `speech-to-text`, `image-to-text`, `chart`, `infographic`, `thumbnail`, `flashcards`, `quiz`, `essay-outline`, `explain`.

Note the history names differ from route slugs in places (`ai-detect`, `quiz`, `essay-outline`, `explain`). Each per-tool skill lists its history name and metadata.

## Table columns

`id`, `user_id`, `tool`, `input_preview`, `output_preview` (nullable), `metadata` (jsonb), `tokens_used`, `created_at`.

## The /history page

- Signed-out visitors are redirected to `/signin?next=/history`.
- `TOOL_META` maps each history name to label, link, icon and colours; it also feeds the tool filter `<Select>`. Unknown names fall back to a generic entry.
- Search is debounced (300 ms) and runs server-side as `ilike` on both previews, with LIKE wildcards escaped and PostgREST `or()` delimiters neutralised.
- `PAGE_SIZE = 20`, newest first, exact count, `range()` fetches one extra row to know if there is a next page.
- Per-entry delete with an inline confirm (deletes by id and `user_id`).
- **Multi-part runs:** long recordings are transcribed in parts and each part is its own row sharing `metadata.runId` with `metadata.part` / `metadata.parts`. `groupRows` folds consecutive parts of the same run into one card (earliest part as preview, tokens summed, "parts shown / total"), and delete removes all its ids.
- Header has a "Browse tools" link to `/all-tools`; the empty state links to `/` (PlagiaAI).

## Adding a tool to history

1. Add its name to `ToolHistoryTool` in `lib/server-history.ts`.
2. Call `recordToolUse` after success in its route (never inside a try/catch that would fail the request).
3. Add an entry to `TOOL_META` in `app/history/page.tsx`.

Raising `PREVIEW_MAX` only affects new rows.
