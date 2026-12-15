---
name: plagiacheck-env
description: Every environment variable Plagiacheck uses. The modern Supabase pair (NEXT_PUBLIC_SUPABASE_URL / ANON_KEY) plus the server-only SUPABASE_SERVICE_ROLE_KEY for history writes, the legacy pair (NEXT_PUBLIC_SUPABASE_URL2 / SUPABASE_KEY) used only by payment routes, the GEMINI_* variables read by lib/ai (API key, default, vision and search model overrides), Stripe variables, and the ALLOWED_ORIGIN CORS list in middleware.ts. Use when the user asks about env vars, .env setup, missing configuration, what to set in Vercel, the URL2 suffix, "AI service not configured", history not saving, CORS errors or production deployment.
---

# Plagiacheck Environment Variables

Never commit values. Locally they live in `.env.local` (git-ignored); in production in Vercel, Project, Settings, Environment Variables.

## App and tools

| Variable | Read by | Purpose |
|----------|---------|---------|
| `NEXT_PUBLIC_SUPABASE_URL` | `lib/server-auth.ts`, `lib/server-tokens.ts`, `lib/server-history.ts`, `/api/plagia-ai`, `/api/billing-data`, `/api/billing-portal`, client auth helpers | Modern Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Same | Anon key for the modern client (RLS applies) |
| `SUPABASE_SERVICE_ROLE_KEY` | `lib/server-history.ts` only | Server-only. Lets `recordToolUse` insert into `tool_history` (RLS has no insert policy). Without it history writes fail silently. Never prefix with `NEXT_PUBLIC_` |
| `GEMINI_API_KEY` | `lib/ai/gemini.ts` | Required for every AI feature. `GOOGLE_API_KEY` is accepted as a fallback name; standardise on `GEMINI_API_KEY` |
| `GEMINI_MODEL` | `lib/ai/gemini.ts` | Optional. Overrides the default text model for all calls |
| `GEMINI_VISION_MODEL` | `lib/ai/gemini.ts` | Optional. Used for any call that carries media (OCR, audio). Falls back to `GEMINI_MODEL` / the default |
| `GEMINI_SEARCH_MODEL` | `lib/ai/gemini.ts` | Optional. Used by `ai.search()` (Google Search grounding, used by the plagiarism checker's web search). Falls back to the default model |
| `ALLOWED_ORIGIN` | `middleware.ts` | Optional comma-separated list of origins allowed to call `/api/*` cross-origin. Default is the production origin `https://www.plagiacheck.online`. `localhost` / `127.0.0.1` are always allowed. Same-origin calls never need it |

Model ids live only in `lib/ai/gemini.ts` (`DEFAULT_MODEL`). If a model is retired, calls fail with NOT_FOUND and the adapter logs "set GEMINI_MODEL": set the env var rather than editing code.

## Payments (restricted area)

Used only by the payment and billing routes. See `plagiacheck-payments` before touching anything that reads them.

| Variable | Purpose |
|----------|---------|
| `NEXT_PUBLIC_SUPABASE_URL2` | Legacy Supabase URL for payment routes |
| `SUPABASE_KEY` | Legacy elevated key for payment routes |
| `STRIPE_SECRET_KEY` | Server-side Stripe API (checkout, billing portal, payment routes) |
| `STRIPE_SECRET_KEY_TEST`, `STRIPE_MODE` | Test-mode switch used by one payment route |
| `STRIPE_WEBHOOK_SECRET` | Stripe webhook signature check |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | Stripe.js on `/pricing` |
| `API_SECRET_KEY` | Checkout verification token (`utils/generateCheckoutToken.ts`) |
| `DISCORD_API_KEY` | Purchase notifications from payment redirect routes |

### Why two Supabase sets?

Historical. Payment code was written against `URL2` + `SUPABASE_KEY` and is locked, so it was never migrated. Everything newer uses the standard pair. In production both usually point at the same project with different keys. New code always uses `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_ANON_KEY` (and the service-role key only on the server, only where RLS requires it).

## Checklist

```
# Required for tools, auth, tokens
NEXT_PUBLIC_SUPABASE_URL
NEXT_PUBLIC_SUPABASE_ANON_KEY
GEMINI_API_KEY

# Strongly recommended (history)
SUPABASE_SERVICE_ROLE_KEY

# Optional
GEMINI_MODEL
GEMINI_VISION_MODEL
GEMINI_SEARCH_MODEL
ALLOWED_ORIGIN

# Payments (see plagiacheck-payments)
NEXT_PUBLIC_SUPABASE_URL2
SUPABASE_KEY
STRIPE_SECRET_KEY
STRIPE_WEBHOOK_SECRET
NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY
API_SECRET_KEY
```

Free tools (word counter, text to speech, citation generator, GPA calculator, every Convert & PDF tool) need no server env at all; the citation lookup route needs none either.

## Pitfalls

- **"AI service not configured":** `GEMINI_API_KEY` missing. Every AI route checks `ai.isConfigured()` before charging (503 on `/api/ai-tools` and `/api/check-plagiarism`, 500 elsewhere).
- **Quota errors:** the adapter relabels 429 / `RESOURCE_EXHAUSTED` as "Gemini quota exceeded" in the logs. Free-tier daily quota resets at midnight Pacific; the live per-key limits are at https://aistudio.google.com/rate-limit.
- **History page empty although tools work:** `SUPABASE_SERVICE_ROLE_KEY` missing.
- **CORS errors from another origin:** add it to `ALLOWED_ORIGIN` (exact match, comma-separated). The Stripe webhook path is skipped by the middleware.
- **Payments not recording:** check the legacy pair and `STRIPE_WEBHOOK_SECRET` (see `plagiacheck-payments`).

## Gemini free tier: decide before production

- The default model is chosen for its free-tier daily quota; larger models allow far fewer free requests per day.
- Free-tier prompts may be used by Google to improve its products. Users paste unpublished academic work, so settle this (and `/privacy`) before launch.
- Google's terms require paid services for EEA, Swiss and UK users. Production needs billing enabled, which also resolves the previous point.
