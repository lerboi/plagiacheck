"use client"

import { memo, useCallback } from "react"

import { cn } from "@/lib/utils"
import { formatClock, type TranscriptSegment } from "@/lib/voice/transcript"

import { AutoTextarea } from "./controls"

/** Index of the paragraph being played at `time`, or -1. */
export function activeSegmentIndex(segments: TranscriptSegment[], time: number | null): number {
  if (time === null || !segments.length) return -1
  let found = -1
  for (let i = 0; i < segments.length; i++) {
    const start = segments[i].start
    if (start === null) continue
    if (start <= time + 0.25) found = i
    else break
  }
  return found
}

interface RowProps {
  index: number
  segment: TranscriptSegment
  showTimestamps: boolean
  hours: boolean
  active: boolean
  disabled?: boolean
  onSeek?: (sec: number) => void
  onChange: (index: number, text: string) => void
}

const Row = memo(function Row({ index, segment, showTimestamps, hours, active, disabled, onSeek, onChange }: RowProps) {
  const stamp = segment.start !== null ? formatClock(segment.start, hours) : null
  return (
    <div
      className={cn(
        "group grid gap-x-3 rounded-lg px-2 py-1.5 transition-colors",
        showTimestamps ? "grid-cols-[3.75rem_minmax(0,1fr)]" : "grid-cols-1",
        active ? "bg-accent/60" : "hover:bg-accent/30",
      )}
    >
      {showTimestamps ? (
        stamp && onSeek ? (
          <button
            type="button"
            onClick={() => onSeek(segment.start ?? 0)}
            className="h-6 self-start rounded px-1 text-left font-mono text-xs tabular-nums text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={`Play from ${stamp}`}
            title="Play from here"
          >
            {stamp}
          </button>
        ) : (
          <span className="h-6 px-1 font-mono text-xs leading-6 tabular-nums text-muted-foreground">{stamp ?? ""}</span>
        )
      ) : null}
      <div className="min-w-0">
        {segment.speaker ? <p className="mb-0.5 text-[11px] font-medium text-muted-foreground">{segment.speaker}</p> : null}
        <AutoTextarea
          value={segment.text}
          disabled={disabled}
          onChange={(e) => onChange(index, e.target.value)}
          aria-label={stamp ? `Transcript at ${stamp}` : `Transcript paragraph ${index + 1}`}
          spellCheck
          className="block w-full resize-none overflow-hidden rounded-md border-0 bg-transparent p-1 text-base leading-relaxed sm:text-sm shadow-none focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        />
      </div>
    </div>
  )
})

interface TranscriptEditorProps {
  segments: TranscriptSegment[]
  onSegmentsChange: (updater: (prev: TranscriptSegment[]) => TranscriptSegment[]) => void
  showTimestamps: boolean
  /** Use H:MM:SS when the recording is an hour or longer. */
  hours: boolean
  /** Current playback position, to highlight the paragraph being heard. */
  currentTime: number | null
  onSeek?: (sec: number) => void
  disabled?: boolean
}

/**
 * Paragraph-by-paragraph transcript editor. Each paragraph keeps its start
 * time, so edits survive in the subtitle and timestamped exports, and a
 * timestamp click plays the audio from there.
 */
export function TranscriptEditor({
  segments,
  onSegmentsChange,
  showTimestamps,
  hours,
  currentTime,
  onSeek,
  disabled,
}: TranscriptEditorProps) {
  const active = activeSegmentIndex(segments, currentTime)
  const onChange = useCallback(
    (index: number, text: string) => {
      onSegmentsChange((prev) => prev.map((s, i) => (i === index ? { ...s, text } : s)))
    },
    [onSegmentsChange],
  )

  return (
    <div className="space-y-0.5">
      {segments.map((segment, i) => (
        <Row
          key={i}
          index={i}
          segment={segment}
          showTimestamps={showTimestamps && segment.start !== null}
          hours={hours}
          active={i === active}
          disabled={disabled}
          onSeek={onSeek}
          onChange={onChange}
        />
      ))}
    </div>
  )
}
