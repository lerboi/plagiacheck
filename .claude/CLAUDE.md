# CLAUDE.md

Guidance for Claude Code working on the **Plagiacheck** repo.

## How this file is organized

This file is the **front door**. It gives a fast mental model of the project and a directory of `plagiacheck-*` skills. Don't memorize details from here — when you need depth, **load the matching skill** and read it. The skills are the source of truth; this file is the index.

If you ever find yourself searching the codebase to answer a question that has an obvious skill match below, stop and read the skill first.

---

## What Plagiacheck is (one paragraph)

A Next.js 15 (App Router) writing and study tools SaaS at `https://www.plagiacheck.online/`. It bundles **28 tools in 5 categories** (Writing 7, Study 6, Convert & PDF 7, Image & Visual 4, Voice & Audio 4), all listed once in `lib/tools-catalog.ts`. The home page `/` is **PlagiaAI**, a chat that runs 16 of the paid tools for the user (those flagged `runsInChat`). Paid AI tools use a **two-currency token system** (text tokens + image tokens) topped up via Stripe; 11 tools are free, and the converters and calculators run entirely in the browser. Auth + DB are Supabase. AI is Google Gemini via `lib/ai` (provider-swappable). State is Zustand. UI is Tailwind + shadcn.

## Two-minute mental model

1. User signs in via Supabase (`/signin`). New profiles start with 1,000 text tokens.
2. User picks a tool from the nav mega-menu (`components/nav.tsx` + `components/ToolsMegaMenu.tsx`), `/all-tools`, or asks PlagiaAI on `/`. Everything that lists tools renders from `lib/tools-catalog.ts`. Pages live at `app/<slug>/page.tsx` with a `layout.tsx` for metadata.
3. A paid tool calls its API route (`app/api/.../route.ts`), which:
   - validates input and the Supabase JWT (Bearer header) via `lib/server-auth.ts`
   - atomically deducts tokens via Supabase RPCs (`lib/server-tokens.ts`)
   - calls Gemini through `lib/ai`
   - refunds tokens on failure, records the run in `tool_history` (`lib/server-history.ts`), returns the new balance
4. Free tools never touch the server (except the citation metadata lookup) and never need sign-in.
5. Token balances are mirrored client-side in a Zustand store (`lib/store.ts`) for display. Server is authoritative.
6. Payments flow Stripe Checkout → Stripe webhook → Supabase tables (`PurchasedToken`, `Package`, `user_profiles`, `Payment`).

## Commands

- `npm run dev` — Start development server
- `npm run build` — Production build
- `npm run lint` — Run ESLint
- `npm start` — Start production server

---

## Skill index — read these for details

When a user question or task lands, identify which slice of the system it touches and **load the matching skill via the Skill tool**. Most tasks are answered by one skill; cross-cutting work pulls in 2-4.

### Start here for any open-ended question

- **`plagiacheck-overview`** — high-level map, API routes, PlagiaAI, skill index. Load first when you don't know which specific skill applies, or when the user asks something broad like "how does this work".
- **`plagiacheck-tool-kit`** — the catalog and its flags, tool page skeleton, shared tool-kit components, handoff between tools, and the recipe for **adding a new tool**.

### Writing tools (text tokens; one skill per tool)

- `plagiacheck-tool-plagiarism-checker` — `/plagiarism-checker`, SSE streaming, web search + n-gram comparison, report
- `plagiacheck-tool-ai-detector` — `/ai-detector`, model reading + stylometry, sentence heat map, PDF report
- `plagiacheck-tool-ai-humanizer` — `/ai-humanizer`, 6 tones × intensity, keep-terms
- `plagiacheck-tool-paraphraser` — `/paraphraser`, 6 modes, length, selection rewrites, alternatives
- `plagiacheck-tool-summarizer` — `/summarizer`, 5 formats, length %, focus
- `plagiacheck-tool-grammar-checker` — `/grammar-checker`, located issues, editable underlined editor
- `plagiacheck-tool-word-counter` — `/word-counter`, **FREE**, browser only

### Study tools (one skill for all six)

- `plagiacheck-tools-study` — `/flashcards`, `/quiz-generator`, `/essay-outliner`, `/concept-explainer` (shared `/api/study-tools`, text tokens with minimums), `/citation-generator` (**FREE**, DOI / ISBN / URL lookup), `/gpa-calculator` (**FREE**, browser only)

### Convert & PDF tools (one skill for all seven, all **FREE**, browser only)

- `plagiacheck-tools-convert` — `/image-converter`, `/pdf-to-word`, `/word-to-pdf`, `/pdf-to-image`, `/image-to-pdf`, `/merge-pdf`, `/split-pdf`, shared `lib/files/` and `lib/pdf-tools/`

### Image & visual tools (image tokens; one skill per tool)

