"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { createClientComponentClient, type User } from "@supabase/auth-helpers-nextjs"
import { AnimatePresence, motion } from "framer-motion"
import { Globe, Loader2, Shield, X } from "lucide-react"

import { FAQ } from "@/components/FAQ"
import { Nav } from "@/components/nav"
import { PlagiarismReport, type PlagiarismReportData } from "@/components/plagiarism/PlagiarismReport"
import { ImportTextButton } from "@/components/tool-kit/ImportTextButton"
import { Segmented } from "@/components/tool-kit/Segmented"
import { HowItWorks, RelatedTools } from "@/components/tool-kit/ToolExtras"
import { ToolPageHeader } from "@/components/tool-page-header"
import { ToolSignInPrompt } from "@/components/tool-signin-prompt"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { Textarea } from "@/components/ui/textarea"
import { useHandoff } from "@/hooks/use-handoff"
import { useToast } from "@/hooks/use-toast"
import { getAuthHeader, useTokenStore } from "@/lib/store"
import { cn } from "@/lib/utils"

type Depth = "quick" | "standard" | "deep"

const MAX_CHARS = 50_000
const MIN_WORDS = 15

const FAQ_ITEMS = [
  {
    question: "How does the checker find matches?",
    answer:
      "It picks distinctive passages from your text and searches the web for them. The pages those searches return are then downloaded and every sentence of your text is compared against them word by word, so matches come with the real page they were found on.",
  },
  {
    question: "What do Identical, Partly identical and Paraphrased mean?",
    answer:
      "Identical means at least 80% of a sentence's word sequences appear in the source. Partly identical means a large share does. Paraphrased means search found the same ideas in closely reworded form on that page; those count at half weight in the score.",
  },
  {
    question: "What are Quick, Standard and Deep?",
    answer:
      "They set how many passages are searched (4, 8 or 14) and how many pages are compared. Deep is slower but catches more on long essays. All three cost the same tokens.",
  },
  {
    question: "Why aren't quotes and my reference list counted?",
    answer:
      "Quoted, cited material isn't plagiarism, so by default text inside quotation marks and a reference list at the end (References, Works Cited, Bibliography) are left out of the score. Turn the options off to include them.",
  },
  {
    question: "Can it see everything my teacher's checker can?",
    answer:
      "No checker sees everything. This one compares against the public web. It can't read paywalled journals, pages behind logins, or private databases of previously submitted student papers, which some institutional tools have.",
  },
  {
    question: "Is my text stored or shared?",
    answer:
      "Your text is sent securely to run the check. A short preview is saved to your private history so you can find past results, and you can delete it any time. Your text is never published or shared.",
  },
  {
    question: "How many tokens does a check use?",
    answer:
      "About one token per six characters of text, shown on the button before you run it. If the check fails, the tokens are refunded automatically.",
  },
]

