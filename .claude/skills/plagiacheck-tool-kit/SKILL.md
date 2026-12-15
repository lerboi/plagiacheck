---
name: plagiacheck-tool-kit
description: Shared building blocks for Plagiacheck tool pages and the end-to-end recipe for adding a new tool. Covers lib/tools-catalog.ts (categories, flags isFree / localOnly / isNew / runsInChat / usesImageTokens / keywords, ALL_TOOLS, TOOL_COUNT), per-tool layout.tsx metadata via lib/tool-metadata.ts, components/tool-kit (ResultActions with SEND_TARGETS, Segmented, ImportTextButton, DiffView, HowItWorks, RelatedTools), sending text between tools with lib/handoff.ts + hooks/use-handoff.ts, and what the catalog drives automatically (nav mega-menu, footer, /all-tools, sitemap, header facts). Use when adding or renaming a tool, changing catalog flags, wiring "Use in" / handoff, building a tool page, or asking how tool pages share UI.
---

# Tool Kit: shared tool-page building blocks

Everything a tool page reuses, plus the checklist for adding a tool. Tool-specific behaviour lives in the per-tool and per-category skills.

## The catalog: `lib/tools-catalog.ts`

Single source of truth for the public tool list: 28 tools in 5 categories.

| Key | Label | Tools |
|-----|-------|-------|
| `writing` | Writing Tools | plagiarism-checker, ai-detector, ai-humanizer, paraphraser, summarizer, grammar-checker, word-counter |
| `study` | Study Tools | flashcards, quiz-generator, essay-outliner, concept-explainer, citation-generator, gpa-calculator |
| `convert` | Convert & PDF | image-converter, pdf-to-word, word-to-pdf, pdf-to-image, image-to-pdf, merge-pdf, split-pdf |
| `visual` | Image & Visual | image-to-text, infographic-generator, thumbnail-generator, chart-generator |
| `voice` | Voice & Audio | speech-to-text, text-to-speech, voice-to-essay, audio-summarizer |

Exports: `TOOL_CATEGORIES`, `ALL_TOOLS`, `TOOL_COUNT`, `FREE_TOOLS`, `findTool(slug)`, `categoryOf(slug)`, types `CatalogTool`, `CatalogCategory`, `ToolCategoryKey`.

`CatalogTool` fields: `slug`, `name`, `href`, `icon` (lucide), `short` (menu blurb), `desc` (card sentence), `color`, `bgColor`, `ringColor`, `hue` (HSL hue for tinted glows), plus optional flags:

| Flag | Meaning | Who reads it |
|------|---------|--------------|
| `isFree` | No tokens | "Free" badge (mega-menu, directory), header facts, `/all-tools` free filter |
| `localOnly` | Runs entirely in the browser; files never leave the device | Header fact "Runs in your browser", directory cost label |
| `usesImageTokens` | Spends image tokens instead of text tokens | Header facts, directory cost label (reads `IMAGE_COST`) |
| `runsInChat` | PlagiaAI can run it (keep in step with `AI_TOOLS` in `lib/plagia-ai/tools.ts`) | Header link "Also runs in PlagiaAI" |
| `isNew` | Shows a "New" marker | Mega-menu, directory |
| `keywords` | Extra search terms ("heic to jpg") | `matchesTool()` search in mega-menu and `/all-tools` |

Rendered from the catalog, so a new entry appears everywhere with no other edits:
- `components/ToolsMegaMenu.tsx` (desktop: category rail, tool list, search across all tools, per-category footnote in `FOOTNOTES`, PlagiaAI link) inside `components/nav.tsx` (also the mobile accordion and the `TOOL_COUNT` badge)
- `components/footer.tsx` category columns
- `/all-tools` via `components/all-tools/ToolDirectory.tsx` (search, category and free filters, `/` focuses search)
- `app/sitemap.ts` (`/`, every `ALL_TOOLS` href, `/all-tools`, `/pricing`, `/privacy`, `/terms`)
- `components/tool-page-header.tsx` (breadcrumb, accent hue, facts line) looks the tool up by pathname
- `app/not-found.tsx` popular tools, `lib/tool-metadata.ts`

