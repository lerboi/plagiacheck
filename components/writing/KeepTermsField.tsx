"use client"

import { Input } from "@/components/ui/input"
import { MAX_KEEP_TERMS, parseTerms } from "@/lib/writing/terms"

/** Comma-separated "keep these words exactly" input for the rewriting tools. */
export function KeepTermsField({ id, value, onChange }: { id: string; value: string; onChange: (value: string) => void }) {
  const count = parseTerms(value).length
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-xs font-medium text-muted-foreground">
        Keep unchanged <span className="font-normal">(optional)</span>
      </label>
      <Input
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="e.g. photosynthesis, ATP, Krebs cycle"
        className="h-8 text-sm"
        aria-describedby={`${id}-hint`}
        autoComplete="off"
      />
      <p id={`${id}-hint`} className="text-[11px] text-muted-foreground">
        {count
          ? `${count} term${count === 1 ? "" : "s"} will be copied exactly${count >= MAX_KEEP_TERMS ? ` (limit ${MAX_KEEP_TERMS})` : ""}.`
          : "Names, terms or quotes to leave exactly as written, separated by commas."}
      </p>
    </div>
  )
}
