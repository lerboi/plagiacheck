---
name: plagiacheck-components
description: Inventory of Plagiacheck's React components and where each UI piece lives. The nav (components/nav.tsx) with the categorized tools mega-menu (components/ToolsMegaMenu.tsx, category rail, search, PlagiaAI card) and mobile accordion, the footer, ToolPageHeader and ToolSignInPrompt, FAQ, the tool-kit primitives, per-category component folders (writing, study, citations, gpa, files, pdf-tools, visual, voice, plagiarism, plagia-ai), marketing and home sections, Profile and Billing pieces, the design system, and the shadcn/ui kit. Use when the user asks where a UI piece lives, wants to change the nav or tools menu, a tool page header, the footer, FAQ, design tokens, or asks about component layout.
---

# Plagiacheck Components

Almost everything that lists tools renders from `lib/tools-catalog.ts`; see `plagiacheck-tool-kit` for the catalog, the shared tool-page building blocks and the recipe for adding a tool.

## Site chrome

| File | What it does |
|------|--------------|
| `components/nav.tsx` | Scroll-aware top bar: logo, Tools button (with `TOOL_COUNT` badge) that opens the mega-menu under the bar, token badge (text and image balances), theme toggle, profile dropdown. Mobile: sheet with token summary and an accordion per category. Escape closes the menu |
| `components/ToolsMegaMenu.tsx` | Desktop tools menu: vertical category rail (hover with a 90 ms delay, click or focus to switch; tool count per category), PlagiaAI card linking to `/`, tool grid for the selected category with New / Free badges, per-category `FOOTNOTES` (token rules), and a search box. Exports `matchesTool(tool, query)` (every word must appear in name, short, desc or keywords) |
| `components/footer.tsx` | Footer with one column per catalog category plus site links |
| `components/theme-provider.tsx`, `theme-toggle.tsx` | `next-themes` (default dark); `ThemeToggle` and `ThemeMenuRow` |
| `components/motion-provider.tsx` | `MotionConfig reducedMotion="user"`, wrapped around the app in `app/layout.tsx` |
| `components/brand/Logo.tsx` | `LogoMark`, `Wordmark`, `Logo` |
| `components/Profile/ProfileDropdown.tsx`, `Avatar.tsx` | User menu and avatar with initials fallback |

## Tool page primitives

| File | What it does |
|------|--------------|
| `components/tool-page-header.tsx` | `ToolPageHeader { icon, title, description, category, iconColor, iconBg, categoryColor }`. Looks the tool up in the catalog by pathname for the breadcrumb, accent hue and the facts line ("Uses text tokens" / "Uses image tokens" / "Free, no sign-in", "Refunded if a run fails", "Runs in your browser"). `gradient` is deprecated and ignored |
| `components/tool-signin-prompt.tsx` | Inline "sign in to use this tool" card (mentions the 1,000 free tokens); optional `href` |
| `components/FAQ.tsx` | Accordion FAQ. Props `items`, `title`, `description`, `width` (`wide` for tool pages, `narrow` for marketing) |
| `components/tool-kit/` | `ResultActions`, `Segmented`, `ImportTextButton`, `DiffView`, `HowItWorks`, `RelatedTools` (see `plagiacheck-tool-kit`) |

## Feature folders

