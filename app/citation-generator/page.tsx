"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useSearchParams } from "next/navigation"
import { Check, ChevronDown, Copy, Download, FileText, Loader2, Quote, Search } from "lucide-react"

import { BibliographyList } from "@/components/citations/BibliographyList"
import { CitationForm, type Draft } from "@/components/citations/CitationForm"
import { copyRich } from "@/components/citations/clipboard"
import { ProjectMenu } from "@/components/citations/ProjectMenu"
import { REFERENCE_FONT } from "@/components/citations/RunsText"
import { useCitationStore } from "@/components/citations/use-citation-store"
import { FAQ } from "@/components/FAQ"
import { Nav } from "@/components/nav"
import { HowItWorks, RelatedTools } from "@/components/tool-kit/ToolExtras"
import { Segmented } from "@/components/tool-kit/Segmented"
import { ToolPageHeader } from "@/components/tool-page-header"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { ToastAction } from "@/components/ui/toast"
import { useToast } from "@/hooks/use-toast"
import { bibliographyHtml, bibliographyText, formatBibliography, styleMeta } from "@/lib/citations/format"
import { detectQuery } from "@/lib/citations/identifiers"
import { LookupResultSchema, sanitizeFields } from "@/lib/citations/schema"
import { todayIso } from "@/lib/citations/text"
import type { CitationFields, StyleId } from "@/lib/citations/types"
import { downloadBlob, downloadText } from "@/lib/files/download"
import { cn } from "@/lib/utils"

type StyleGroup = "apa" | "mla" | "chicago" | "harvard" | "ieee"
type ChicagoSystem = "chicago-nb" | "chicago-ad"

const STYLE_GROUPS: { value: StyleGroup; label: string; hint: string }[] = [
  { value: "apa", label: "APA 7", hint: "APA 7th edition" },
  { value: "mla", label: "MLA 9", hint: "MLA 9th edition" },
  { value: "chicago", label: "Chicago", hint: "Chicago Manual of Style, 17th edition" },
  { value: "harvard", label: "Harvard", hint: "Harvard, Cite Them Right conventions" },
  { value: "ieee", label: "IEEE", hint: "IEEE numbered references" },
]

const STYLE_TIPS: Record<StyleId, string> = {
  apa: "Sorted by author, then year. Titles use sentence case: if a name loses its capital, retype the title in sentence case and it stays as typed.",
  mla: "Sorted by author, then title. Repeated authors become three hyphens.",
  "chicago-nb": "Sorted by author. Use the short note in footnotes after the first full citation of a source.",
  "chicago-ad": "Sorted by author, then year. Same author and year get 2020a, 2020b automatically.",
  harvard: "Sorted by author, then year. Same author and year get 2020a, 2020b automatically.",
  ieee: "Numbered in the order you cite them. Use the arrows to reorder.",
}

const EXAMPLES = ["10.1038/nature14539", "978-0-14-032872-1"]

const FAQ_ITEMS = [
  {
    question: "Which citation styles are supported?",
    answer:
      "APA 7th edition, MLA 9th edition, Chicago 17th edition (both notes-bibliography and author-date), Harvard following the widely used Cite Them Right conventions, and IEEE. Switching style reformats your whole list instantly, including the in-text citations.",
  },
  {
    question: "How does the automatic lookup work?",
    answer:
      "For a DOI we read the record from Crossref, for an ISBN from Open Library, and for a link we fetch the page and read the publication details it publishes (title, authors, date, site name). Only the identifier or link you paste is sent. Some pages publish little or no metadata, so always check the fields before adding.",
  },
  {
    question: "Where is my bibliography saved?",
    answer:
      "In your browser on this device. Nothing is uploaded and you don't need an account. You can keep several lists, one per assignment, from the list menu. Clearing your browser data removes them, so download a copy of anything important.",
  },
  {
    question: "Why did the capitals in my title change?",
    answer:
      "Styles disagree on capitalisation. APA, Harvard and IEEE use sentence case for most titles, while MLA and Chicago use title case, and the generator converts for you. It can't always tell a name from an ordinary word: if a proper noun loses its capital, type the title in sentence case with names capitalised and it will be kept as typed.",
  },
  {
    question: "How do I cite a source in my text?",
    answer:
      "Each entry shows its in-text form, such as (Smith & Lee, 2020) in APA, and a narrative form like Smith and Lee (2020). Click either to copy it. Add a page number when you quote. IEEE uses bracketed numbers in the order sources are first cited; Chicago notes-bibliography gives a short note for footnotes.",
  },
  {
    question: "Will italics survive when I paste into Word or Google Docs?",
    answer:
      "Yes. Copy and Copy all put formatted text on the clipboard, so italics and hanging indents paste into Word and Google Docs. The Word download uses Times New Roman 12 pt with a half-inch hanging indent and the spacing each style expects. Check any extra rules from your instructor or journal.",
  },
]

