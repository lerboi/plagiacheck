---
name: plagiacheck-overview
description: High-level map of the Plagiacheck codebase and an index of every other plagiacheck-* skill. Covers the 28 tools in 5 categories (Writing, Study, Convert & PDF, Image & Visual, Voice & Audio), PlagiaAI (the chat on the home page that runs tools), the API routes, lib/ai, tokens, history and payments at a glance. Use this first whenever someone asks how the site works, where a feature lives, what tools exist, how something connects end-to-end, or before modifying any tool, page, API route, or shared infrastructure. Trigger on questions like "how does X work", "where is Y", "what tools do we have", "which API does Z call", "show me the architecture", or any open-ended ask about the project.
---

# Plagiacheck Overview

Starting point for any question about the codebase. Get oriented here, then read the specific skill.

## What Plagiacheck is

A Next.js 15 (App Router) writing and study tools SaaS at `https://www.plagiacheck.online/`. **28 tools in 5 categories**, listed once in `lib/tools-catalog.ts`. Paid AI tools spend one of two token currencies (text tokens, image tokens) topped up via Stripe; 11 tools are free (the converters and calculators run entirely in the browser). The home page `/` is **PlagiaAI**, a chat that picks and runs tools for the user.

**Stack:** Next.js 15 / React 19 / TypeScript / Tailwind / shadcn-ui / Supabase (auth + Postgres) / Stripe / Google Gemini via `lib/ai` / Zustand / Framer Motion.

## Request flow for a paid tool

1. User signs in with Supabase (`/signin`); new profiles start with 1,000 text tokens.
2. The tool page (`app/<slug>/page.tsx`, client) sends `Authorization: Bearer <access token>` to its API route.
3. The route validates input, authenticates with `getUserFromRequest` (`lib/server-auth.ts`), checks `ai.isConfigured()`, deducts tokens atomically (`lib/server-tokens.ts`), calls Gemini through `lib/ai`, refunds on any failure, logs to `tool_history` (`lib/server-history.ts`) and returns the result with the new balance.
4. The page updates the Zustand mirror (`lib/store.ts`) with the returned balance. The server is authoritative.
5. Payments: Stripe Checkout, then the Stripe webhook updates Supabase (see `plagiacheck-payments`).

## Tools and where they are documented

| Category | Tools | Cost | Skill |
|----------|-------|------|-------|
| Writing (7) | Plagiarism Checker, AI Detector, AI Humanizer, Paraphraser, Summarizer, Grammar Checker, Word Counter (free) | text tokens | one `plagiacheck-tool-*` skill each |
| Study (6) | Flashcards, Quiz Generator, Essay Outliner, Concept Explainer, Citation Generator (free), GPA Calculator (free) | text tokens with minimums | `plagiacheck-tools-study` |
| Convert & PDF (7) | Image Converter, PDF to Word, Word to PDF, PDF to Image, Image to PDF, Merge PDF, Split PDF | free, browser only | `plagiacheck-tools-convert` |
| Image & Visual (4) | Image to Text, Infographic, Thumbnail, Chart Generator | image tokens (1 or 2) | one `plagiacheck-tool-*` skill each |
| Voice & Audio (4) | Speech to Text, Text to Speech (free), Voice to Essay, Audio Summarizer | text tokens (transcription by audio length) | one `plagiacheck-tool-*` skill each |

Shared tool-page building blocks, the catalog flags and the "add a new tool" recipe: `plagiacheck-tool-kit`.

## API routes

| Route | Used by |
|-------|---------|
| `POST /api/ai-tools` | AI detector, humanizer, paraphraser, summarizer, grammar (handlers in `lib/writing/server/`) |
| `POST /api/check-plagiarism` | Plagiarism checker (SSE progress, web search via `ai.search()`, `lib/plagiarism/`) |
| `POST /api/study-tools` | Flashcards, quiz, outline, explain (`lib/study/`) |
| `GET/POST /api/citation-lookup` | Citation generator metadata lookup (free, rate-limited, SSRF-safe fetch) |
| `POST /api/image-to-text` | OCR |
| `POST /api/generate-image` | Chart, infographic, thumbnail (JSON spec, SVG drawn by `lib/svg-templates.ts`) |
| `POST /api/transcribe`, `/api/voice-tools`, `/api/speech-to-text` | Voice tools (see the voice skills) |
| `POST /api/plagia-ai` | PlagiaAI chat (SSE) |
| `GET /api/billing-data`, `POST /api/billing-portal` | `/billing` |
| Payment routes | Restricted; see below and `plagiacheck-payments` |

