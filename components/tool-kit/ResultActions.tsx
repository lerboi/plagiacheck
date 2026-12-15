"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Check, ChevronDown, Copy, Download, FileText, Send } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useToast } from "@/hooks/use-toast"
import { copyToClipboard, downloadBlob, downloadText } from "@/lib/files/download"
import { stageHandoff } from "@/lib/handoff"
import { cn } from "@/lib/utils"

interface SendTarget {
  href: string
  label: string
}

/** Tools that accept text handed over from another tool, grouped for the "Use in" menu. */
export const SEND_TARGET_GROUPS: readonly { label: string; targets: readonly SendTarget[] }[] = [
  {
    label: "Check",
    targets: [
      { href: "/plagiarism-checker", label: "Plagiarism Checker" },
      { href: "/ai-detector", label: "AI Detector" },
      { href: "/grammar-checker", label: "Grammar Checker" },
      { href: "/word-counter", label: "Word Counter" },
    ],
  },
  {
    label: "Rewrite",
    targets: [
      { href: "/paraphraser", label: "Paraphraser" },
      { href: "/ai-humanizer", label: "AI Humanizer" },
      { href: "/summarizer", label: "Summarizer" },
      { href: "/voice-to-essay", label: "Voice to Essay" },
      { href: "/audio-summarizer", label: "Audio Summarizer" },
    ],
  },
  {
    label: "Study",
    targets: [
      { href: "/flashcards", label: "Flashcard Generator" },
      { href: "/quiz-generator", label: "Quiz Generator" },
      { href: "/essay-outliner", label: "Essay Outliner" },
      { href: "/concept-explainer", label: "Concept Explainer" },
    ],
  },
  {
    label: "Visualise and listen",
    targets: [
      { href: "/infographic-generator", label: "Infographic Generator" },
      { href: "/chart-generator", label: "Chart Generator" },
      { href: "/thumbnail-generator", label: "Thumbnail Generator" },
      { href: "/text-to-speech", label: "Text to Speech" },
    ],
  },
]

export const SEND_TARGETS: readonly SendTarget[] = SEND_TARGET_GROUPS.flatMap((g) => g.targets)

interface ResultActionsProps {
  /** The text to copy / download / send. */
  text: string
  /** Base file name without extension. */
  fileName: string
  /** Treat `text` as light Markdown (headings, lists, bold) when building .docx. */
  markdown?: boolean
  /** Title for the Word document. */
  docTitle?: string
  /** Hide "Send to" targets (e.g. the current tool). */
  excludeTargets?: string[]
  showSend?: boolean
  className?: string
}

/** Copy, download (.txt / .docx) and "send to another tool" for any text result. */
export function ResultActions({
  text,
  fileName,
  markdown = false,
  docTitle,
  excludeTargets = [],
  showSend = true,
  className,
}: ResultActionsProps) {
  const [copied, setCopied] = useState(false)
  const { toast } = useToast()
  const router = useRouter()
  const disabled = !text.trim()

  const copy = async () => {
    const ok = await copyToClipboard(text)
    if (ok) {
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    } else {
      toast({ title: "Copy failed", description: "Select the text and copy it manually.", variant: "destructive" })
    }
  }

  const docx = async () => {
    try {
      const { blocksToDocx } = await import("@/lib/files/docx-build")
      const { blocksFromMarkdown } = await import("@/lib/files/doc-model")
      const blocks = markdown
        ? blocksFromMarkdown(text)
        : text
            .split(/\n{2,}/)
            .map((p) => p.trim())
            .filter(Boolean)
            .map((p) => ({ type: "paragraph" as const, runs: [{ text: p.replace(/\n/g, " ") }] }))
      const blob = await blocksToDocx(blocks, { title: docTitle, titleHeading: !!docTitle })
      downloadBlob(blob, `${fileName}.docx`)
    } catch {
      toast({ title: "Couldn't build the Word file", variant: "destructive" })
    }
  }

  const groups = SEND_TARGET_GROUPS.map((g) => ({
    label: g.label,
    targets: g.targets.filter((t) => !excludeTargets.includes(t.href)),
  })).filter((g) => g.targets.length > 0)
  const targets = groups.flatMap((g) => g.targets)

  return (
    <div className={cn("flex flex-wrap items-center gap-1", className)}>
      <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={copy} disabled={disabled}>
        {copied ? <Check className="mr-1 h-3 w-3 text-emerald-500" /> : <Copy className="mr-1 h-3 w-3" />}
        {copied ? "Copied" : "Copy"}
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="sm" className="h-7 text-xs" disabled={disabled}>
            <Download className="mr-1 h-3 w-3" />
            Download
            <ChevronDown className="ml-0.5 h-3 w-3 opacity-60" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuItem onSelect={() => void docx()}>
            <FileText className="mr-2 h-3.5 w-3.5" />
            Word document (.docx)
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => downloadText(text, `${fileName}.txt`)}>
            <FileText className="mr-2 h-3.5 w-3.5" />
            Plain text (.txt)
          </DropdownMenuItem>
          {markdown ? (
            <DropdownMenuItem onSelect={() => downloadText(text, `${fileName}.md`, "text/markdown")}>
              <FileText className="mr-2 h-3.5 w-3.5" />
              Markdown (.md)
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      {showSend && targets.length ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="sm" className="h-7 text-xs" disabled={disabled}>
              <Send className="mr-1 h-3 w-3" />
              Use in
              <ChevronDown className="ml-0.5 h-3 w-3 opacity-60" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56 max-h-[min(30rem,var(--radix-dropdown-menu-content-available-height))] overflow-y-auto">
            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Open this text in…</DropdownMenuLabel>
            {groups.map((g) => (
              <DropdownMenuGroup key={g.label}>
                <DropdownMenuSeparator />
                <DropdownMenuLabel className="py-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground/80">
                  {g.label}
                </DropdownMenuLabel>
                {g.targets.map((t) => (
                  <DropdownMenuItem
                    key={t.href}
                    onSelect={() => {
                      stageHandoff(t.href, text)
                      router.push(t.href)
                    }}
                  >
                    {t.label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuGroup>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </div>
  )
}
