"use client"

import { HelpCircle, Plus, Scale, Search, Trash2, X } from "lucide-react"

import { renderInline } from "@/components/study/Markdown"
import { AutoTextarea } from "@/components/study/StudyControls"
import { Button } from "@/components/ui/button"
import type { EssayOutline, OutlineSection } from "@/lib/study/config"
import { balanceWordBudgets, outlineWordTotal } from "@/lib/study/outline"
import { cn } from "@/lib/utils"

const BAR_SHADES = ["bg-fuchsia-500", "bg-fuchsia-400", "bg-fuchsia-300", "bg-fuchsia-600", "bg-fuchsia-200"]

interface Props {
  outline: EssayOutline
  target: number
  meta: string
  editing: boolean
  onChange: (outline: EssayOutline) => void
}

/**
 * The outline as a clean document: highlighted thesis, numbered sections
 * with points, evidence to look for and word budgets. In edit mode every
 * heading, point and budget becomes editable in place.
 */
export function OutlineDocument({ outline, target, meta, editing, onChange }: Props) {
  const total = outlineWordTotal(outline)

  const setSection = (i: number, patch: Partial<OutlineSection>) =>
    onChange({ ...outline, sections: outline.sections.map((s, j) => (j === i ? { ...s, ...patch } : s)) })

  const removeSection = (i: number) => onChange({ ...outline, sections: outline.sections.filter((_, j) => j !== i) })

  const addSection = () =>
    onChange({
      ...outline,
      sections: [
        ...outline.sections.slice(0, -1),
        { heading: "New section", purpose: "", points: [""], evidence: [], wordBudget: 0 },
        ...outline.sections.slice(-1),
      ],
    })

  const rebalance = () => {
    const budgets = balanceWordBudgets(
      outline.sections.map((s) => s.wordBudget),
      target,
    )
    onChange({ ...outline, sections: outline.sections.map((s, i) => ({ ...s, wordBudget: budgets[i] })) })
  }

  return (
    <article className="rounded-2xl border border-border bg-card">
      <header className="space-y-4 border-b border-border p-5 sm:p-7">
        <p className="text-xs text-muted-foreground">{meta}</p>
        {editing ? (
          <AutoTextarea
            value={outline.title}
            onChange={(e) => onChange({ ...outline, title: e.target.value })}
            aria-label="Essay title"
            className="-mx-2 text-xl font-semibold tracking-tight sm:text-2xl"
          />
        ) : (
          <h2 className="text-xl font-semibold tracking-tight text-pretty sm:text-2xl">{outline.title}</h2>
        )}
        <div className="rounded-xl border border-fuchsia-500/30 bg-fuchsia-500/[0.06] p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-fuchsia-700 dark:text-fuchsia-400">Thesis</p>
          {editing ? (
            <AutoTextarea
              value={outline.thesis}
              onChange={(e) => onChange({ ...outline, thesis: e.target.value })}
              aria-label="Thesis"
              className="-mx-2 mt-1 text-[15px] font-medium"
            />
          ) : (
            <p className="mt-1 text-[15px] font-medium leading-relaxed">{renderInline(outline.thesis)}</p>
          )}
        </div>

        {/* Word budget */}
        <div className="space-y-1.5">
          <div className="flex h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
            {outline.sections.map((s, i) => (
              <div
                key={i}
                title={`${s.heading}: ${s.wordBudget} words`}
                className={cn("h-full border-r border-card last:border-r-0", BAR_SHADES[i % BAR_SHADES.length])}
                style={{ width: `${total ? (s.wordBudget / total) * 100 : 0}%` }}
              />
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
            <span>
              Word budget: <span className="font-medium tabular-nums text-foreground">{total.toLocaleString()}</span>
              {total !== target ? <> of {target.toLocaleString()} target</> : " words"}
            </span>
            {editing && total !== target ? (
              <button type="button" onClick={rebalance} className="inline-flex items-center gap-1 font-medium text-foreground hover:underline">
                <Scale className="h-3 w-3" />
                Rebalance to {target.toLocaleString()}
              </button>
            ) : null}
          </div>
        </div>
      </header>

      <ol className="divide-y divide-border">
        {outline.sections.map((s, i) => (
          <li key={i} className="p-5 sm:px-7">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-fuchsia-500/10 font-mono text-[11px] font-medium text-fuchsia-700 dark:text-fuchsia-400">
                {i + 1}
              </span>
              <div className="min-w-0 flex-1 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                  {editing ? (
                    <AutoTextarea
                      value={s.heading}
                      onChange={(e) => setSection(i, { heading: e.target.value })}
                      aria-label={`Section ${i + 1} heading`}
                      className="-mx-2 min-w-0 flex-1 font-semibold"
                    />
                  ) : (
                    <h3 className="font-semibold leading-snug">{s.heading}</h3>
                  )}
                  <div className="flex items-center gap-1">
                    {editing ? (
                      <>
                        <label className="flex items-center gap-1 text-xs text-muted-foreground">
                          <input
                            type="number"
                            inputMode="numeric"
                            min={0}
                            step={10}
                            value={s.wordBudget}
                            onChange={(e) => setSection(i, { wordBudget: Math.max(0, parseInt(e.target.value, 10) || 0) })}
                            aria-label={`Section ${i + 1} word budget`}
                            className="h-7 w-20 rounded-md border border-border bg-background px-2 text-right font-mono text-xs tabular-nums focus:border-ring focus:outline-none"
                          />
                          words
                        </label>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-muted-foreground hover:text-destructive"
                          onClick={() => removeSection(i)}
                          disabled={outline.sections.length <= 2}
                          aria-label={`Remove section ${i + 1}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </>
                    ) : (
                      <span className="rounded-full border border-border px-2 py-0.5 font-mono text-[11px] tabular-nums text-muted-foreground">
                        ~{s.wordBudget.toLocaleString()} words
                      </span>
                    )}
                  </div>
                </div>

                {editing ? (
                  <AutoTextarea
                    value={s.purpose}
                    onChange={(e) => setSection(i, { purpose: e.target.value })}
                    aria-label={`Section ${i + 1} purpose`}
                    placeholder="What this section does"
                    className="-mx-2 text-muted-foreground"
                  />
                ) : s.purpose ? (
                  <p className="text-sm italic leading-relaxed text-muted-foreground">{renderInline(s.purpose)}</p>
                ) : null}

                <EditableList
                  items={s.points}
                  editing={editing}
                  onChange={(points) => setSection(i, { points })}
                  label={`Section ${i + 1} point`}
                  addLabel="Add point"
                  bulletClass="bg-fuchsia-500"
                />

                {s.evidence.length || editing ? (
                  <div className="rounded-lg border border-dashed border-border bg-muted/30 px-3 py-2.5">
                    <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      <Search className="h-3 w-3" />
                      Evidence to find
                    </p>
                    <EditableList
                      items={s.evidence}
                      editing={editing}
                      onChange={(evidence) => setSection(i, { evidence })}
                      label={`Section ${i + 1} evidence`}
                      addLabel="Add evidence"
                      bulletClass="bg-muted-foreground/50"
                      small
                    />
                  </div>
                ) : null}
              </div>
            </div>
          </li>
        ))}
      </ol>

      {editing ? (
        <div className="border-t border-border px-5 py-3 sm:px-7">
          <Button variant="ghost" size="sm" className="h-8" onClick={addSection}>
            <Plus className="mr-1 h-3.5 w-3.5" />
            Add body section
          </Button>
        </div>
      ) : null}

      {outline.counterargument || outline.conclusion || outline.researchQuestions.length ? (
        <footer className="grid gap-4 border-t border-border p-5 sm:p-7 md:grid-cols-2">
          {outline.counterargument ? (
            <div className="space-y-2 rounded-xl border border-border p-4 md:col-span-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Counterargument</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field
                  label="Opposing view"
                  value={outline.counterargument.claim}
                  editing={editing}
                  onChange={(claim) => onChange({ ...outline, counterargument: { ...outline.counterargument!, claim } })}
                />
                <Field
                  label="Your response"
                  value={outline.counterargument.rebuttal}
                  editing={editing}
                  onChange={(rebuttal) => onChange({ ...outline, counterargument: { ...outline.counterargument!, rebuttal } })}
                />
              </div>
            </div>
          ) : null}
          {outline.conclusion || editing ? (
            <div className="space-y-1.5 rounded-xl border border-border p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Final takeaway</p>
              {editing ? (
                <AutoTextarea
                  value={outline.conclusion}
                  onChange={(e) => onChange({ ...outline, conclusion: e.target.value })}
                  aria-label="Final takeaway"
                  className="-mx-2"
                />
              ) : (
                <p className="text-sm leading-relaxed">{renderInline(outline.conclusion)}</p>
              )}
            </div>
          ) : null}
          {outline.researchQuestions.length || editing ? (
            <div className="space-y-1.5 rounded-xl border border-border p-4">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                <HelpCircle className="h-3 w-3" />
                Questions to research
              </p>
              <EditableList
                items={outline.researchQuestions}
                editing={editing}
                onChange={(researchQuestions) => onChange({ ...outline, researchQuestions })}
                label="Research question"
                addLabel="Add question"
                bulletClass="bg-muted-foreground/50"
              />
            </div>
          ) : null}
        </footer>
      ) : null}
    </article>
  )
}

function Field({ label, value, editing, onChange }: { label: string; value: string; editing: boolean; onChange: (v: string) => void }) {
  return (
    <div className="space-y-1">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      {editing ? (
        <AutoTextarea value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} className="-mx-2" />
      ) : (
        <p className="text-sm leading-relaxed">{renderInline(value)}</p>
      )}
    </div>
  )
}

function EditableList({
  items,
  editing,
  onChange,
  label,
  addLabel,
  bulletClass,
  small,
}: {
  items: string[]
  editing: boolean
  onChange: (items: string[]) => void
  label: string
  addLabel: string
  bulletClass: string
  small?: boolean
}) {
  const visible = editing ? items : items.filter((x) => x.trim())
  if (!editing && !visible.length) return null
  return (
    <div className="space-y-1">
      <ul className={cn("space-y-1.5", small ? "text-[13px]" : "text-sm")}>
        {visible.map((item, i) => (
          <li key={i} className="flex items-start gap-2.5">
            <span className={cn("mt-[0.6em] h-1.5 w-1.5 shrink-0 rounded-full", bulletClass)} aria-hidden="true" />
            {editing ? (
              <>
                <AutoTextarea
                  value={item}
                  onChange={(e) => onChange(items.map((x, j) => (j === i ? e.target.value : x)))}
                  aria-label={`${label} ${i + 1}`}
                  className={cn("-my-1 flex-1", small && "text-[13px]")}
                />
                <button
                  type="button"
                  onClick={() => onChange(items.filter((_, j) => j !== i))}
                  className="mt-0.5 rounded p-1 text-muted-foreground hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  aria-label={`Remove ${label.toLowerCase()} ${i + 1}`}
                >
                  <X className="h-3 w-3" />
                </button>
              </>
            ) : (
              <span className="leading-relaxed">{renderInline(item)}</span>
            )}
          </li>
        ))}
      </ul>
      {editing ? (
        <button
          type="button"
          onClick={() => onChange([...items, ""])}
          className="ml-4 inline-flex items-center gap-1 rounded px-1 py-0.5 text-xs text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Plus className="h-3 w-3" />
          {addLabel}
        </button>
      ) : null}
    </div>
  )
}