export default function PlagiarismCheckerContent() {
  const router = useRouter()
  const { toast } = useToast()
  const supabase = createClientComponentClient()
  const { remainingWords, syncWordBalance, fetchRemainingWords } = useTokenStore()
  const [user, setUser] = useState<User | null>(null)
  const [text, setText] = useState("")
  const [depth, setDepth] = useState<Depth>("standard")
  const [excludeQuotes, setExcludeQuotes] = useState(true)
  const [excludeReferences, setExcludeReferences] = useState(true)
  const [needsSignIn, setNeedsSignIn] = useState(false)
  const [checking, setChecking] = useState(false)
  const [progress, setProgress] = useState(0)
  const [target, setTarget] = useState(0)
  const [stage, setStage] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<PlagiarismReportData | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const resultRef = useRef<HTMLDivElement>(null)

  useHandoff(useCallback((t: string) => setText(t), []))

  useEffect(() => {
    void supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null)
      if (session?.user?.id) void fetchRemainingWords(session.user.id)
    })
    const { data } = supabase.auth.onAuthStateChange((_e, session) => {
      setUser(session?.user ?? null)
      if (session?.user?.id) void fetchRemainingWords(session.user.id)
    })
    return () => data.subscription.unsubscribe()
  }, [supabase.auth, fetchRemainingWords])

  // Ease the bar toward the last progress the server reported.
  useEffect(() => {
    if (!checking) return
    const id = setInterval(() => {
      setProgress((p) => (p < target ? Math.min(target, p + Math.max(0.6, (target - p) * 0.15)) : p < target + 6 && p < 97 ? p + 0.08 : p))
    }, 100)
    return () => clearInterval(id)
  }, [checking, target])

  useEffect(() => () => abortRef.current?.abort(), [])

  const words = text.trim() ? text.trim().split(/\s+/).length : 0
  const cost = Math.ceil(text.length / 6)
  const tooLong = text.length > MAX_CHARS
  const tooShort = words > 0 && words < MIN_WORDS
  const lacksTokens = !!user && text.trim().length > 0 && cost > remainingWords

  const run = async () => {
    if (!user) {
      setNeedsSignIn(true)
      return
    }
    if (!text.trim() || tooLong || tooShort || checking) return
    if (lacksTokens) {
      router.push("/pricing")
      return
    }
    setNeedsSignIn(false)
    setChecking(true)
    setProgress(0)
    setTarget(3)
    setStage("Starting")
    setError(null)
    setResult(null)
    const submitted = text
    const controller = new AbortController()
    abortRef.current = controller

    try {
      const res = await fetch("/api/check-plagiarism", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(await getAuthHeader()) },
        body: JSON.stringify({ text: submitted, options: { depth, excludeQuotes, excludeReferences } }),
        signal: controller.signal,
      })
      if (res.status === 401) {
        router.push("/signin?next=/plagiarism-checker")
        return
      }
      if (res.status === 402) {
        await syncWordBalance()
        setError("You don't have enough tokens for this check.")
        return
      }
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => null)
        throw new Error(typeof data?.error === "string" ? data.error : "The check couldn't start. Please try again.")
      }

      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ""
      let got = false
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        let sep: number
        while ((sep = buffer.indexOf("\n\n")) !== -1) {
          const raw = buffer.slice(0, sep)
          buffer = buffer.slice(sep + 2)
          const line = raw.split("\n").find((l) => l.startsWith("data:"))
          if (!line) continue
          let data: Record<string, unknown>
          try {
            data = JSON.parse(line.slice(5).trim())
          } catch {
            continue
          }
          if (typeof data.progress === "number") setTarget(data.progress)
          if (typeof data.message === "string") setStage(data.message)
          if (typeof data.error === "string") throw new Error(data.error)
          if (data.result && !got) {
            got = true
            const r = data.result as Omit<PlagiarismReportData, "analyzedText" | "checkedAt">
            setProgress(100)
            setResult({ ...r, analyzedText: submitted, checkedAt: Date.now() })
            await syncWordBalance(typeof data.remainingTokens === "number" ? data.remainingTokens : undefined)
            requestAnimationFrame(() => resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }))
          }
        }
      }
      if (!got) throw new Error("The check ended without a result. Please try again.")
    } catch (err) {
      if ((err as Error)?.name === "AbortError") return
      const message = err instanceof Error ? err.message : "The check failed. Please try again."
      setError(message)
      toast({ title: "Check failed", description: message, variant: "destructive" })
      void syncWordBalance()
    } finally {
      setChecking(false)
      abortRef.current = null
    }
  }

  const disabledReason = !text.trim()
    ? null
    : tooLong
      ? `Too long: ${text.length.toLocaleString()} of ${MAX_CHARS.toLocaleString()} characters.`
      : tooShort
        ? `Add at least ${MIN_WORDS} words.`
        : null

  return (
    <div className="min-h-screen bg-background">
      <Nav />
      <ToolPageHeader
        icon={Shield}
        title="Plagiarism Checker"
        description="Searches the web for your passages, compares every sentence with the pages it finds, and shows exactly where matching wording comes from."
        category="Writing Tools"
        iconColor="text-blue-500"
        iconBg="bg-blue-500/10 border-blue-500/20"
        categoryColor="text-blue-600 dark:text-blue-400"
      />

      <section className="container mx-auto max-w-6xl space-y-6 px-4 py-6">
        <div className="overflow-hidden rounded-2xl border border-border bg-card">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2.5">
            <div className="flex items-center gap-1">
              <ImportTextButton onText={(t) => setText(t)} />
              {text ? (
                <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setText("")} disabled={checking}>
                  <X className="mr-1 h-3 w-3" />
                  Clear
                </Button>
              ) : null}
            </div>
            <span className={cn("text-xs tabular-nums text-muted-foreground", tooLong && "text-destructive")}>
              {words.toLocaleString()} words · {text.length.toLocaleString()} / {MAX_CHARS.toLocaleString()} chars
            </span>
          </div>
          <Textarea
            aria-label="Text to check for plagiarism"
            placeholder="Paste your essay, report or assignment here, or import a .docx, .pdf or .txt file."
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                e.preventDefault()
                void run()
              }
            }}
            className="min-h-[260px] resize-y rounded-none border-0 px-4 py-4 text-[15px] leading-relaxed shadow-none focus-visible:ring-0 md:min-h-[320px]"
          />
          <div className="flex flex-col gap-4 border-t border-border px-4 py-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
              <Segmented
                label="Depth"
                value={depth}
                onChange={setDepth}
                size="sm"
                options={[
                  { value: "quick", label: "Quick", hint: "Searches 4 passages" },
                  { value: "standard", label: "Standard", hint: "Searches 8 passages" },
                  { value: "deep", label: "Deep", hint: "Searches 14 passages" },
                ]}
              />
              <div className="flex flex-wrap gap-x-5 gap-y-2 pb-1">
                <CheckOption checked={excludeQuotes} onChange={setExcludeQuotes} label="Ignore quoted text" />
                <CheckOption checked={excludeReferences} onChange={setExcludeReferences} label="Ignore reference list" />
              </div>
            </div>
            <div className="flex flex-col items-stretch gap-1.5 sm:flex-row sm:items-center lg:flex-col lg:items-end">
              <Button
                className="h-11 min-w-[220px]"
                onClick={() => void run()}
                disabled={checking || !text.trim() || !!disabledReason}
              >
                {checking ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Checking… {Math.round(progress)}%
                  </>
                ) : (
                  <>
                    <Globe className="mr-2 h-4 w-4" />
                    Check for plagiarism
                    {text.trim() && !disabledReason ? <span className="ml-1.5 opacity-60">· {cost.toLocaleString()} tokens</span> : null}
                  </>
                )}
              </Button>
              <span className="text-center text-[11px] text-muted-foreground lg:text-right">
                {disabledReason ?? (user ? `${remainingWords.toLocaleString()} tokens available · Ctrl+Enter to run` : "Sign in to run a check")}
              </span>
            </div>
          </div>
        </div>

        {needsSignIn && !user ? <ToolSignInPrompt href="/signin?next=/plagiarism-checker" /> : null}

        {lacksTokens ? (
          <p className="rounded-xl border border-amber-500/30 bg-amber-500/5 px-4 py-3 text-sm">
            This check needs {cost.toLocaleString()} tokens and you have {remainingWords.toLocaleString()}.{" "}
            <Link href="/pricing" className="font-medium underline underline-offset-4">
              Get more tokens
            </Link>
          </p>
        ) : null}

        {error ? (
          <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
            {error}
          </p>
        ) : null}

        <AnimatePresence>
          {checking ? (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="space-y-3 rounded-2xl border border-border bg-card p-5"
              aria-live="polite"
            >
              <div className="flex items-center justify-between text-sm">
                <span className="flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                  {stage || "Working"}
                </span>
                <span className="font-mono text-xs tabular-nums text-muted-foreground">{Math.round(progress)}%</span>
              </div>
              <Progress value={progress} className="h-1.5" />
              <ol className="grid gap-2 text-xs text-muted-foreground sm:grid-cols-3">
                {[
                  { label: "Search the web", at: 8 },
                  { label: "Read matching pages", at: 55 },
                  { label: "Compare every sentence", at: 92 },
                ].map((s, i, all) => {
                  const done = progress >= (all[i + 1]?.at ?? 100)
                  const current = !done && progress >= s.at
                  return (
                    <li key={s.label} className={cn("flex items-center gap-2", (done || current) && "text-foreground")}>
                      <span
                        className={cn(
                          "inline-flex h-4 w-4 items-center justify-center rounded-full border text-[9px]",
                          done ? "border-transparent bg-foreground text-background" : current ? "border-foreground" : "border-border",
                        )}
                      >
                        {i + 1}
                      </span>
                      {s.label}
                    </li>
                  )
                })}
              </ol>
            </motion.div>
          ) : null}
        </AnimatePresence>

        <div ref={resultRef} className="scroll-mt-20">
          {result ? <PlagiarismReport data={result} /> : null}
        </div>

        <HowItWorks
          className="mt-10"
          steps={[
            { title: "Paste or import", body: "Add your text or import a Word, PDF or text file. Quotes and your reference list are skipped by default." },
            { title: "Search and compare", body: "Distinctive passages are searched on the web, and every sentence is compared with the pages found." },
            { title: "Review and fix", body: "See each match with its source, then rewrite it in your own words or cite the source." },
          ]}
        />
        <RelatedTools className="pt-2" title="Finish your paper" slugs={["citation-generator", "paraphraser", "grammar-checker"]} />
      </section>

      <FAQ items={FAQ_ITEMS} />
    </div>
  )
}

function CheckOption({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-sm">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 rounded border-border accent-foreground"
      />
      {label}
    </label>
  )
}