| Folder | Contents | Skill |
|--------|----------|-------|
| `components/writing/` | `ToolShell` (`Pane`, `InputStats`, `RunButton`, `EmptyResult`, `ShortcutHint`), `use-writing-tool` (calls `/api/ai-tools`, maps failures), `use-input-helpers` (`useDraft`, `useRunShortcut`), `ToolNotice`, `KeepTermsField`, `LabeledSlider`, `SentenceSpans`, `DetectorParts`, `GrammarEditor` | per writing tool |
| `components/plagiarism/PlagiarismReport.tsx` | The plagiarism report (also used for export) | `plagiacheck-tool-plagiarism-checker` |
| `components/study/` | Flashcard editor and study mode, quiz player, outline document, explanation view, `StudyControls`, `Markdown` | `plagiacheck-tools-study` |
| `components/citations/`, `components/gpa/` | Citation generator UI and store; GPA calculator tabs, logic and state | `plagiacheck-tools-study` |
| `components/files/`, `components/pdf-tools/` | Drop zone, PDF password prompt, block preview; PDF thumbnails, page selection, reorder, progress, unlock | `plagiacheck-tools-convert` |
| `components/visual/` | `SvgPreview`, `ExportActions`, `GridEditor`, `UploadDropzone`, `MarkdownPreview`, `VisualNotice` + `TokenCost` | visual tool skills |
| `components/voice/` | `AudioSourcePanel` (record or upload), `AudioDropzone`, `TranscriptEditor`, `controls` (`Switch`, `RangeField`, `LanguageSelect`, `OptionSelect`, `ApiErrorNotice`, `AutoTextarea`) | voice tool skills |
| `components/plagia-ai/` | `PlagiaAiApp` (the home page chat), `ConversationSidebar`, `PreferencesPopover`, `AssistantMarkdown`, `InlineSvgPreview`, `StudyResult` (study tool results as Markdown + "open in the full tool" links), `SuggestionChipBar`, `EmptyState` (chat tool count from `runsInChat`), `ResultReveal` | `plagiacheck-overview`, `plagiacheck-tools-study` |

## Marketing and other pages

- Home (`app/page.tsx` renders `PlagiaAiApp` with a marketing footer): `components/home/FeatureBento.tsx`, `HomeSections.tsx` (`HowItWorks`, `PrivacyBand`, `ClosingCta`), `home-faq.ts`.
- `components/marketing/primitives.tsx` (`Eyebrow`, `Pill`, `SectionHeading`, `HeroBackdrop`, `HairlineLabel`) and `TokenPrimer.tsx` (used on `/pricing`).
- `components/all-tools/ToolDirectory.tsx` (`/all-tools` search and filter; `IMAGE_COST` display mirror), `components/auth/AuthShowcase.tsx` (sign-in panel), `components/legal/LegalLayout.tsx` + `LegalToc.tsx`.
- `components/PricingPage/CustomPlanSlider.tsx` (custom token amount on `/pricing`), `components/Billing/Badge.tsx` (payment status on `/billing`).
- Not rendered anywhere: `FeatureShowcase.tsx`, `PricingPage/TrustSection.tsx` (unverified stats), `plagia-ai/OneChatAllTools.tsx`, `plagia-ai/MarketingReveal.tsx`.

## Design system

- Fonts: Geist (`font-sans`), Geist Mono (`font-mono`, eyebrows and labels), Instrument Serif (`.font-accent`, italic accent words in hero headlines only).
- Colours: brand violet (`bg-brand`, `text-brand`, `text-brand-muted`) and highlighter yellow (`.marker`, `.marker-animate`). Tokens in `app/globals.css`; each catalog tool has a `hue` for tinted accents.
- Utilities in `app/globals.css`: `.surface`, `.ring-gradient`, `.bg-grid`, `.bg-dots`, `.bg-noise`, `.mask-radial`, `.text-gradient-brand`, `.shadow-brand-glow`, `.kbd`, `.prose-legal`.
- Keep it restrained: serif accent and hero backdrop only in page-hero `h1`s; below the fold use plain headings, bordered cards (`rounded-xl border bg-card`) and `border-t border-border/60` dividers.

## shadcn/ui kit (`components/ui/`)

`accordion`, `avatar`, `button`, `card`, `dropdown-menu`, `input`, `label`, `progress`, `select`, `skeleton`, `slider`, `tabs`, `textarea`, `toast`, `toaster`. Configured via `components.json` with the `@/` alias; follow the existing forwardRef + cva patterns for new primitives.

## Common edits

- **Tools menu layout or copy:** `components/ToolsMegaMenu.tsx` (desktop) and the mobile accordion in `components/nav.tsx`. Category footnotes are the `FOOTNOTES` map in the mega-menu.
- **Tool lists anywhere:** edit `lib/tools-catalog.ts`, not the components.
- **FAQ:** pass `items` from the page; the default list lives in `components/FAQ.tsx`.