Not automatic: `FOOTNOTES` in `ToolsMegaMenu.tsx` (one line per category), `IMAGE_COST` in `ToolDirectory.tsx` (display mirror of `IMAGE_TOKEN_COST`), `TOOL_META` in `app/history/page.tsx`.

## Page metadata: `lib/tool-metadata.ts`

Tool pages are client components and cannot export `metadata`, so each tool has `app/<slug>/layout.tsx`:

```tsx
import { toolMetadata } from "@/lib/tool-metadata"
export const metadata = toolMetadata("flashcards", { title: "Flashcard Generator: Notes to Flashcards" })
export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
```

`toolMetadata(slug, { title?, description? })` defaults to the catalog `name` / `desc` and sets `title` ("<title> · Plagiacheck"), canonical and OpenGraph. If the page calls `useSearchParams()` (citation-generator `?q=`, image-converter `?to=`, pdf-to-image `?to=`), the layout must return `<Suspense>{children}</Suspense>` or static rendering fails. `/plagiarism-checker` is the exception: a server `page.tsx` with its own metadata wrapping `content.tsx`.

## Page skeleton

```tsx
<div className="min-h-screen bg-background">
  <Nav />
  <ToolPageHeader icon={X} title="..." description="..." category="Study Tools"
    iconColor="text-lime-600" iconBg="bg-lime-500/10 border-lime-500/20" categoryColor="text-lime-600 dark:text-lime-400" />
  <section className="container mx-auto max-w-5xl space-y-6 px-4 py-6">
    {/* notices, tool UI */}
    <HowItWorks className="mt-10" steps={[...3 steps]} />
    <RelatedTools className="pt-2" slugs={["...", "..."]} />
  </section>
  <FAQ items={FAQ_ITEMS} />
</div>
```

`ToolPageHeader`'s `gradient` prop is deprecated and ignored. The facts line ("Uses text tokens · Refunded if a run fails · Also runs in PlagiaAI") is derived from catalog flags, not props. `/plagiarism-checker` uses `max-w-6xl`.

## `components/tool-kit/`

| Component | Purpose |
|-----------|---------|
| `ResultActions.tsx` | Copy, Download (.docx via `blocksToDocx`, .txt, .md when `markdown`), and "Use in" menu over `SEND_TARGETS`. Props: `text`, `fileName`, `markdown?`, `docTitle?`, `excludeTargets?` (pass the current path), `showSend?` |
| `Segmented.tsx` | Radio group styled as a segmented control; arrow keys move the selection. `options: { value, label, hint?, disabled? }[]`, `label`, `hideLabel?`, `size?: "sm" | "md"` |
| `ImportTextButton.tsx` | "Import file" for text tools: .txt/.md/.csv/.html/.rtf/.pdf/.docx read in the browser by `lib/files/extract-text.ts` (40 MB cap, scanned PDFs rejected with a pointer to Image to Text) |
| `DiffView.tsx` | Inline word diff (`lib/text-diff.ts` `diffWords`; `changedPercent` gives "% of words changed"). `hideRemoved` shows only additions |
| `ToolExtras.tsx` | `HowItWorks` (three numbered steps) and `RelatedTools` (cards from catalog slugs) |

`SEND_TARGETS` (in `ResultActions.tsx`) lists the 14 pages offered in the "Send to" menu: plagiarism-checker, ai-detector, grammar-checker, paraphraser, ai-humanizer, summarizer, word-counter, flashcards, quiz-generator, essay-outliner, concept-explainer, infographic-generator, chart-generator, text-to-speech. Add a page here only if it calls `useHandoff`. Thumbnail generator, voice to essay and audio summarizer also call `useHandoff` but are not in `SEND_TARGETS`, so nothing sends to them from the menu yet.

Category-specific kits build on this: `components/writing/` (Pane, InputStats, RunButton, ToolNotice, `useWritingTool`, `useDraft`, `useRunShortcut`), `components/study/StudyControls.tsx`, `components/visual/` (ExportActions, SvgPreview, VisualNotice, TokenCost), `components/files/` and `components/pdf-tools/` (see `plagiacheck-tools-convert`), `components/voice/` (see `plagiacheck-tool-speech-to-text`).

