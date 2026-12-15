---
name: plagiacheck-tokens
description: The Plagiacheck token system. Text tokens vs image tokens, every cost formula (ceil(chars/6) for writing, minimums for study tools, per-second pricing for transcription in lib/voice/cost.ts, fixed IMAGE_TOKEN_COST for image tools), which tools are free, the deduct-then-refund pattern and its error codes in lib/server-tokens.ts, the Zustand display mirror in lib/store.ts (syncWordBalance / syncImageBalance, decrementWords, TOKENS_CHANGED_EVENT, persisted guest tokens), and PlagiaAI cost confirmation. Use when the user asks about tokens, prices per run, deduction, refunds, 402 errors, the token badge, the 1,000 free tokens, or wants to add or change a token-gated tool.
---

# Plagiacheck Tokens

Two currencies, both deducted atomically on the server before work starts and refunded on failure. The client only mirrors balances for display.

## Currencies

| Currency | Balance read from | Spent by |
|----------|-------------------|----------|
| **Text tokens** | `user_profiles.tokens` (new rows default to 1,000) | Writing tools, AI study tools, voice tools, plagiarism checker |
| **Image tokens** | `PurchasedToken.imageTokens` (image packages) | Image to Text, Chart, Infographic, Thumbnail |

They are not interchangeable. Purchases and top-ups are in `plagiacheck-payments`.

## Costs

| Tool(s) | Cost | Where |
|---------|------|-------|
| Plagiarism checker, AI detector, humanizer, paraphraser, summarizer, grammar | `ceil(chars / 6)` of the input | `calculateTextTokenCost` in `lib/server-tokens.ts` |
| Flashcards / Quiz / Essay outliner / Concept explainer | `max(STUDY_MIN_TOKENS[tool], ceil(chars / 6))`, minimums 30 / 30 / 20 / 20 | `lib/study/config.ts` (`studyTokenCost` for pages) |
| Transcription (`/api/transcribe`) | `max(5, ceil(seconds / 2))` per audio part; long recordings are billed per part | `lib/voice/cost.ts` (`transcriptionTokenCost`, `transcriptionCostForParts`) |
| Voice to Essay, Audio Summarizer, Speech to Text cleanup | `ceil(chars / 6)` of the transcript or notes | routes use `calculateTextTokenCost`; pages use `textTokenCost` from `lib/voice/cost.ts` |
| Image to Text | 1 image token per image or PDF page (refunded for blank images) | `IMAGE_TOKEN_COST.imageToText` |
| Chart / Infographic / Thumbnail | 2 image tokens | `IMAGE_TOKEN_COST` |
| Word counter, text to speech, citation generator, GPA calculator, all 7 Convert & PDF tools | Free | `isFree` in `lib/tools-catalog.ts` |
| PlagiaAI chat turns | Free; only the tools it runs are charged | `lib/plagia-ai/config.ts` |

Client-side estimates (`estimateTokens` in `lib/writing/text-stats.ts`, `textTokenCost`, `studyTokenCost`, `components/all-tools/ToolDirectory.tsx` `IMAGE_COST`) mirror the server for display only. Change both sides together.

## Server helpers (`lib/server-tokens.ts`)

- `deductTextTokens(userId, amount)` / `deductImageTokens(...)`: atomic RPC (`decrement_user_tokens` / `decrement_image_tokens`). Return the new balance, **`null` when the balance is insufficient (or amount <= 0)**, and **throw** when the RPC itself fails.
- `refundTextTokens` / `refundImageTokens`: return `true` on success, `false` (logged) on failure. Never throw.

## Route pattern

```ts
const cost = calculateTextTokenCost(text)          // or a fixed IMAGE_TOKEN_COST entry
let balance: number | null
try {
  balance = await deductTextTokens(user.id, cost)
} catch {
  return error(503, "Could not check your balance. Nothing was charged.")
}
if (balance === null) return error(402, "Not enough tokens", { code: "INSUFFICIENT_TOKENS", tokensNeeded: cost })

try {
  const result = await doWork()
  // recordToolUse(...) best-effort
  return Response.json({ result, remainingTokens: balance, tokensUsed: cost })
} catch {
  await refundTextTokens(user.id, cost)             // on every failure path after deduction
  return error(502, "... Your tokens were refunded.")
}
```

Validate input and check `ai.isConfigured()` before deducting. Codes in use: 402 `INSUFFICIENT_TOKENS` (text) or `INSUFFICIENT_IMAGE_TOKENS` (image); RPC failure is 503 on text routes and 402 `TOKEN_CHECK_FAILED` on image routes. Text routes return `remainingTokens`; image routes return `remainingImageTokens`. Where a route refunds part of a run (blank image, no speech) it returns the post-refund balance and `tokensUsed: 0`.

## Client store (`lib/store.ts`)

```ts
const {
  remainingWords, remainingImageTokens,   // display mirrors
  guestTokens,                            // 200, signed-out display only
  fetchRemainingWords(userId), fetchImageTokens(userId),
  syncWordBalance(remaining?),            // set from the API response; refetch when null/undefined
  syncImageBalance(remaining?),
  decrementWords(), decrementImageTokens(), // refetch from Supabase (names are historical)
  setRemainingWords, setRemainingImageTokens, clearTokens,
} = useTokenStore()
```

- After a run, pages call `syncWordBalance(data.remainingTokens)` or `syncImageBalance(data.remainingImageTokens)`; after a 402 they call it with no value to refetch. Writing pages do this inside `useWritingTool`, image pages via `useImageAccount`, voice pages directly. The study runner and PlagiaAI call `decrementWords()` / `decrementImageTokens()` (refetch).
- Every update dispatches `TOKENS_CHANGED_EVENT` (`plagiacheck:tokens-changed`), which the nav listens to.
- Only `guestTokens` is persisted (`localStorage` key `token-storage`, version 1). Real balances are always refetched, which avoids hydration mismatches.
- `getAuthHeader()` returns `{ Authorization: "Bearer <access token>" }` for fetches.

Guests cannot call any paid route (401). The 200 guest tokens are a display nudge only.

## PlagiaAI cost confirmation

`estimateToolCost` in `lib/plagia-ai/config.ts` (chars / 6, `studyTokenCost` for study tools, 1 or 2 for image tools): image tools always need confirmation; text tools only above `TEXT_TOKEN_CONFIRM_THRESHOLD` (50). The server emits a `tool_call` with `pendingConfirm` instead of running the tool until the user confirms. "Don't ask again" stores a `localStorage` flag sent as `skipCostConfirm: true`; the `alwaysConfirmImageSpend` preference keeps image confirmations even then.

## Adding a token-gated tool

1. Pick the currency. Text: `calculateTextTokenCost` (plus a minimum if the output is expensive for short input). Image: add a key to `IMAGE_TOKEN_COST` and the `IMAGE_COST` display mirror.
2. Follow the route pattern above exactly, including refunds on every failure branch (parse failures, empty output, timeouts).
3. Return the balance field and call the matching `sync*Balance` on the page.
4. Show the price before the run with the client mirror of the formula.
