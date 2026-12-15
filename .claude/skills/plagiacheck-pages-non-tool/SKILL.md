---
name: plagiacheck-pages-non-tool
description: The non-tool pages in Plagiacheck. The home page / (PlagiaAI chat plus marketing sections; /plagia-ai redirects there), /all-tools directory, /pricing (locked plans and priceIds, editable UI), /billing with /api/billing-data and /api/billing-portal, /history, /signin, /forgot-password, /reset-password, /privacy, /terms, the 404 and error pages, sitemap.ts and robots.ts. Use when the user asks about the home page, the tools directory, pricing page, billing dashboard, history dashboard, sign in or password reset, legal pages, 404, SEO sitemap, or any page that is not one of the 28 tools.
---

# Plagiacheck Non-Tool Pages

Tool pages are covered by the per-tool and per-category skills.

## `/` home (`app/page.tsx`)

Renders `PlagiaAiApp` (the PlagiaAI chat that runs the 16 `runsInChat` tools for the user; the empty state's "One chat · 16 tools" is counted from the catalog, and the suggestion chips in `SuggestionChipBar.tsx` include "Make flashcards") with a marketing footer: `FeatureBento`, `HowItWorks`, `PrivacyBand`, FAQ (`HOME_FAQ`, narrow) and `ClosingCta`. `/plagia-ai` is a server redirect to `/`. See `plagiacheck-overview` for how PlagiaAI dispatches tools.

## `/all-tools` (`app/all-tools/page.tsx`)

Hero with `TOOL_COUNT`, a PlagiaAI prompt link, and `components/all-tools/ToolDirectory.tsx` (search and category filter over the catalog; `IMAGE_COST` is a display mirror of the server image costs). Footer note summarises costs. Fully catalog-driven.

## `/pricing` (`app/pricing/page.tsx`)

**Pricing tiers and Stripe `priceId` values are restricted**; see `plagiacheck-payments`.

| Plan | Monthly | Yearly | priceId |
|------|---------|--------|---------|
| Free | $0 | n/a | none |
| Plus | $9.99 | $119 | `price_1QrlQ3AJsVayTGRcMsOQu8Gy` |
| Premium | $29.99 | $239 | `price_1S4ntlAJsVayTGRcEL6YUGdf` |

- Paid plan click goes to `/api/create-checkout-session?priceId=...&planName=...`; signed-out users go to `/signin?tab=register` first.
- `components/PricingPage/CustomPlanSlider.tsx` buys custom text-token amounts and image-token packages through the restricted payment routes.
- `TokenPrimer` explains the two token types; copy uses `TOOL_COUNT` ("All N tools on every plan").
- **Free to edit:** layout, copy, animations, card design. **Locked:** `priceId` strings, prices and plan values, and the checkout call in `handleGetStarted`.

## `/billing` (`app/billing/page.tsx`)

Signed-out users see a sign-in link (`/signin?next=/billing`). Uses two editable routes, both Bearer-authenticated via `getUserFromRequest`:

| Route | Returns |
|-------|---------|
| `GET /api/billing-data` | Payments, package status and profile data |
| `POST /api/billing-portal` | `{ url }` of a Stripe Customer Portal session for the user's `stripe_customer_id` |

"Manage subscription" navigates to the portal URL in the same tab. Status badges come from `components/Billing/Badge.tsx`.

## `/history` (`app/history/page.tsx`)

Signed-in only (redirects to `/signin?next=/history`). Filter by tool, search previews, 20 per page, delete entries, multi-part transcription runs grouped. See `plagiacheck-history`.

## Auth pages (see `plagiacheck-auth`)

- `/signin`: tabs sign in / register (`?tab=register`), `?next=` honoured only for same-site paths (must start with `/`, not `//`), `AuthShowcase` brand panel, "already registered" detection on sign-up, email confirmation message. The `user_profiles` row (1,000 tokens by column default) is not created by this page; verify the database side before relying on it.
- `/forgot-password`: `resetPasswordForEmail` with `redirectTo` = `<origin>/reset-password`.
- `/reset-password`: waits for a `PASSWORD_RECOVERY` session from the email link, then `updateUser({ password })` and redirects to `/signin`.

## Legal

`/privacy` and `/terms` are static JSX inside `components/legal/LegalLayout.tsx` (with `LegalToc`). Edit the text directly.

## Other

- `app/not-found.tsx`: 404 with links home and to `/all-tools`, plus popular tools from the catalog.
- `app/error.tsx`: error boundary.
- `app/sitemap.ts`: `/`, every catalog tool href, `/all-tools`, `/pricing`, `/privacy`, `/terms`. `app/robots.ts` disallows `/api/`.
- Post-checkout landings `app/api/subscription-success/page.tsx` and `app/api/custom-success/page.tsx` are pages that happen to live under `app/api`; see `plagiacheck-payments`.
