"use client"

import { useEffect, useRef, useState } from "react"
import { ArrowUp, Building2, Plus, User, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { Contributor } from "@/lib/citations/types"

interface AuthorsEditorProps {
  value: Contributor[]
  onChange: (value: Contributor[]) => void
  label: string
}

/**
 * Rows of people (first and last name) or organisations. Enter in a row
 * adds the next author; the person/organisation toggle sits on the left.
 */
export function AuthorsEditor({ value, onChange, label }: AuthorsEditorProps) {
  const rows = value.length ? value : [{ kind: "person" as const, given: "", family: "" }]
  const [focusRow, setFocusRow] = useState<number | null>(null)
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (focusRow === null) return
    const el = listRef.current?.querySelector<HTMLInputElement>(`[data-row="${focusRow}"] input`)
    el?.focus()
    setFocusRow(null)
  }, [focusRow])

  const set = (i: number, patch: Partial<Contributor>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  const add = (kind: Contributor["kind"], at = rows.length) => {
    const next = [...rows]
    next.splice(at, 0, kind === "org" ? { kind: "org", name: "" } : { kind: "person", given: "", family: "" })
    onChange(next)
    setFocusRow(at)
  }
  const remove = (i: number) => {
    const next = rows.filter((_, j) => j !== i)
    onChange(next.length ? next : [{ kind: "person", given: "", family: "" }])
  }
  const moveUp = (i: number) => {
    if (i === 0) return
    const next = [...rows]
    ;[next[i - 1], next[i]] = [next[i], next[i - 1]]
    onChange(next)
  }
  const toggleKind = (i: number) => {
    const r = rows[i]
    if (r.kind === "person") set(i, { kind: "org", name: [r.given, r.family].filter(Boolean).join(" "), given: undefined, family: undefined })
    else {
      const words = (r.name ?? "").trim().split(/\s+/)
      set(i, { kind: "person", given: words.slice(0, -1).join(" "), family: words[words.length - 1] ?? "", name: undefined })
    }
  }
  const onKeyDown = (i: number) => (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault()
      add(rows[i].kind, i + 1)
    }
  }

  return (
    <fieldset className="space-y-2">
      <legend className="mb-1.5 text-xs font-medium text-muted-foreground">{label}s</legend>
      <div ref={listRef} className="space-y-2">
        {rows.map((r, i) => (
          <div key={i} data-row={i} className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-9 w-9 shrink-0 text-muted-foreground"
              onClick={() => toggleKind(i)}
              aria-label={r.kind === "person" ? `${label} ${i + 1} is a person. Switch to organisation` : `${label} ${i + 1} is an organisation. Switch to person`}
              title={r.kind === "person" ? "Person (switch to organisation)" : "Organisation (switch to person)"}
            >
              {r.kind === "person" ? <User className="h-3.5 w-3.5" /> : <Building2 className="h-3.5 w-3.5" />}
            </Button>
            {r.kind === "person" ? (
              <>
                <Input
                  value={r.given ?? ""}
                  onChange={(e) => set(i, { given: e.target.value })}
                  onKeyDown={onKeyDown(i)}
                  placeholder="First name(s)"
                  aria-label={`${label} ${i + 1} first and middle names`}
                  autoComplete="off"
                  className="min-w-0 flex-1"
                />
                <Input
                  value={r.family ?? ""}
                  onChange={(e) => set(i, { family: e.target.value })}
                  onKeyDown={onKeyDown(i)}
                  placeholder="Last name"
                  aria-label={`${label} ${i + 1} last name`}
                  autoComplete="off"
                  className="min-w-0 flex-1"
                />
              </>
            ) : (
              <Input
                value={r.name ?? ""}
                onChange={(e) => set(i, { name: e.target.value })}
                onKeyDown={onKeyDown(i)}
                placeholder="Organisation, e.g. World Health Organization"
                aria-label={`${label} ${i + 1} organisation name`}
                autoComplete="off"
                className="min-w-0 flex-1"
              />
            )}
            {rows.length > 1 ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="hidden h-9 w-8 shrink-0 text-muted-foreground sm:inline-flex"
                onClick={() => moveUp(i)}
                disabled={i === 0}
                aria-label={`Move ${label.toLowerCase()} ${i + 1} up`}
              >
                <ArrowUp className="h-3.5 w-3.5" />
              </Button>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-9 w-8 shrink-0 text-muted-foreground"
              onClick={() => remove(i)}
              aria-label={`Remove ${label.toLowerCase()} ${i + 1}`}
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-1">
        <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => add("person")}>
          <Plus className="mr-1 h-3 w-3" />
          Add person
        </Button>
        <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => add("org")}>
          <Plus className="mr-1 h-3 w-3" />
          Add organisation
        </Button>
      </div>
    </fieldset>
  )
}
