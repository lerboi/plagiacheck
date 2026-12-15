"use client"

import Link from "next/link"
import { motion } from "framer-motion"
import {
  Shield,
  Pencil,
  Bot,
  FileText,
  Layers,
  ArrowRight,
  type LucideIcon,
} from "lucide-react"
import { TOOL_COUNT } from "@/lib/tools-catalog"

interface ChipDef {
  label: string
  icon: LucideIcon
  color: string
  prefill: string
}

const CHIPS: ChipDef[] = [
  { label: "Check plagiarism", icon: Shield, color: "text-blue-500", prefill: "Check this text for plagiarism:\n\n" },
  { label: "Paraphrase", icon: Pencil, color: "text-cyan-500", prefill: "Paraphrase this in a formal tone:\n\n" },
  { label: "Detect AI", icon: Bot, color: "text-purple-500", prefill: "Is this text AI-generated?\n\n" },
  { label: "Summarize", icon: FileText, color: "text-green-500", prefill: "Summarize this in 3 bullet points:\n\n" },
  { label: "Make flashcards", icon: Layers, color: "text-lime-500", prefill: "Make flashcards from these notes:\n\n" },
]

interface SuggestionChipBarProps {
  onChipClick: (prefill: string) => void
}

const itemVariants = {
  initial: { opacity: 0, y: 6 },
  animate: { opacity: 1, y: 0 },
}

export function SuggestionChipBar({ onChipClick }: SuggestionChipBarProps) {
  return (
    <div
      role="group"
      aria-label="Suggested prompts"
      className="flex flex-wrap gap-2 justify-center"
    >
      {CHIPS.map(({ label, icon: Icon, color, prefill }, i) => (
        <motion.button
          key={label}
          type="button"
          onClick={() => onChipClick(prefill)}
          aria-label={label}
          variants={itemVariants}
          initial="initial"
          animate="animate"
          transition={{ duration: 0.2, delay: 0.05 + i * 0.035, ease: "easeOut" }}
          className="inline-flex items-center gap-2 h-9 px-3.5 rounded-full border border-border/80 bg-background/60 backdrop-blur text-[13px] text-muted-foreground shadow-sm hover:text-foreground hover:border-foreground/20 hover:bg-accent/60 transition-[background-color,border-color,color,transform] duration-150 motion-safe:hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
        >
          <Icon className={`h-3.5 w-3.5 ${color}`} aria-hidden="true" />
          <span>{label}</span>
        </motion.button>
      ))}
      <motion.div
        variants={itemVariants}
        initial="initial"
        animate="animate"
        transition={{ duration: 0.2, delay: 0.05 + CHIPS.length * 0.035, ease: "easeOut" }}
      >
        <Link
          href="/all-tools"
          className="group inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full text-[13px] font-medium text-foreground hover:bg-accent/60 transition-[background-color,transform] duration-150 motion-safe:hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
        >
          <span>All {TOOL_COUNT} tools</span>
          <ArrowRight className="h-3.5 w-3.5 transition-transform motion-safe:group-hover:translate-x-0.5" aria-hidden="true" />
        </Link>
      </motion.div>
    </div>
  )
}
