import type { Run } from "@/lib/citations/types"

/** Render formatted runs, italics as <i>. */
export function RunsText({ runs }: { runs: Run[] }) {
  return (
    <>
      {runs.map((r, i) => (r.italic ? <i key={i}>{r.text}</i> : <span key={i}>{r.text}</span>))}
    </>
  )
}

/** Serif stack for the paper-like reference preview. */
export const REFERENCE_FONT: React.CSSProperties = {
  fontFamily: 'ui-serif, Georgia, Cambria, "Times New Roman", Times, serif',
}
