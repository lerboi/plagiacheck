"use client"

import { useEffect, useMemo } from "react"

import type { Block, Run } from "@/lib/files/doc-model"
import { cn } from "@/lib/utils"

function Runs({ runs }: { runs: Run[] }) {
  return (
    <>
      {runs.map((r, i) => {
        let node: React.ReactNode = r.text
        if (r.underline) node = <u>{node}</u>
        if (r.italic) node = <em>{node}</em>
        if (r.bold) node = <strong className="font-semibold">{node}</strong>
        return <span key={i}>{node}</span>
      })}
    </>
  )
}

/**
 * Paper-like preview of the document model (what the .docx will contain).
 * Renders at most `limit` blocks to stay fast on long documents.
 */
export function BlocksPreview({ blocks, limit = 250, className }: { blocks: Block[]; limit?: number; className?: string }) {
  const shown = blocks.slice(0, limit)
  const imageUrls = useMemo(
    () =>
      shown.map((b) =>
        b.type === "image" ? URL.createObjectURL(new Blob([b.data as BlobPart], { type: b.mime })) : null,
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [blocks, limit],
  )
  useEffect(() => () => imageUrls.forEach((u) => u && URL.revokeObjectURL(u)), [imageUrls])

  let ordinal = 0
  return (
    <div
      className={cn(
        "rounded-xl border border-border bg-white px-6 py-8 text-[14px] leading-relaxed text-neutral-900 shadow-sm sm:px-10",
        className,
      )}
      style={{ fontFamily: "Calibri, Carlito, 'Segoe UI', system-ui, sans-serif" }}
    >
      {shown.map((b, i) => {
        if (b.type !== "list-item" || !b.ordered) ordinal = 0
        switch (b.type) {
          case "heading": {
            const cls = b.level === 1 ? "text-2xl mt-6" : b.level === 2 ? "text-xl mt-5" : "text-base mt-4"
            return (
              <p key={i} className={cn("mb-2 font-semibold tracking-tight text-[#1f3864] first:mt-0", cls)}>
                <Runs runs={b.runs} />
              </p>
            )
          }
          case "paragraph":
            return (
              <p key={i} className="mb-3">
                <Runs runs={b.runs} />
              </p>
            )
          case "list-item": {
            if (b.ordered) ordinal++
            return (
              <div key={i} className="mb-1 flex gap-2" style={{ paddingLeft: `${(b.level + 1) * 18}px` }}>
                <span className="w-5 shrink-0 text-right text-neutral-500">{b.ordered ? `${ordinal}.` : "•"}</span>
                <span>
                  <Runs runs={b.runs} />
                </span>
              </div>
            )
          }
          case "image":
            return (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={i} src={imageUrls[i] ?? ""} alt="" className="mx-auto my-4 max-h-[420px] max-w-full border border-neutral-200" />
            )
          case "table":
            return (
              <table key={i} className="my-3 w-full border-collapse text-[13px]">
                <tbody>
                  {b.rows.map((row, r) => (
                    <tr key={r}>
                      {row.map((cell, c) => (
                        <td key={c} className="border border-neutral-300 px-2 py-1 align-top">
                          <Runs runs={cell} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          case "page-break":
            return <hr key={i} className="my-6 border-dashed border-neutral-300" />
        }
      })}
      {blocks.length > limit ? (
        <p className="mt-6 text-center text-xs text-neutral-500">
          Preview shows the first {limit} of {blocks.length} blocks. The download has everything.
        </p>
      ) : null}
    </div>
  )
}
