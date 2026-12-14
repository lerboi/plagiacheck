import {
  Shield,
  Brain,
  Wand2,
  RefreshCw,
  FileText,
  CheckCircle2,
  Hash,
  Image,
  BarChart3,
  ImagePlus,
  PieChart,
  Mic,
  Volume2,
  FileEdit,
  FileAudio,
  Pen,
  ImageIcon,
  AudioLines,
  type LucideIcon,
} from "lucide-react"

/**
 * The single source of truth for the public tool catalogue: the nav
 * mega-menu, footer, /all-tools directory, home page and pricing page all
 * render from here. Adding a tool = add a page under app/<slug>/ and one
 * entry below.
 */

export type ToolCategoryKey = "writing" | "visual" | "voice"

export interface CatalogTool {
  slug: string
  name: string
  href: string
  icon: LucideIcon
  /** Three-to-five word blurb for menus. */
  short: string
  /** One-sentence description for cards and directories. */
  desc: string
  /** Tailwind text colour class for the icon. */
  color: string
  /** Tailwind background tint for the icon chip. */
  bgColor: string
  /** Tailwind ring/border tint, used for hover states. */
  ringColor: string
  /** HSL hue of the tool's accent, for tinted glows built in inline styles. */
  hue: number
  isFree?: boolean
  usesImageTokens?: boolean
}

export interface CatalogCategory {
  key: ToolCategoryKey
  label: string
  shortLabel: string
  blurb: string
  icon: LucideIcon
  color: string
  bgColor: string
  tools: CatalogTool[]
}

