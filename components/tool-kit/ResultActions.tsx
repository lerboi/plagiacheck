"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Check, ChevronDown, Copy, Download, FileText, Send } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useToast } from "@/hooks/use-toast"
import { copyToClipboard, downloadBlob, downloadText } from "@/lib/files/download"
import { stageHandoff } from "@/lib/handoff"
import { cn } from "@/lib/utils"

/** Tools that accept text handed over from another tool. */
export const SEND_TARGETS = [
  { href: "/plagiarism-checker", label: "Plagiarism Checker" },
  { href: "/ai-detector", label: "AI Detector" },
  { href: "/grammar-checker", label: "Grammar Checker" },
  { href: "/paraphraser", label: "Paraphraser" },
  { href: "/ai-humanizer", label: "AI Humanizer" },
  { href: "/summarizer", label: "Summarizer" },
  { href: "/word-counter", label: "Word Counter" },
  { href: "/flashcards", label: "Flashcard Generator" },
  { href: "/quiz-generator", label: "Quiz Generator" },
  { href: "/essay-outliner", label: "Essay Outliner" },
  { href: "/concept-explainer", label: "Concept Explainer" },
  { href: "/infographic-generator", label: "Infographic Generator" },
  { href: "/chart-generator", label: "Chart Generator" },
  { href: "/text-to-speech", label: "Text to Speech" },
] as const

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

  const targets = SEND_TARGETS.filter((t) => !excludeTargets.includes(t.href))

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
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Open this text in…</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {targets.map((t) => (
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
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </div>
  )
}
