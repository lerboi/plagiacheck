---
name: plagiacheck-tool-grammar-checker
description: How the Grammar Checker works. The /grammar-checker page, POST /api/ai-tools with tool "grammar" (handler lib/writing/server/grammar.ts), US / UK English, writing goals (general, academic, business, casual), the optional style and clarity suggestions, server-side issue location with verified offsets (lib/writing/grammar.ts), issue categories and severities, the writing score, and the editable underlined editor with Accept, Ignore, Accept all and Undo. Use when the user asks about grammar or spell checking, issue highlighting, offsets, categories (grammar, spelling, punctuation, style, clarity), severities (error, warning, suggestion), the score, the PDF report, or wants to change the grammar checker.
---

# Grammar Checker

Finds grammar, spelling and punctuation problems (plus optional style and clarity suggestions), underlines them in an editable text and applies fixes one click at a time.

## Files

| File | Role |
|------|------|
| `app/grammar-checker/page.tsx` | Page: settings, editor, issue list, Accept all / Undo, Changes view, report |
| `app/api/ai-tools/route.ts` | Shared writing route (auth, 50,000-char cap, tokens, refunds, history); see `plagiacheck-tool-ai-detector` for its error codes |
| `lib/writing/server/grammar.ts` | Handler: prompt, batched model calls, filtering |
| `lib/writing/grammar.ts` | `GRAMMAR_CATEGORIES`, `GRAMMAR_SEVERITIES`, `locateIssues`, `applyIssues`, `shiftIssue`, `remapIssues`, `writingScore` |
| `lib/writing/sentences.ts` | Sentence split and numbering |
| `components/writing/GrammarEditor.tsx` | Textarea over an underline backdrop; caret in a flagged span opens an Accept/Ignore card. `CATEGORY_STYLE`, `SEVERITY_LABEL`, `IssueCardBody` |
| `lib/pdf-generator.ts` | `generateGrammarReport` (print window) |

## API

```
POST /api/ai-tools
{ "text": "...", "tool": "grammar",
  "options": { "variant": "uk", "goal": "academic", "style": true } }
```

| Option | Values | Default |
|--------|--------|---------|
| `variant` | `us`, `uk` (spelling and punctuation conventions) | `us` |
| `goal` | `general`, `academic` (also flags contractions, vague words, unsupported absolutes), `business`, `casual` (only clear mistakes) | `general` |
| `style` | `false` drops style and clarity issues | `true` |

Response `{ result, remainingTokens, tokensUsed }`, `result = { correctedText, issues, variant, goal, style, score, wordCount }`.

`issues[]` (`GrammarIssue`), in document order with verified offsets:
`id, start, end, original (exactly text.slice(start, end)), replacement, category ("grammar" | "spelling" | "punctuation" | "style" | "clarity"), severity ("error" | "warning" | "suggestion"), message`, plus legacy `type` (= severity), `text`, `startIndex`, `endIndex` kept for PlagiaAI and the PDF report.

`correctedText` is the input with every issue applied. `score` = `writingScore(words, issues)`: 100 minus severity-weighted issues (error 3, warning 1.5, suggestion 0.5) per 100 words, times 4, clamped to 0-100.

Cost: `ceil(text.length / 6)`; accepting, ignoring and editing are free. History metadata `{ variant, goal, style, issues }`.

## How issues are found

1. Sentences are numbered and packed into batches of about 12,000 chars; batches run in parallel, four at a time (models skip issues near the end of long inputs).
2. The model returns `{ sentence, text, replacement, category, severity, message }` per issue; malformed entries are dropped individually.
3. `locateIssues` finds each `text` inside the named sentence (after earlier issues there), else the nearest occurrence anywhere, comparing case- and quote-insensitively without changing offsets, and drops overlaps. Model offsets are never trusted.

## UI

- Settings: English (US/UK), Goal (`Segmented` with hints), style toggle.
- `GrammarEditor` stays editable after a check. `remapIssues` shifts open issues as the user types; an issue whose text was changed becomes `stale` and is dropped rather than applied in the wrong place.
- Issue list beside the editor, Accept / Ignore per issue, Accept all (applies to the current text), Undo (last 30 states), live score, Edit / Changes view (`DiffView` against the checked text), `ResultActions`, PDF report button.
- If the text changes while a check is running, the result is discarded with a toast.
- Import file, draft persistence, handoff and Ctrl/Cmd+Enter as on the other writing tools.

## Common edits

- New category or severity: extend the constants in `lib/writing/grammar.ts` (the JSON schema enums read them), `SEVERITY_WEIGHT`, and `CATEGORY_STYLE` / `SEVERITY_LABEL` in `GrammarEditor.tsx`.
- Goal rules and the prompt are in `lib/writing/server/grammar.ts` (`VARIANT_RULE`, `GOAL_RULE`, `systemPrompt`).
