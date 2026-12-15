"use client"

import { useRef, useState } from "react"
import { FileUp, Loader2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { useToast } from "@/hooks/use-toast"
import { TEXT_IMPORT_ACCEPT } from "@/lib/files/extract-text"
import { cn } from "@/lib/utils"

interface ImportTextButtonProps {
  onText: (text: string, fileName: string) => void
  label?: string
  className?: string
  size?: "sm" | "default"
  disabled?: boolean
}

/**
 * "Import file" button for text tools: reads .txt, .md, .pdf, .docx, .rtf and
 * .html entirely in the browser and hands back plain text.
 */
export function ImportTextButton({ onText, label = "Import file", className, size = "sm", disabled }: ImportTextButtonProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const { toast } = useToast()

  const handle = async (file: File | undefined) => {
    if (!file) return
    setBusy(true)
    try {
      const { extractTextFromFile } = await import("@/lib/files/extract-text")
      const text = await extractTextFromFile(file)
      if (!text.trim()) throw new Error("That file has no text in it.")
      onText(text, file.name)
      toast({ title: "Imported", description: `${file.name} · ${text.split(/\s+/).filter(Boolean).length.toLocaleString()} words` })
    } catch (error) {
      toast({
        title: "Couldn't import that file",
        description: error instanceof Error ? error.message : "Try a .txt, .pdf or .docx file.",
        variant: "destructive",
      })
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept={TEXT_IMPORT_ACCEPT}
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          void handle(e.target.files?.[0])
          e.target.value = ""
        }}
      />
      <Button
        type="button"
        variant="ghost"
        size={size}
        disabled={disabled || busy}
        onClick={() => inputRef.current?.click()}
        className={cn(size === "sm" && "h-7 text-xs", className)}
        title="Import text from a .txt, .pdf or .docx file"
      >
        {busy ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : <FileUp className="mr-1 h-3 w-3" />}
        {busy ? "Reading…" : label}
      </Button>
    </>
  )
}
