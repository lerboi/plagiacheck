---
name: plagiacheck-components
description: Inventory of Plagiacheck's React components — the nav with the categorized tools mega-menu, ToolPageHeader and ToolSignInPrompt for tool pages, FAQ, Hero, FeatureShowcase, the Profile dropdown, the Billing badges, and the shadcn/ui kit. Use when the user asks where a UI piece lives, wants to add a new tool page header, modify the nav, change the tools mega-menu, or asks about the component layout.
---

# Plagiacheck Components

The component tree is split into three layers:
1. **Page-level building blocks** in `components/` (nav, hero, FAQ, etc.)
2. **Tool-page primitives** (header + sign-in prompt)
3. **shadcn/ui kit** in `components/ui/`

## Page-level building blocks (`components/`)

| File | What it does |
|------|--------------|
| `nav.tsx` | Scroll-aware top nav: logo, full-width **Tools sheet** (featured PlagiaAI card + 3 category columns), token badge, profile dropdown, mobile sheet. Renders from `lib/tools-catalog.ts` |
| `Hero.tsx` | Marketing hero (used in some pages) |
| `FAQ.tsx` | Two-column accordion FAQ used at the bottom of every tool page; accepts `items`, `title`, `description`, `width` (`wide` for tool pages, `narrow` for marketing pages) |
| `FeatureShowcase.tsx` | "Features" grid section |
| `footer.tsx` | Site footer (category columns rendered from `lib/tools-catalog.ts`) |
| `PageSkeleton.tsx` | Loading skeleton wrapper |
| `plagiarism-results.tsx` | Used only by the home page — renders the plagiarism score + matches |
| `theme-provider.tsx` | Wraps `next-themes` provider; default theme is dark |
| `theme-toggle.tsx` | Light/dark toggle button |
| `tool-page-header.tsx` | Title + description + icon + category pill at the top of each tool page |
| `tool-signin-prompt.tsx` | "Sign in to use this tool" inline card shown when an unauthenticated user clicks a tool action |

## Tool catalog (source of truth)

`lib/tools-catalog.ts` exports `TOOL_CATEGORIES`, `ALL_TOOLS`, `TOOL_COUNT`, `findTool(slug)` and `categoryOf(slug)`. The nav tools sheet, mobile menu, footer, `/all-tools` directory, home page sections, pricing "included tools" panel, 404 page and `ToolPageHeader` (breadcrumb, accent hue, token chips) all render from it. It has 3 categories (`writing`, `visual`, `voice`):

- **Writing Tools** (7): Plagiarism Checker, AI Detector, AI Humanizer, Paraphraser, Summarizer, Grammar Checker, Word Counter (`isFree`)
- **Image & Visual** (4): Image to Text, Infographic Generator, Thumbnail Generator, Chart Generator (all `usesImageTokens`)
- **Voice & Audio** (4): Speech to Text, Text to Speech (`isFree`), Voice to Essay, Audio Summarizer

Each entry has `slug`, `name`, `href`, `icon` (lucide-react), `short` (menu blurb), `desc` (card sentence), `color`, `bgColor`, `ringColor`, `hue` (HSL hue for tinted glows) and optional `isFree` / `usesImageTokens`.

When you add a new tool:
1. Add a page at `app/<tool>/page.tsx` (skeleton below).
2. Add one entry to the right category in `lib/tools-catalog.ts`. Everything else picks it up.
3. If it uses image tokens, add its fixed price to `IMAGE_COST` in `components/all-tools/ToolDirectory.tsx` (display mirror of `lib/server-tokens.ts`).

## Design system