- `plagiacheck-tool-image-to-text` — `/image-to-text`, Gemini vision OCR, batches and scanned PDFs, 1 token per image or page
- `plagiacheck-tool-infographic-generator` — `/infographic-generator`, JSON spec → deterministic SVG via `lib/svg-templates.ts`, 3 layouts × 4 themes
- `plagiacheck-tool-thumbnail-generator` — `/thumbnail-generator`, JSON spec → SVG, 5 styles × 4 sizes
- `plagiacheck-tool-chart-generator` — `/chart-generator`, JSON spec → SVG (bar / line / pie / flowchart / mindmap / timeline / comparison), free paste-data mode

### Voice & audio tools (text tokens; one skill per tool)

- `plagiacheck-tool-speech-to-text` — `/speech-to-text`, plus the **shared transcription pipeline** (record or upload up to 90 min, browser splits audio into parts, `/api/transcribe` priced by audio length, `lib/voice/`, `components/voice/`), tidy-up, .srt export
- `plagiacheck-tool-text-to-speech` — `/text-to-speech`, **FREE**, browser SpeechSynthesis, read-along highlighting
- `plagiacheck-tool-voice-to-essay` — `/voice-to-essay`, record / upload / paste notes → essay via `/api/voice-tools`
- `plagiacheck-tool-audio-summarizer` — `/audio-summarizer`, record / upload / paste transcript → structured summary via `/api/voice-tools`

### Cross-cutting infrastructure skills

- `plagiacheck-database` — Supabase tables, RPCs, **two coexisting Supabase clients** (modern URL/ANON_KEY vs. legacy URL2/SUPABASE_KEY)
- `plagiacheck-auth` — Supabase auth client+server, sign-in/up/forgot/reset pages, guest tokens
- `plagiacheck-tokens` — text vs image tokens, every cost, deduct/refund pattern and error codes, Zustand store
- `plagiacheck-payments` — Stripe flows, webhook event handlers, **restricted files** list
- `plagiacheck-history` — `tool_history` table, `recordToolUse`, the `/history` page
- `plagiacheck-components` — nav + tools mega-menu, footer, ToolPageHeader, FAQ, component folders, design system, shadcn/ui inventory
- `plagiacheck-pages-non-tool` — `/` (PlagiaAI), `/all-tools`, `/pricing`, `/billing`, `/history`, auth pages, `/privacy`, `/terms`, 404, sitemap
- `plagiacheck-env` — every env var, including the `URL2` legacy alias, `SUPABASE_SERVICE_ROLE_KEY` and the `GEMINI_*` keys

---

## ⚠️ Restricted areas — DO NOT MODIFY

These directories handle real money. **Never edit them** without explicit user confirmation. If a task seems to require it, stop and ask first.

- `app/api/paymentstuff/*`
- `app/api/Redirect/*`
- `app/api/webhook/*`
- `app/api/discounts/*`
- The Stripe `checkout.sessions.create` calls inside `app/api/create-checkout-session/route.ts` and `app/api/create-custom-checkout-session/route.ts` (the surrounding routing logic is fine to read; the Stripe call is locked)

### Pricing rules

- **Pricing structure, plan tiers, and Stripe `priceId` strings in `app/pricing/page.tsx` are locked.** Don't change `$9.99`, `$29.99`, `price_1QrlQ3AJsVayTGRcMsOQu8Gy`, etc.
- **The pricing UI is fair game** — visual layout, copy, animations, card designs can be redesigned freely.

For full payment context, load `plagiacheck-payments`.

---

## Conventions to preserve

These come up often enough that they belong in the front door:

- **Tool page skeleton.** Every tool page imports `<Nav />`, then `<ToolPageHeader … />`, then a `<section className="container mx-auto max-w-5xl …">` (tool UI, `HowItWorks`, `RelatedTools`), then `<FAQ />`. Metadata comes from `toolMetadata(slug)` in the tool's `layout.tsx`. Don't deviate without reason.
- **Catalog first.** New or renamed tools go in `lib/tools-catalog.ts`; nav, footer, `/all-tools`, sitemap and headers follow. See `plagiacheck-tool-kit`.
- **Auth pattern.** Client uses `createClientComponentClient()` from `@supabase/auth-helpers-nextjs`; servers use `getUserFromRequest(req)` from `lib/server-auth.ts` with Bearer JWT.
- **Token deduction.** Always deduct via the RPC (it returns null when the balance is short and throws when the RPC fails), refund on every failure path, return the new balance (`remainingTokens`, or `remainingImageTokens` on image routes). Pages pass it to `syncWordBalance()` / `syncImageBalance()` from `lib/store.ts` (no value = refetch).
- **`recordToolUse` is best-effort.** It never throws. Don't let a history write fail the request.
- **Never render model output as markup.** The SVG tools take JSON from the model and draw with `lib/svg-templates.ts`; server-side URL fetching goes through `lib/server/safe-fetch.ts`.
- **No emojis in committed code** unless the user asks.

---

## Project metadata

- **Production URL:** `https://www.plagiacheck.online/`
- **Stack:** Next.js 15 / React 19 / TypeScript / Tailwind / shadcn-ui / Supabase / Stripe / Google Gemini / Zustand / Framer Motion
- **Default theme:** dark (`next-themes`)
- **Path alias:** `@/` → repo root (configured in `components.json`)

Database SQL reference (context only — not runnable): `.claude/db-schema`
