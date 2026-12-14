"use client"

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react"
import { createPortal } from "react-dom"
import { AnimatePresence, motion } from "framer-motion"
import * as Menu from "@radix-ui/react-dropdown-menu"
import { AlertCircle, Check, ChevronsUpDown, Loader2, X } from "lucide-react"
import type { PlagiaAiPreferences } from "@/lib/plagia-ai/preferences"
import { cn } from "@/lib/utils"

export type PreferencesSaveStatus = "idle" | "saving" | "saved" | "error"

type Option = { value: string; label: string; hint: string }

const AUTO: Option = { value: "auto", label: "Auto", hint: "PlagiaAI decides for each request" }

const PARAPHRASE_MODES: Option[] = [
  { value: "standard", label: "Standard", hint: "Balanced rewording" },
  { value: "fluency", label: "Fluency", hint: "Smoother, more natural flow" },
  { value: "formal", label: "Formal", hint: "Polished and professional" },
  { value: "simple", label: "Simple", hint: "Plain words, short sentences" },
  { value: "creative", label: "Creative", hint: "Freer and more expressive" },
  { value: "academic", label: "Academic", hint: "Scholarly register" },
]

const HUMANIZER_TONES: Option[] = [
  { value: "casual", label: "Casual", hint: "Relaxed and conversational" },
  { value: "professional", label: "Professional", hint: "Clear and businesslike" },
  { value: "academic", label: "Academic", hint: "Measured and scholarly" },
  { value: "creative", label: "Creative", hint: "Vivid and expressive" },
  { value: "friendly", label: "Friendly", hint: "Warm and approachable" },
]

const LENGTH_PRESETS = [
  { key: "short", label: "Short", value: 20 },
  { key: "medium", label: "Medium", value: 40 },
  { key: "long", label: "Long", value: 60 },
] as const

const LENGTH_OPTIONS: Option[] = [
  { value: "auto", label: "Auto", hint: "A length that fits the text" },
  ...LENGTH_PRESETS.map((p) => ({ value: p.key, label: p.label, hint: `About ${p.value}% of the original` })),
  { value: "custom", label: "Custom", hint: "Pick an exact percentage" },
]

/** Keys that shape PlagiaAI's output (as opposed to confirmation settings). */
const STYLE_KEYS = ["paraphraseMode", "humanizerTone", "summaryLengthPercent"] as const

/** How many output preferences are set: shown as a badge on the trigger. */
export function countStylePreferences(prefs: PlagiaAiPreferences): number {
  return STYLE_KEYS.filter((k) => prefs[k] !== undefined).length
}

/** One-line description of the active preferences, for the trigger's tooltip. */
export function describePreferences(prefs: PlagiaAiPreferences): string {
  const parts: string[] = []
  const mode = PARAPHRASE_MODES.find((m) => m.value === prefs.paraphraseMode)
  if (mode) parts.push(`${mode.label} paraphrasing`)
  const tone = HUMANIZER_TONES.find((t) => t.value === prefs.humanizerTone)
  if (tone) parts.push(`${tone.label.toLowerCase()} tone`)
  if (typeof prefs.summaryLengthPercent === "number") parts.push(`${prefs.summaryLengthPercent}% summaries`)
  return parts.length ? `Preferences: ${parts.join(", ")}` : "Preferences"
}

/**
 * Anchored popover on desktop, bottom sheet on phones. Rendered in a portal
 * so the composer's backdrop blur (which creates a stacking context) can't
 * trap it underneath the suggestion chips or the chat thread.
 */