## Shared infrastructure

- `lib/ai`: provider-neutral `ai` object (`generate` with optional media parts, JSON mode and schema, thinking level; `generateWithTools`; `search` with Google Search grounding), `generateJson` (zod-validated, one retry, throws `AiOutputError`), `parseJsonLoose`. Only `lib/ai/gemini.ts` touches the SDK. Models are configured by env (`plagiacheck-env`).
- `lib/server/safe-fetch.ts`: SSRF-safe page fetching for server routes (wraps `lib/citations/safe-fetch.ts`: public IPs only, pinned DNS, redirects re-checked, size and time caps).
- `lib/handoff.ts` + `hooks/use-handoff.ts`: send text from one tool to another.
- `middleware.ts`: CORS for `/api/*` (see `ALLOWED_ORIGIN`), skips the Stripe webhook.
- SEO: per-tool `layout.tsx` via `lib/tool-metadata.ts`, `app/sitemap.ts` from the catalog.

## PlagiaAI (home page)

- UI: `components/plagia-ai/PlagiaAiApp.tsx` on `/` (`/plagia-ai` redirects). Conversations persist in the Supabase table `plagia_ai_conversations` (`lib/plagia-ai/storage.ts`); preferences in `user_profiles.plagia_ai_preferences` (`lib/plagia-ai/preferences.ts`).
- Server: `app/api/plagia-ai/route.ts` holds the system prompt, calls `ai.generateWithTools` (up to 5 tool rounds), and streams SSE events `delta`, `tool_call`, `tool_progress`, `tool_result`, `suggestions`, `error`, `done`. Chat turns are free.
- Tools: the 16 catalog tools flagged `runsInChat` (the six AI writing tools, the four AI study tools, the four image tools, Voice to Essay and Audio Summarizer). Definitions in `lib/plagia-ai/tools.ts` (`AI_TOOLS`), names in `types.ts`, and `dispatcher.ts` runs them server-side by calling the real tool routes with the user's bearer token, so normal token deduction, refunds and history apply. At most 2 retries per tool per turn.
- Free tools (text to speech, word counter, citation generator, GPA calculator, the seven converters) are not callable: the system prompt lists them as Markdown links the model points to instead.
- Cost confirmation (`lib/plagia-ai/config.ts`): image tools always, text tools above 50 estimated tokens (study tools estimated with `studyTokenCost`); the server returns `pendingConfirm` instead of running.
- Results: tool cards in `PlagiaAiApp`; study results render as Markdown via `components/plagia-ai/StudyResult.tsx` with links that open them in the full tool (details in `plagiacheck-tools-study`). Fallback follow-up chips come from `lib/plagia-ai/followups.ts`.
- Image attachments are shrunk in the browser (`prepareImageForOcr`) and carried for two turns until OCR runs.

## Cross-cutting skills

- `plagiacheck-tool-kit`: catalog, tool page skeleton, tool-kit components, handoff, adding a tool
- `plagiacheck-tokens`: currencies, all costs, deduct and refund pattern, client store
- `plagiacheck-history`: `tool_history`, `recordToolUse`, `/history`
- `plagiacheck-database`: tables, RPCs, the two Supabase client configurations
- `plagiacheck-auth`: Supabase auth on client and server, auth pages
- `plagiacheck-payments`: Stripe flows, webhook, restricted files
- `plagiacheck-components`: nav and mega-menu, header, footer, component folders, design system
- `plagiacheck-pages-non-tool`: home, `/all-tools`, pricing, billing, history, auth pages, legal, 404, sitemap
- `plagiacheck-env`: every environment variable

## Restricted areas (DO NOT MODIFY)

These payment / redirect routes are off-limits. If a task seems to require touching them, stop and confirm with the user first.

- `app/api/paymentstuff/*`
- `app/api/Redirect/*`
- `app/api/webhook/*`
- `app/api/discounts/*`
- The **Stripe session creation logic** inside `app/api/create-checkout-session/route.ts` and `app/api/create-custom-checkout-session/route.ts` (the surrounding pricing UI is fair game; the Stripe call is not)

The pricing tiers and Stripe price IDs in `app/pricing/page.tsx` are also locked. The visual presentation of pricing can be redesigned; the plans, prices, and `priceId` strings cannot.