## Handoff: sending text between tools

`lib/handoff.ts` + `hooks/use-handoff.ts`. Text never goes in the URL.

- Sender: `stageHandoff(targetPath, text, from?)` writes `{ text, to, from, at }` to sessionStorage key `plagiacheck:handoff`, then `router.push(targetPath)`. `ResultActions` does this for you.
- Receiver: `useHandoff((text) => setText(text))` on mount calls `takeHandoff(pathname)`, which returns the text only if `to` matches the current path and it is under 5 minutes old, then clears it. Runs once per page load.
- Writing tools call `useDraft(key, text, setText)` (sessionStorage `plagiacheck:draft:<key>`, survives the sign-in round trip) before `useHandoff`, so handed-over text wins.
- Other deep links: `/citation-generator?q=<url|doi|isbn>`, `/image-converter?to=png`, `/pdf-to-image?to=jpg`.

## Adding a new tool end to end

1. **Page.** `app/<slug>/page.tsx` ("use client") with the skeleton above, and `app/<slug>/layout.tsx` calling `toolMetadata("<slug>")` (wrap in `<Suspense>` if you read search params).
2. **Catalog.** Add one entry to the right category in `lib/tools-catalog.ts` with the flags that apply. Update the category line in `FOOTNOTES` if the cost story changes.
3. **API route** (skip for `localOnly` tools). Follow the route shape in `plagiacheck-tokens`: `getUserFromRequest` (401), validate input (400), `ai.isConfigured()` (500/503), deduct (402 `INSUFFICIENT_TOKENS` when the RPC returns null; when it throws, nothing was charged, so say so), call `generateJson` from `lib/ai` with a JSON schema plus a zod schema, refund on every failure, respond `{ result, remainingTokens, tokensUsed }` (image routes return `remainingImageTokens`). Put prompts and schemas in `lib/<area>/`, not in the route. Any server fetch of a user- or model-supplied URL must go through `lib/server/safe-fetch.ts`.
4. **Image tokens.** Add a key to `IMAGE_TOKEN_COST` (`lib/server-tokens.ts`) and the display price to `IMAGE_COST` (`components/all-tools/ToolDirectory.tsx`).
5. **History.** Add the slug to `ToolHistoryTool` (`lib/server-history.ts`), call `recordToolUse` best-effort, and add a `TOOL_META` entry in `app/history/page.tsx`.
6. **Client.** Send `Authorization` from `getAuthHeader()` (`lib/store.ts`); on success call `syncWordBalance(remainingTokens)` or `syncImageBalance(remainingImageTokens)`; on 402 call it with `null` to refetch. Reuse an existing hook if one fits (`useWritingTool`, `useStudyRunner`, `postVisual` + `useImageAccount`).
7. **Handoff.** If the tool takes text, call `useHandoff` and add it to `SEND_TARGETS`. Put `ResultActions` on text results.
8. **PlagiaAI** (optional; 16 tools run in chat today). Set `runsInChat` (the chat empty state's tool count and the header's "Also runs in PlagiaAI" follow it), add the name to `PLAGIA_AI_TOOL_NAMES` in `lib/plagia-ai/types.ts`, an `AI_TOOLS` definition plus `summarizeArgs` and `toolDisplayName` cases in `lib/plagia-ai/tools.ts`, a case in `lib/plagia-ai/dispatcher.ts` that calls your route (clamp model-supplied args to the route's ranges), cost handling in `estimateToolCost` (`lib/plagia-ai/config.ts`), fallback follow-ups in `lib/plagia-ai/followups.ts`, and a section in the system prompt in `app/api/plagia-ai/route.ts`. A free tool is not added as a chat tool; add it to the prompt's list of Markdown links instead.
9. **Copy.** Hard-coded counts in marketing copy and metadata are not derived from `TOOL_COUNT` (the home page title in `app/page.tsx` still says "12 more writing tools"); search for them.

## Gotchas

- Heavy libraries (pdf.js, pdf-lib, docx, mammoth, heic2any) are loaded with `await import(...)` inside handlers. Keep it that way so they stay out of the initial bundle.
- `RelatedTools` silently drops unknown slugs; check spelling.
- No emojis in UI copy or committed code.
