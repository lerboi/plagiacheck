"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import type { PDFDocumentProxy } from "pdfjs-dist"

import { useToast } from "@/hooks/use-toast"
import { formatBytes } from "@/lib/files/format"

export type OpenPhase = "idle" | "opening" | "password" | "ready"

export function isPdfFile(file: File): boolean {
  return /\.pdf$/i.test(file.name) || file.type === "application/pdf"
}

/**
 * Open one PDF with pdf.js, including the password step. The document is
 * destroyed when another file is opened, on reset and on unmount.
 */
export function useSinglePdf({
  maxSize,
  wrongTypeHint,
  onOpened,
}: {
  maxSize: number
  /** Second line of the "That's not a PDF" toast. */
  wrongTypeHint: string
  onOpened?: (doc: PDFDocumentProxy) => void
}) {
  const { toast } = useToast()
  const [phase, setPhase] = useState<OpenPhase>("idle")
  const [file, setFile] = useState<File | null>(null)
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null)
  const [wrongPassword, setWrongPassword] = useState(false)
  const [unlocking, setUnlocking] = useState(false)
  /** Opened with a password or carries an /Encrypt entry (pdf-lib can't copy it). */
  const [encrypted, setEncrypted] = useState(false)
  const docRef = useRef<PDFDocumentProxy | null>(null)
  const openId = useRef(0)
  const onOpenedRef = useRef(onOpened)
  onOpenedRef.current = onOpened

  useEffect(
    () => () => {
      openId.current++
      void docRef.current?.destroy()
      docRef.current = null
    },
    [],
  )

  const reset = useCallback(() => {
    openId.current++
    void docRef.current?.destroy()
    docRef.current = null
    setDoc(null)
    setFile(null)
    setWrongPassword(false)
    setUnlocking(false)
    setEncrypted(false)
    setPhase("idle")
  }, [])

  const open = async (f: File, password?: string) => {
    const id = ++openId.current
    if (password) setUnlocking(true)
    else setPhase("opening")
    try {
      const [{ openPdf }, { looksEncrypted }] = await Promise.all([import("@/lib/files/pdf"), import("@/lib/pdf-tools/sniff")])
      const bytes = new Uint8Array(await f.arrayBuffer())
      const next = await openPdf(bytes, password)
      if (id !== openId.current) {
        void next.destroy()
        return
      }
      void docRef.current?.destroy()
      docRef.current = next
      setDoc(next)
      setEncrypted(!!password || looksEncrypted(bytes))
      setWrongPassword(false)
      setPhase("ready")
      onOpenedRef.current?.(next)
    } catch (error) {
      if (id !== openId.current) return
      const { PdfPasswordError } = await import("@/lib/files/pdf")
      if (error instanceof PdfPasswordError) {
        setWrongPassword(error.incorrect)
        setPhase("password")
        return
      }
      toast({
        title: "Couldn't open this PDF",
        description: error instanceof Error ? error.message : undefined,
        variant: "destructive",
      })
      reset()
    } finally {
      if (id === openId.current) setUnlocking(false)
    }
  }

  const onFiles = (files: File[]) => {
    const f = files[0]
    if (!f) return
    if (!isPdfFile(f)) {
      toast({ title: "That's not a PDF", description: wrongTypeHint, variant: "destructive" })
      return
    }
    if (f.size > maxSize) {
      toast({ title: "File too large", description: `PDFs up to ${formatBytes(maxSize)} are supported.`, variant: "destructive" })
      return
    }
    // Close the current document straight away; the new one replaces it.
    void docRef.current?.destroy()
    docRef.current = null
    setDoc(null)
    setFile(f)
    setEncrypted(false)
    void open(f)
  }

  const unlock = (password: string) => {
    if (file) void open(file, password)
  }

  return { phase, file, doc, docRef, wrongPassword, unlocking, encrypted, onFiles, unlock, reset }
}