export function PreferencesPopover({
  open,
  anchorRef,
  onClose,
  children,
}: {
  open: boolean
  anchorRef: RefObject<HTMLElement | null>
  onClose: () => void
  children: ReactNode
}) {
  const panelRef = useRef<HTMLDivElement>(null)
  const [mounted, setMounted] = useState(false)
  const [isSheet, setIsSheet] = useState(false)
  const [pos, setPos] = useState<{
    left: number
    width: number
    maxHeight: number
    top?: number
    bottom?: number
  } | null>(null)

  // Know the layout before the panel opens, so the first frame animates
  // with the right variant.
  useEffect(() => {
    setMounted(true)
    const check = () => setIsSheet(window.innerWidth < 640)
    check()
    window.addEventListener("resize", check)
    return () => window.removeEventListener("resize", check)
  }, [])

  // Place the panel above the trigger when there is room (the composer is
  // usually at the bottom of the screen), otherwise below. Anchoring with
  // `bottom` when above means the panel grows upward as sections expand.
  useLayoutEffect(() => {
    if (!open) {
      setPos(null)
      return
    }
    const place = () => {
      const vw = window.innerWidth
      const vh = window.innerHeight
      const sheet = vw < 640
      setIsSheet(sheet)
      const anchor = anchorRef.current
      if (sheet || !anchor) {
        setPos(null)
        return
      }
      const r = anchor.getBoundingClientRect()
      const gap = 8
      const margin = 12
      const width = Math.min(360, vw - margin * 2)
      const left = Math.min(Math.max(margin, r.left - 8), vw - width - margin)
      const spaceAbove = r.top - gap - margin
      const spaceBelow = vh - r.bottom - gap - margin
      const natural = panelRef.current?.scrollHeight ?? 400
      const above = spaceAbove >= natural || (spaceBelow < natural && spaceAbove > spaceBelow)
      setPos(
        above
          ? { left, width, maxHeight: Math.max(220, spaceAbove), bottom: vh - r.top + gap }
          : { left, width, maxHeight: Math.max(220, spaceBelow), top: r.bottom + gap },
      )
    }
    place()
    window.addEventListener("resize", place)
    window.addEventListener("scroll", place, true)
    return () => {
      window.removeEventListener("resize", place)
      window.removeEventListener("scroll", place, true)
    }
  }, [open, anchorRef])

  // Escape closes and hands focus back to the trigger; a press anywhere
  // outside the panel (and not on the trigger, which toggles) closes too.
  useEffect(() => {
    if (!open) return
    // A value menu opened from inside the panel renders in its own portal;
    // let it handle its own Escape and clicks.
    const menuOpen = () => !!document.querySelector("[data-plagia-prefs-menu]")
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || menuOpen()) return
      e.stopPropagation()
      onClose()
      anchorRef.current?.focus()
    }
    const onPointer = (e: PointerEvent) => {
      const target = e.target as Node
      if (panelRef.current?.contains(target)) return
      if (anchorRef.current?.contains(target)) return
      if ((target as Element).closest?.("[data-radix-popper-content-wrapper]")) return
      onClose()
    }
    window.addEventListener("keydown", onKey)
    window.addEventListener("pointerdown", onPointer)
    return () => {
      window.removeEventListener("keydown", onKey)
      window.removeEventListener("pointerdown", onPointer)
    }
  }, [open, onClose, anchorRef])

  useEffect(() => {
    if (open) panelRef.current?.focus({ preventScroll: true })
  }, [open])

  if (!mounted) return null

  return createPortal(
    <AnimatePresence>
      {open && isSheet && (
        <motion.div
          key="sheet-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="fixed inset-0 z-[60] bg-black/40"
          aria-hidden="true"
        />
      )}
      {open && (
        <motion.div
          key="panel"
          ref={panelRef}
          role="dialog"
          aria-modal={isSheet ? true : undefined}
          aria-labelledby="plagia-ai-prefs-title"
          tabIndex={-1}
          initial={isSheet ? { opacity: 1, scale: 1, y: "100%" } : { opacity: 0, scale: 0.98, y: 0 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={isSheet ? { opacity: 1, scale: 1, y: "100%" } : { opacity: 0, scale: 0.98, y: 0 }}
          transition={{ duration: isSheet ? 0.22 : 0.12, ease: "easeOut" }}
          className={cn(
            "fixed z-[61] overflow-y-auto border border-border bg-popover text-popover-foreground outline-none",
            isSheet
              ? "inset-x-0 bottom-0 max-h-[85svh] rounded-t-2xl pb-[env(safe-area-inset-bottom)] shadow-2xl"
              : "w-[360px] rounded-2xl shadow-[0_16px_48px_-16px_rgba(0,0,0,0.35)]",
            !isSheet && !pos && "invisible",
          )}
          style={
            !isSheet && pos
              ? {
                  left: pos.left,
                  width: pos.width,
                  maxHeight: pos.maxHeight,
                  top: pos.top,
                  bottom: pos.bottom,
                  transformOrigin: pos.bottom !== undefined ? "bottom left" : "top left",
                }
              : undefined
          }
        >
          {isSheet && <div aria-hidden="true" className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-muted-foreground/30" />}
          {children}
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}

export function PreferencesPanel({
  prefs,
  status,
  onChange,
  onRetry,
  askBeforeSpending,
  onAskBeforeSpendingChange,
  onClose,
}: {
  prefs: PlagiaAiPreferences
  status: PreferencesSaveStatus
  onChange: (next: PlagiaAiPreferences) => void
  onRetry: () => void
  /** Device-level: false once the user picked "Don't ask again" on a cost card. */
  askBeforeSpending: boolean
  onAskBeforeSpendingChange: (ask: boolean) => void
  onClose: () => void
}) {
  const set = <K extends keyof PlagiaAiPreferences>(key: K, value: PlagiaAiPreferences[K] | undefined) => {
    const next = { ...prefs }
    if (value === undefined) delete next[key]
    else next[key] = value
    onChange(next)
  }

  // Summary length: Auto, three presets, or Custom (reveals a fine slider).
  // A saved value that isn't a preset opens straight into Custom.
  const length = prefs.summaryLengthPercent
  const matchingPreset = LENGTH_PRESETS.find((p) => p.value === length)
  const [customLength, setCustomLength] = useState(typeof length === "number" && !matchingPreset)
  const lengthKey =
    length === undefined ? "auto" : customLength || !matchingPreset ? "custom" : matchingPreset.key

  const hasStylePrefs = countStylePreferences(prefs) > 0

  return (
    <div className="text-sm">
      <div className="flex items-start justify-between gap-3 px-4 pt-4">
        <div>
          <h2 id="plagia-ai-prefs-title" className="text-[15px] font-semibold tracking-[-0.01em]">
            Preferences
          </h2>
          <p className="mt-0.5 text-[12.5px] leading-snug text-muted-foreground">
            Used on every request unless your message says otherwise.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="-mr-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          aria-label="Close preferences"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="px-4 py-3">
        <SettingRow label="Paraphrase mode">
          <ValueMenu
            label="Paraphrase mode"
            value={prefs.paraphraseMode ?? "auto"}
            options={[AUTO, ...PARAPHRASE_MODES]}
            onSelect={(v) => set("paraphraseMode", v === "auto" ? undefined : (v as PlagiaAiPreferences["paraphraseMode"]))}
          />
        </SettingRow>
        <SettingRow label="Humanizer tone">
          <ValueMenu
            label="Humanizer tone"
            value={prefs.humanizerTone ?? "auto"}
            options={[AUTO, ...HUMANIZER_TONES]}
            onSelect={(v) => set("humanizerTone", v === "auto" ? undefined : (v as PlagiaAiPreferences["humanizerTone"]))}
          />
        </SettingRow>
        <SettingRow label="Summary length">
          <ValueMenu
            label="Summary length"
            value={lengthKey}
            display={lengthKey === "custom" && typeof length === "number" ? `${length}%` : undefined}
            options={LENGTH_OPTIONS}
            onSelect={(v) => {
              if (v === "auto") {
                setCustomLength(false)
                set("summaryLengthPercent", undefined)
              } else if (v === "custom") {
                setCustomLength(true)
                if (length === undefined) set("summaryLengthPercent", 30)
              } else {
                setCustomLength(false)
                set("summaryLengthPercent", LENGTH_PRESETS.find((p) => p.key === v)?.value)
              }
            }}
          />
        </SettingRow>
        {lengthKey === "custom" && typeof length === "number" && (
          <div className="flex items-center gap-3 pb-2 pt-1">
            <span className="font-mono text-[11px] text-muted-foreground">10%</span>
            <input
              type="range"
              min={10}
              max={90}
              step={5}
              value={length}
              onChange={(e) => set("summaryLengthPercent", Number(e.target.value))}
              className="h-1.5 flex-1 cursor-pointer accent-[hsl(var(--brand))]"
              aria-label="Summary length, percent of the original"
            />
            <span className="font-mono text-[11px] text-muted-foreground">90%</span>
          </div>
        )}
      </div>

      <div className="space-y-3.5 border-t border-border px-4 py-3.5">
        <ToggleRow
          label="Ask before spending tokens"
          description="Confirm image-token runs and longer text runs first. Saved on this device."
          checked={askBeforeSpending}
          onChange={onAskBeforeSpendingChange}
        />
        {!askBeforeSpending && (
          <ToggleRow
            label="Still ask for image tokens"
            description="Keep confirming charts, infographics, thumbnails and image to text."
            checked={!!prefs.alwaysConfirmImageSpend}
            onChange={(v) => set("alwaysConfirmImageSpend", v || undefined)}
          />
        )}
      </div>

      <div className="flex min-h-[44px] items-center justify-between gap-3 border-t border-border px-4 py-2">
        <SaveStatus status={status} onRetry={onRetry} />
        {hasStylePrefs && (
          <button
            type="button"
            onClick={() => {
              setCustomLength(false)
              const next = { ...prefs }
              for (const k of STYLE_KEYS) delete next[k]
              onChange(next)
            }}
            className="text-xs font-medium text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline"
          >
            Reset to Auto
          </button>
        )}
      </div>
    </div>
  )
}

function SettingRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-1.5">
      <span className="text-[13px] font-medium">{label}</span>
      {children}
    </div>
  )
}

/** A compact value button that opens a menu of options, each with a hint. */
function ValueMenu({
  label,
  value,
  display,
  options,
  onSelect,
}: {
  label: string
  value: string
  /** Overrides the button text (e.g. "35%" for a custom length). */
  display?: string
  options: Option[]
  onSelect: (value: string) => void
}) {
  const current = options.find((o) => o.value === value)
  const isAuto = value === "auto"
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger
        aria-label={`${label}: ${display ?? current?.label ?? "Auto"}`}
        className={cn(
          "inline-flex h-8 min-w-[7.5rem] items-center justify-between gap-2 rounded-lg border border-border bg-background px-2.5 text-xs font-medium transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 data-[state=open]:bg-accent",
          isAuto ? "text-muted-foreground" : "text-foreground",
        )}
      >
        {display ?? current?.label ?? "Auto"}
        <ChevronsUpDown className="h-3.5 w-3.5 opacity-60" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          data-plagia-prefs-menu=""
          align="end"
          sideOffset={6}
          collisionPadding={12}
          className="z-[70] w-64 rounded-xl border border-border bg-popover p-1 text-popover-foreground shadow-lg data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95"
        >
          <Menu.RadioGroup value={value} onValueChange={onSelect}>
            {options.map((o) => (
              <Menu.RadioItem
                key={o.value}
                value={o.value}
                className="flex cursor-default select-none items-center justify-between gap-3 rounded-lg px-2.5 py-2 outline-none transition-colors data-[highlighted]:bg-accent"
              >
                <span className="min-w-0">
                  <span className="block text-[13px] font-medium">{o.label}</span>
                  <span className="block text-xs text-muted-foreground">{o.hint}</span>
                </span>
                <Menu.ItemIndicator>
                  <Check className="h-4 w-4 text-foreground" />
                </Menu.ItemIndicator>
              </Menu.RadioItem>
            ))}
          </Menu.RadioGroup>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  )
}

function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string
  description: string
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <span>
        <span className="block text-[13px] font-medium">{label}</span>
        <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">{description}</span>
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
          checked ? "bg-brand" : "bg-muted-foreground/30",
        )}
      >
        <span
          className={cn(
            "inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform",
            checked ? "translate-x-[18px]" : "translate-x-0.5",
          )}
        />
      </button>
    </div>
  )
}

function SaveStatus({ status, onRetry }: { status: PreferencesSaveStatus; onRetry: () => void }) {
  if (status === "saving") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground" role="status">
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
        Saving
      </span>
    )
  }
  if (status === "saved") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground" role="status">
        <Check className="h-3.5 w-3.5 text-emerald-500" />
        Saved to your account
      </span>
    )
  }
  if (status === "error") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-red-600 dark:text-red-400" role="alert">
        <AlertCircle className="h-3.5 w-3.5" />
        Couldn&apos;t save.
        <button type="button" onClick={onRetry} className="font-medium underline underline-offset-4">
          Retry
        </button>
      </span>
    )
  }
  return <span className="text-xs text-muted-foreground">Changes save automatically.</span>
}
