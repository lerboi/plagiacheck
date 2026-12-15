"use client"

import { useEffect, useMemo, useRef } from "react"
import { Info, X } from "lucide-react"

import { Segmented } from "@/components/tool-kit/Segmented"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { FIELDS, FULL_DATE, SOURCE_TYPES, type FieldKey, type FieldSpec } from "@/lib/citations/fields"
import { formatReference, missingFields, styleMeta } from "@/lib/citations/format"
import { MONTHS, todayIso } from "@/lib/citations/text"
import type { Citation, CitationFields, SourceType, StyleId } from "@/lib/citations/types"
import { cn } from "@/lib/utils"

import { AuthorsEditor } from "./AuthorsEditor"
import { REFERENCE_FONT, RunsText } from "./RunsText"

export interface Draft {
  /** Set when editing an existing entry. */
  id?: string
  type: SourceType
  fields: CitationFields
  /** Message from the lookup, shown above the form. */
  note?: string
}

interface CitationFormProps {
  draft: Draft
  style: StyleId
  onChange: (draft: Draft) => void
  onSubmit: () => void
  onCancel: () => void
}

const SPAN: Record<number, string> = { 2: "sm:col-span-2", 3: "sm:col-span-3", 4: "sm:col-span-4", 6: "sm:col-span-6" }
const NARROW = new Set<FieldKey>(["volume", "issue", "pages"])
const selectClass =
  "h-9 w-full rounded-md border border-input bg-background px-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"