function emptyDraft(): Draft {
  return { type: "website", fields: { authors: [{ kind: "person", given: "", family: "" }], accessed: todayIso() } }
}

function fileSlug(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40) || "bibliography"
  )
}

export default function CitationGeneratorPage() {
  const searchParams = useSearchParams()
  const { toast } = useToast()
  const store = useCitationStore()
  const { project, hydrated } = store
  const style = project.style
  const meta = styleMeta(style)

  const [chicagoSystem, setChicagoSystem] = useState<ChicagoSystem>("chicago-nb")
  const [query, setQuery] = useState("")
  const [looking, setLooking] = useState(false)
  const [lookupError, setLookupError] = useState<string | null>(null)
  const [draft, setDraftState] = useState<Draft | null>(null)
  // Bumped whenever a new draft opens, so the form remounts and scrolls into view.
  const [formKey, setFormKey] = useState(0)
  const [copiedAll, setCopiedAll] = useState(false)
  const queryRef = useRef<HTMLInputElement>(null)
  const autoRan = useRef(false)

  useEffect(() => {
    if (style === "chicago-nb" || style === "chicago-ad") setChicagoSystem(style)
  }, [style])

  const openDraft = useCallback((d: Draft | null) => {
    setDraftState(d)
    if (d) setFormKey((k) => k + 1)
  }, [])
  const setDraft = setDraftState

  const entries = useMemo(() => formatBibliography(project.items, style), [project.items, style])
  const detected = query.trim() ? detectQuery(query) : null
  const group: StyleGroup = style.startsWith("chicago") ? "chicago" : (style as StyleGroup)

  const runLookup = useCallback(async (raw: string) => {
    const d = detectQuery(raw)
    if (d.kind === "invalid") {
      setLookupError(d.reason)
      return
    }
    setLooking(true)
    setLookupError(null)
    try {
      const res = await fetch(`/api/citation-lookup?q=${encodeURIComponent(raw.trim())}`)
      const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string; result?: unknown; note?: string } | null
      if (!res.ok || !data?.ok) throw new Error(data?.error || "That lookup didn't work.")
      const parsed = LookupResultSchema.safeParse(data.result)
      if (!parsed.success) throw new Error("The details came back in an unexpected shape.")
      const fields: CitationFields = { ...parsed.data.fields }
      if (fields.url && !fields.accessed) fields.accessed = todayIso()
      if (!fields.authors.length) fields.authors = [{ kind: "person", given: "", family: "" }]
      openDraft({ type: parsed.data.type, fields, note: data.note || "Found it. Check the details, then add it to your list." })
      setQuery("")
    } catch (err) {
      const message = err instanceof Error ? err.message : "That lookup didn't work."
      const blank = [{ kind: "person" as const, given: "", family: "" }]
      // Open the form with what we already know so the user can finish by hand.
      if (d.kind === "url") {
        openDraft({ type: "website", fields: { authors: blank, url: d.value, accessed: todayIso() }, note: `${message} Fill in the details below.` })
        setQuery("")
      } else if (d.kind === "doi") {
        openDraft({ type: "journal", fields: { authors: blank, doi: d.value }, note: `${message} Fill in the details below.` })
        setQuery("")
      } else {
        setLookupError(message)
      }
    } finally {
      setLooking(false)
    }
  }, [openDraft])

  // /citation-generator?q=<link|doi|isbn> pre-fills and runs the lookup once.
  useEffect(() => {
    const q = searchParams.get("q")
    if (!q || autoRan.current) return
    autoRan.current = true
    setQuery(q)
    void runLookup(q)
  }, [searchParams, runLookup])

  const changeGroup = (g: StyleGroup) => store.setStyle(g === "chicago" ? chicagoSystem : g)

  const submitDraft = () => {
    if (!draft) return
    const fields = sanitizeFields(draft.fields as unknown as Record<string, unknown>) as CitationFields
    if (draft.id) {
      store.updateCitation(draft.id, draft.type, fields)
    } else {
      store.addCitation(draft.type, fields)
    }
    setDraft(null)
    requestAnimationFrame(() => queryRef.current?.focus())
  }

  const edit = (id: string) => {
    const c = project.items.find((x) => x.id === id)
    if (!c) return
    const fields: CitationFields = JSON.parse(JSON.stringify(c.fields))
    if (!fields.authors.length) fields.authors = [{ kind: "person", given: "", family: "" }]
    openDraft({ id, type: c.type, fields })
  }

  const remove = (id: string) => {
    const projectId = project.id
    const removed = store.removeCitation(id)
    if (draft?.id === id) setDraft(null)
    if (!removed) return
    toast({
      title: "Source removed",
      action: (
        <ToastAction altText="Undo removing the source" onClick={() => store.restoreCitation(projectId, removed.item, removed.index)}>
          Undo
        </ToastAction>
      ),
    })
  }

  const clearAll = () => {
    const projectId = project.id
    const items = project.items
    store.clearProject()
    setDraft(null)
    toast({
      title: `${items.length} source${items.length === 1 ? "" : "s"} removed`,
      action: (
        <ToastAction altText="Undo removing all sources" onClick={() => store.restoreItems(projectId, items)}>
          Undo
        </ToastAction>
      ),
    })
  }

  const deleteList = (id: string) => {
    const p = store.projects.find((x) => x.id === id)
    if (p && p.items.length && !window.confirm(`Delete "${p.name}" and its ${p.items.length} source${p.items.length === 1 ? "" : "s"}?`)) return
    store.deleteProject(id)
    setDraft(null)
  }

  const copyAll = async () => {
    const ok = await copyRich(bibliographyHtml(entries, style), bibliographyText(entries, style))
    if (ok) {
      setCopiedAll(true)
      setTimeout(() => setCopiedAll(false), 1600)
    } else {
      toast({ title: "Copy failed", description: "Select the list and copy it manually.", variant: "destructive" })
    }
  }

  const downloadDocx = async () => {
    try {
      const { bibliographyDocx } = await import("@/lib/citations/docx")
      const blob = await bibliographyDocx(entries, style)
      downloadBlob(blob, `${fileSlug(project.name)}-${style}.docx`)
    } catch {
      toast({ title: "Couldn't build the Word file", variant: "destructive" })
    }
  }

  const onCopied = (ok: boolean) => {
    if (!ok) toast({ title: "Copy failed", description: "Select the text and copy it manually.", variant: "destructive" })
  }

  return (
    <div className="min-h-screen bg-background">
      <Nav />
      <ToolPageHeader
        icon={Quote}
        title="Citation Generator"
        description="Create references and in-text citations in APA, MLA, Chicago, Harvard and IEEE from a link, DOI or ISBN."
        category="Study Tools"
        iconColor="text-stone-500"
        iconBg="bg-stone-500/10 border-stone-500/20"
        categoryColor="text-lime-700 dark:text-lime-400"
      />

      <section className="container mx-auto max-w-5xl space-y-6 px-4 py-6">
        {/* Style */}
        <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
          <Segmented
            label="Citation style"
            value={group}
            onChange={changeGroup}
            options={STYLE_GROUPS.map((g) => ({ value: g.value, label: g.label, hint: g.hint }))}
          />
          {group === "chicago" ? (
            <Segmented
              label="Chicago system"
              size="sm"
              value={chicagoSystem}
              onChange={(v) => {
                setChicagoSystem(v)
                store.setStyle(v)
              }}
              options={[
                { value: "chicago-nb", label: "Notes and bibliography" },
                { value: "chicago-ad", label: "Author-date" },
              ]}
            />
          ) : null}
        </div>

        {/* Quick add */}
        <div className="space-y-2">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (!looking) void runLookup(query)
            }}
            className="flex items-center gap-2 rounded-xl border border-border bg-card p-1.5 pl-3 shadow-sm transition-shadow focus-within:ring-2 focus-within:ring-ring/40"
            role="search"
          >
            <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <input
              ref={queryRef}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                if (lookupError) setLookupError(null)
              }}
              placeholder="Paste a link, DOI or ISBN"
              aria-label="Link, DOI or ISBN to cite"
              aria-describedby="quick-add-status"
              aria-invalid={!!lookupError}
              autoComplete="off"
              spellCheck={false}
              className="h-10 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground md:text-[15px]"
            />
            {detected && detected.kind !== "invalid" ? (
              <span className="hidden shrink-0 rounded-md border border-border px-1.5 py-0.5 font-mono text-[10px] uppercase text-muted-foreground sm:inline">
                {detected.kind === "url" ? "Link" : detected.kind}
              </span>
            ) : null}
            <Button type="submit" className="h-10 shrink-0 px-4" disabled={looking || !query.trim()}>
              {looking ? <Loader2 className="h-4 w-4 animate-spin" aria-label="Looking up" /> : "Cite"}
            </Button>
          </form>
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-1 text-xs text-muted-foreground">
            <p id="quick-add-status" aria-live="polite" className={cn(lookupError && "text-destructive")}>
              {lookupError ? (
                lookupError
              ) : looking ? (
                "Looking it up..."
              ) : (
                <>
                  Try{" "}
                  {EXAMPLES.map((ex, i) => (
                    <span key={ex}>
                      {i > 0 ? " or " : null}
                      <button
                        type="button"
                        className="font-mono text-[11px] text-foreground/80 underline decoration-border underline-offset-4 hover:decoration-foreground"
                        onClick={() => {
                          setQuery(ex)
                          void runLookup(ex)
                        }}
                      >
                        {ex}
                      </button>
                    </span>
                  ))}
                </>
              )}
            </p>
            <button
              type="button"
              onClick={() => openDraft(emptyDraft())}
              className="font-medium text-foreground/80 underline decoration-border underline-offset-4 hover:decoration-foreground"
            >
              Enter details manually
            </button>
          </div>
        </div>

        {draft ? (
          <CitationForm key={formKey} draft={draft} style={style} onChange={setDraft} onSubmit={submitDraft} onCancel={() => setDraft(null)} />
        ) : null}

        {/* Bibliography */}
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2 sm:px-4">
            <div className="flex min-w-0 items-center gap-2">
              <ProjectMenu
                projects={store.projects}
                active={project}
                onSwitch={(id) => {
                  store.switchProject(id)
                  setDraft(null)
                }}
                onCreate={() => store.createProject(`List ${store.projects.length + 1}`, style)}
                onRename={store.renameProject}
                onDelete={deleteList}
                onClear={clearAll}
              />
              <span className="shrink-0 text-xs text-muted-foreground">
                {project.items.length} source{project.items.length === 1 ? "" : "s"}
              </span>
            </div>
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="sm" className="h-8 text-xs" onClick={() => void copyAll()} disabled={!entries.length}>
                {copiedAll ? <Check className="mr-1 h-3.5 w-3.5 text-emerald-500" /> : <Copy className="mr-1 h-3.5 w-3.5" />}
                {copiedAll ? "Copied" : "Copy all"}
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="sm" className="h-8 text-xs" disabled={!entries.length}>
                    <Download className="mr-1 h-3.5 w-3.5" />
                    Download
                    <ChevronDown className="ml-0.5 h-3 w-3 opacity-60" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48">
                  <DropdownMenuItem onSelect={() => void downloadDocx()}>
                    <FileText className="mr-2 h-3.5 w-3.5" />
                    Word document (.docx)
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => downloadText(bibliographyText(entries, style), `${fileSlug(project.name)}-${style}.txt`)}>
                    <FileText className="mr-2 h-3.5 w-3.5" />
                    Plain text (.txt)
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>

          <div className="px-2 py-5 sm:px-6 sm:py-7">
            {!hydrated ? (
              <div className="space-y-3 px-2" aria-hidden="true">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-4 animate-pulse rounded bg-muted" style={{ width: `${88 - i * 14}%` }} />
                ))}
              </div>
            ) : entries.length ? (
              <>
                <h2 className={cn("mb-4 text-center text-[15px]", style === "apa" && "font-semibold")} style={REFERENCE_FONT}>
                  {meta.listTitle}
                </h2>
                <BibliographyList
                  entries={entries}
                  numbered={meta.numbered}
                  inTextLabel={meta.inTextLabel}
                  editingId={draft?.id}
                  onEdit={edit}
                  onDelete={remove}
                  onMove={meta.numbered ? store.moveCitation : undefined}
                  onCopied={onCopied}
                />
              </>
            ) : (
              <div className="px-2 py-8 text-center">
                <p className="text-sm font-medium">Your list is empty</p>
                <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
                  Cite a source above and it appears here, formatted in {meta.label}.
                </p>
              </div>
            )}
          </div>

          {hydrated && (entries.length > 0 || store.saveFailed) ? (
            <div className="space-y-1 border-t border-border px-4 py-2.5 text-[11px] leading-relaxed text-muted-foreground">
              {entries.length > 0 ? <p>{STYLE_TIPS[style]}</p> : null}
              {store.saveFailed ? (
                <p className="text-amber-600 dark:text-amber-400">
                  This browser isn&apos;t letting us save your list (private mode or storage full). Download it to keep a copy.
                </p>
              ) : null}
            </div>
          ) : null}
        </div>

        <HowItWorks
          className="mt-10"
          steps={[
            { title: "Paste a source", body: "A link, DOI or ISBN fills in the details. You can also type them in yourself." },
            { title: "Check and add", body: "Review the fields against the live preview, then add the source to your list." },
            { title: "Copy or download", body: "Switch styles any time. Copy with italics intact, or download Word or plain text." },
          ]}
        />
        <RelatedTools className="pt-2" slugs={["essay-outliner", "plagiarism-checker", "grammar-checker"]} />
      </section>

      <FAQ items={FAQ_ITEMS} />
    </div>
  )
}