- Fonts: Geist (`font-sans`), Geist Mono (`font-mono`, used for eyebrows/labels), Instrument Serif (`.font-accent`, italic accent words in headlines).
- Colours: one brand violet (`bg-brand`, `text-brand`, `text-brand-muted`) and a highlighter yellow (`.marker`, `.marker-animate`). Theme tokens live in `app/globals.css`.
- Utilities in `app/globals.css`: `.surface`, `.ring-gradient`, `.bg-grid`, `.bg-dots`, `.bg-noise`, `.mask-radial`, `.text-gradient-brand`, `.shadow-brand-glow`, `.kbd`, `.prose-legal`.
- Keep it restrained: the serif accent word and hero backdrop belong only in page-hero `h1`s. Below the fold use plain headings, bordered cards (`rounded-xl border bg-card`) and `border-t border-border/60` section dividers; no glows, gradient rings or noise.
- Brand: `components/brand/Logo.tsx` (`LogoMark`, `Wordmark`, `Logo`).
- Marketing primitives: `components/marketing/primitives.tsx` (`Eyebrow`, `Pill`, `SectionHeading`, `HeroBackdrop`, `HairlineLabel`) and `components/marketing/TokenPrimer.tsx`.
- Home sections: `components/home/FeatureBento.tsx`, `components/home/HomeSections.tsx` (`HowItWorks`, `PrivacyBand`, `ClosingCta`), `components/home/home-faq.ts`.
- PlagiaAI preferences: `components/plagia-ai/PreferencesPopover.tsx`, opened from the Preferences button in the composer toolbar. Anchored popover on desktop, bottom sheet on phones; edits auto-save (debounced) via `savePreferences`. The conversation sidebar starts collapsed to its icon rail.
- Other pages: `components/all-tools/ToolDirectory.tsx` (search + filter), `components/auth/AuthShowcase.tsx` (sign-in brand panel), `components/legal/LegalLayout.tsx` + `LegalToc.tsx` (terms/privacy).

## Tool-page primitives

Every tool page follows the same skeleton:

```tsx
<div className="min-h-screen bg-background">
  <Nav />
  <ToolPageHeader
    icon={...}
    title="..."
    description="..."
    category="Writing Tools"  // or "Image & Visual", "Voice & Audio"
    gradient="from-cyan-500/[0.07]"
    iconColor="text-cyan-500"
    iconBg="bg-cyan-500/10 border-cyan-500/20"
    categoryColor="text-cyan-600 dark:text-cyan-400"
  />
  <section className="container max-w-5xl mx-auto px-4 py-6 space-y-4">
    {needsSignIn && !user && <ToolSignInPrompt />}
    {/* tool UI */}
  </section>
  <FAQ />
</div>
```

Don't deviate from this without a strong reason — consistency across the 14+ tool pages is a deliberate design constraint.

## Feature components

| Path | Purpose |
|------|---------|
| `components/PricingPage/CustomPlanSlider.tsx` | The "custom token amount" slider on `/pricing` |
| `components/PricingPage/TrustSection.tsx` | Legacy testimonials/stats block. **No longer rendered**: its stats and testimonials were unverified |
| `components/Billing/Badge.tsx` | Payment status badges (paid/past-due/canceled) on `/billing` |
| `components/Profile/Avatar.tsx` | User avatar with initials fallback |
| `components/Profile/ProfileDropdown.tsx` | The user menu in the nav |

## shadcn/ui kit (`components/ui/`)

Standard Radix-based primitives. Available:

- `accordion`, `avatar`, `button`, `card`, `dropdown-menu`, `input`, `label`, `progress`, `select`, `skeleton`, `slider`, `tabs`, `textarea`, `toast`, `toaster`

Configured via `components.json` with the `@/` path alias. To add a new shadcn component, run the appropriate `shadcn-ui` CLI command (or hand-port from the docs into the existing patterns).

## Common edits

- **Restyle the nav menu:** edit `components/nav.tsx`. The tools sheet is full-width under the bar, grid `[1.05fr_1fr_1fr_1fr]` (PlagiaAI card + 3 category columns).
- **Change the FAQ:** edit `components/FAQ.tsx` (default `faqs` array of `{ question, answer }`), or pass `items` from the page.
- **Add a new shadcn primitive:** put it in `components/ui/` and follow the existing forwardRef + cva patterns.