export const TOOL_CATEGORIES: CatalogCategory[] = [
  {
    key: "writing",
    label: "Writing Tools",
    shortLabel: "Writing",
    blurb: "Check, rewrite and polish text.",
    icon: Pen,
    color: "text-blue-500",
    bgColor: "bg-blue-500/10",
    tools: [
      {
        slug: "plagiarism-checker",
        name: "Plagiarism Checker",
        href: "/plagiarism-checker",
        icon: Shield,
        short: "Check for plagiarism",
        desc: "Flag copied or reused passages with sentence-level highlighting and a similarity score.",
        color: "text-blue-500",
        bgColor: "bg-blue-500/10",
        ringColor: "group-hover:border-blue-500/40",
        hue: 217,
      },
      {
        slug: "ai-detector",
        name: "AI Detector",
        href: "/ai-detector",
        icon: Brain,
        short: "Detect AI-written text",
        desc: "Spot AI-generated writing with a sentence-by-sentence confidence breakdown.",
        color: "text-purple-500",
        bgColor: "bg-purple-500/10",
        ringColor: "group-hover:border-purple-500/40",
        hue: 271,
      },
      {
        slug: "ai-humanizer",
        name: "AI Humanizer",
        href: "/ai-humanizer",
        icon: Wand2,
        short: "Make AI text human",
        desc: "Rewrite stiff, AI-flavoured text into natural writing — pick the tone and intensity.",
        color: "text-pink-500",
        bgColor: "bg-pink-500/10",
        ringColor: "group-hover:border-pink-500/40",
        hue: 330,
      },
      {
        slug: "paraphraser",
        name: "Paraphraser",
        href: "/paraphraser",
        icon: RefreshCw,
        short: "Rewrite your text",
        desc: "Rewrite text in six modes — standard, fluency, formal, simple, creative and academic.",
        color: "text-cyan-500",
        bgColor: "bg-cyan-500/10",
        ringColor: "group-hover:border-cyan-500/40",
        hue: 189,
      },
      {
        slug: "summarizer",
        name: "Summarizer",
        href: "/summarizer",
        icon: FileText,
        short: "Condense long text",
        desc: "Condense long text into a tight paragraph or bullet points, at the length you choose.",
        color: "text-green-500",
        bgColor: "bg-green-500/10",
        ringColor: "group-hover:border-green-500/40",
        hue: 142,
      },
      {
        slug: "grammar-checker",
        name: "Grammar Checker",
        href: "/grammar-checker",
        icon: CheckCircle2,
        short: "Fix grammar errors",
        desc: "Catch grammar, spelling and punctuation errors, each with a plain-English explanation.",
        color: "text-emerald-500",
        bgColor: "bg-emerald-500/10",
        ringColor: "group-hover:border-emerald-500/40",
        hue: 160,
      },
      {
        slug: "word-counter",
        name: "Word Counter",
        href: "/word-counter",
        icon: Hash,
        short: "Count words & chars",
        desc: "Words, characters, paragraphs, top keywords and reading time. Free, no tokens.",
        color: "text-orange-500",
        bgColor: "bg-orange-500/10",
        ringColor: "group-hover:border-orange-500/40",
        hue: 25,
        isFree: true,
      },
    ],
  },
  {
    key: "visual",
    label: "Image & Visual",
    shortLabel: "Image & Visual",
    blurb: "Turn text into visuals, and images into text.",
    icon: ImageIcon,
    color: "text-rose-500",
    bgColor: "bg-rose-500/10",
    tools: [
      {
        slug: "image-to-text",
        name: "Image to Text",
        href: "/image-to-text",
        icon: Image,
        short: "Extract text from images",
        desc: "Pull clean, editable text out of photos, screenshots and scanned documents.",
        color: "text-rose-500",
        bgColor: "bg-rose-500/10",
        ringColor: "group-hover:border-rose-500/40",
        hue: 350,
        usesImageTokens: true,
      },
      {
        slug: "infographic-generator",
        name: "Infographic Generator",
        href: "/infographic-generator",
        icon: BarChart3,
        short: "Text to infographics",
        desc: "Turn an article or topic into a clean, shareable SVG infographic.",
        color: "text-amber-500",
        bgColor: "bg-amber-500/10",
        ringColor: "group-hover:border-amber-500/40",
        hue: 38,
        usesImageTokens: true,
      },
      {
        slug: "thumbnail-generator",
        name: "Thumbnail Generator",
        href: "/thumbnail-generator",
        icon: ImagePlus,
        short: "Create cover images",
        desc: "Create 1200×630 cover images for blog posts, videos and social cards.",
        color: "text-violet-500",
        bgColor: "bg-violet-500/10",
        ringColor: "group-hover:border-violet-500/40",
        hue: 258,
        usesImageTokens: true,
      },
      {
        slug: "chart-generator",
        name: "Chart Generator",
        href: "/chart-generator",
        icon: PieChart,
        short: "Data to charts & diagrams",
        desc: "Bar, line, pie, flowchart, mind map, timeline or comparison — described in plain words.",
        color: "text-teal-500",
        bgColor: "bg-teal-500/10",
        ringColor: "group-hover:border-teal-500/40",
        hue: 173,
        usesImageTokens: true,
      },
    ],
  },
  {
    key: "voice",
    label: "Voice & Audio",
    shortLabel: "Voice & Audio",
    blurb: "Speak it, hear it, summarise it.",
    icon: AudioLines,
    color: "text-indigo-500",
    bgColor: "bg-indigo-500/10",
    tools: [
      {
        slug: "speech-to-text",
        name: "Speech to Text",
        href: "/speech-to-text",
        icon: Mic,
        short: "Transcribe audio to text",
        desc: "Dictate and get clean, punctuated text — AI tidies up the raw transcript.",
        color: "text-indigo-500",
        bgColor: "bg-indigo-500/10",
        ringColor: "group-hover:border-indigo-500/40",
        hue: 239,
      },
      {
        slug: "text-to-speech",
        name: "Text to Speech",
        href: "/text-to-speech",
        icon: Volume2,
        short: "Listen to text read aloud",
        desc: "Hear any text read aloud with adjustable voice, rate and pitch. Free, no tokens.",
        color: "text-sky-500",
        bgColor: "bg-sky-500/10",
        ringColor: "group-hover:border-sky-500/40",
        hue: 199,
        isFree: true,
      },
      {
        slug: "voice-to-essay",
        name: "Voice to Essay",
        href: "/voice-to-essay",
        icon: FileEdit,
        short: "Speak ideas, get essays",
        desc: "Talk through your ideas and get back a structured, polished essay draft.",
        color: "text-sky-600",
        bgColor: "bg-sky-600/10",
        ringColor: "group-hover:border-sky-600/40",
        hue: 200,
      },
      {
        slug: "audio-summarizer",
        name: "Audio Summarizer",
        href: "/audio-summarizer",
        icon: FileAudio,
        short: "Summarize recordings",
        desc: "Summarise lectures, meetings and podcasts into key points and action items.",
        color: "text-orange-600",
        bgColor: "bg-orange-600/10",
        ringColor: "group-hover:border-orange-600/40",
        hue: 21,
      },
    ],
  },
]

export const ALL_TOOLS: CatalogTool[] = TOOL_CATEGORIES.flatMap((c) => c.tools)

export const TOOL_COUNT = ALL_TOOLS.length

export function findTool(slug: string): CatalogTool | undefined {
  return ALL_TOOLS.find((t) => t.slug === slug)
}

export function categoryOf(slug: string): CatalogCategory | undefined {
  return TOOL_CATEGORIES.find((c) => c.tools.some((t) => t.slug === slug))
}