export function CitationForm({ draft, style, onChange, onSubmit, onCancel }: CitationFormProps) {
  const { type, fields } = draft
  const rootRef = useRef<HTMLFormElement>(null)
  const set = (patch: Partial<CitationFields>) => onChange({ ...draft, fields: { ...fields, ...patch } })
  const typeMeta = SOURCE_TYPES.find((t) => t.value === type) ?? SOURCE_TYPES[0]

  // Bring the form into view when it opens (the page remounts it for each new draft).
  useEffect(() => {
    rootRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" })
  }, [])

  const previewCitation: Citation = useMemo(() => ({ id: "preview", type, fields, createdAt: 0 }), [type, fields])
  const preview = useMemo(() => formatReference(previewCitation, style), [previewCitation, style])
  const missing = useMemo(() => missingFields(previewCitation), [previewCitation])
  const hasTitle = !!fields.title?.trim()

  const changeType = (next: SourceType) => {
    const patch: Partial<CitationFields> = {}
    if (next === "video" && !fields.container) patch.container = "YouTube"
    if (type === "video" && next !== "video" && fields.container === "YouTube") patch.container = ""
    onChange({ ...draft, type: next, fields: { ...fields, ...patch } })
  }

  const renderField = (spec: FieldSpec) => {
    const mobile = NARROW.has(spec.key) ? "col-span-2" : "col-span-6"
    const cls = cn(mobile, SPAN[spec.span ?? 6])
    const id = `cite-${spec.key}`

    if (spec.key === "date") return <DateInputs key="date" type={type} fields={fields} onChange={set} label={spec.label} className={cls} />

    if (spec.key === "degree") {
      return (
        <div key="degree" className={cls}>
          <Segmented
            label="Degree"
            size="sm"
            value={fields.degree ?? "phd"}
            onChange={(v) => set({ degree: v })}
            options={[
              { value: "phd", label: "PhD" },
              { value: "masters", label: "Master’s" },
            ]}
          />
        </div>
      )
    }

    const key = spec.key as Exclude<FieldKey, "date" | "degree">
    return (
      <div key={key} className={cn("space-y-1.5", cls)}>
        <label htmlFor={id} className="flex items-baseline justify-between gap-2 text-xs font-medium text-muted-foreground">
          <span>{spec.label}</span>
          {spec.hint ? <span className="truncate text-[11px] font-normal text-muted-foreground/80">{spec.hint}</span> : null}
        </label>
        <Input
          id={id}
          value={(fields[key] as string | undefined) ?? ""}
          onChange={(e) => set({ [key]: e.target.value } as Partial<CitationFields>)}
          placeholder={spec.placeholder}
          inputMode={key === "url" ? "url" : undefined}
          type={key === "url" ? "url" : "text"}
          autoComplete="off"
          spellCheck={key === "title" || key === "container" || key === "publisher"}
        />
      </div>
    )
  }

  return (
    <form
      ref={rootRef}
      onSubmit={(e) => {
        e.preventDefault()
        if (hasTitle) onSubmit()
      }}
      className="scroll-mt-20 space-y-5 rounded-xl border border-border bg-card p-4 sm:p-5"
      aria-label={draft.id ? "Edit source" : "Source details"}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold">{draft.id ? "Edit source" : "Source details"}</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">Fill in what you have. Capitals and punctuation are handled by the style.</p>
        </div>
        <Button type="button" variant="ghost" size="icon" className="-mr-1 -mt-1 h-8 w-8 text-muted-foreground" onClick={onCancel} aria-label="Close form">
          <X className="h-4 w-4" />
        </Button>
      </div>

      {draft.note ? (
        <p className="flex items-start gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{draft.note}</span>
        </p>
      ) : null}

      <Segmented
        label="Source type"
        size="sm"
        value={type}
        onChange={changeType}
        options={SOURCE_TYPES.map((t) => ({ value: t.value, label: t.label }))}
      />

      <AuthorsEditor label={typeMeta.authorLabel} value={fields.authors} onChange={(authors) => set({ authors })} />

      <div className="grid grid-cols-6 gap-x-3 gap-y-4">
        {FIELDS[type].map(renderField)}
        {fields.url?.trim() ? (
          <div className="col-span-6 space-y-1.5 sm:col-span-3">
            <label htmlFor="cite-accessed" className="flex items-baseline justify-between gap-2 text-xs font-medium text-muted-foreground">
              <span>Accessed</span>
              <span className="text-[11px] font-normal text-muted-foreground/80">When you viewed it</span>
            </label>
            <div className="flex gap-2">
              <Input
                id="cite-accessed"
                type="date"
                value={fields.accessed ?? ""}
                max={todayIso()}
                onChange={(e) => set({ accessed: e.target.value })}
                className="min-w-0 flex-1"
              />
              {fields.accessed !== todayIso() ? (
                <Button type="button" variant="outline" size="sm" className="h-9 shrink-0 text-xs" onClick={() => set({ accessed: todayIso() })}>
                  Today
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <div className="text-xs font-medium text-muted-foreground">Preview, {styleMeta(style).label}</div>
        <div
          className="rounded-lg border border-dashed border-border bg-background/60 px-3 py-2.5 pl-9 -indent-6 text-[15px] leading-relaxed [overflow-wrap:anywhere]"
          style={REFERENCE_FONT}
          aria-live="polite"
        >
          {preview.length ? <RunsText runs={preview} /> : <span className="text-muted-foreground">Start typing to see the citation.</span>}
        </div>
      </div>

      <div className="flex flex-col-reverse gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-[11px] leading-relaxed text-muted-foreground">
          {!hasTitle
            ? "Add a title to continue."
            : missing.length
              ? `Usually included: ${missing.join(", ")}. Add them if the source shows them.`
              : "Looks complete."}
        </p>
        <div className="flex shrink-0 gap-2">
          <Button type="button" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" disabled={!hasTitle}>
            {draft.id ? "Save changes" : "Add to list"}
          </Button>
        </div>
      </div>
    </form>
  )
}

function DateInputs({
  type,
  fields,
  onChange,
  label,
  className,
}: {
  type: SourceType
  fields: CitationFields
  onChange: (patch: Partial<CitationFields>) => void
  label: string
  className?: string
}) {
  const precision = FULL_DATE[type]
  return (
    <fieldset className={cn("space-y-1.5", className)}>
      <legend className="mb-1.5 text-xs font-medium text-muted-foreground">{label}</legend>
      <div className="flex flex-wrap gap-2">
        <Input
          value={fields.year ?? ""}
          onChange={(e) => onChange({ year: e.target.value.replace(/[^\d]/g, "").slice(0, 4) })}
          placeholder="Year"
          inputMode="numeric"
          aria-label="Year"
          className="w-[5.5rem]"
        />
        {precision !== "year" ? (
          <select
            value={fields.month ?? ""}
            onChange={(e) => onChange({ month: e.target.value, ...(e.target.value ? {} : { day: "" }) })}
            aria-label="Month"
            className={cn(selectClass, "w-[8.5rem]")}
          >
            <option value="">Month</option>
            {MONTHS.map((m, i) => (
              <option key={m} value={String(i + 1)}>
                {m}
              </option>
            ))}
          </select>
        ) : null}
        {precision === "full" ? (
          <Input
            value={fields.day ?? ""}
            onChange={(e) => onChange({ day: e.target.value.replace(/[^\d]/g, "").slice(0, 2) })}
            placeholder="Day"
            inputMode="numeric"
            aria-label="Day"
            disabled={!fields.month}
            className="w-16"
          />
        ) : null}
        {!fields.year ? <span className="self-center text-[11px] text-muted-foreground">No date? Leave blank.</span> : null}
      </div>
    </fieldset>
  )
}
