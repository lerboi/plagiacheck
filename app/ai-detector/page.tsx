"use client"

import { useState } from "react"
import { Brain, Download, Trash2 } from "lucide-react"

import { FAQ } from "@/components/FAQ"
import { Nav } from "@/components/nav"
import { ImportTextButton } from "@/components/tool-kit/ImportTextButton"
import { ResultActions } from "@/components/tool-kit/ResultActions"
import { HowItWorks, RelatedTools } from "@/components/tool-kit/ToolExtras"
import { ToolPageHeader } from "@/components/tool-page-header"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { DETECTOR_DISCLAIMER, detectionReport, ScoreSummary, SentenceBreakdown, SignalList } from "@/components/writing/DetectorParts"
import { ToolNotice } from "@/components/writing/ToolNotice"
import { EmptyResult, InputStats, Pane, RunButton, ShortcutHint } from "@/components/writing/ToolShell"
import { useDraft, useRunShortcut } from "@/components/writing/use-input-helpers"
import { useWritingTool } from "@/components/writing/use-writing-tool"
import { useHandoff } from "@/hooks/use-handoff"
import { useToast } from "@/hooks/use-toast"
import { AI_THRESHOLDS, BAND_LABEL, bandFor, FULL_EVIDENCE_WORDS, type DetectionResult } from "@/lib/writing/detector"
import { countWords, estimateTokens, MAX_INPUT_CHARS } from "@/lib/writing/text-stats"

const PATH = "/ai-detector"
const MIN_WORDS = 30

const FAQ_ITEMS = [
  {
    question: "How does the AI Detector work?",
    answer:
      "It combines two things. A language model reads every sentence and estimates how AI-like it is. Separately, the text is measured for patterns that are more common in AI writing: how much sentence length varies, stock phrases, sentences that open with stock transitions, repeated phrasing, vocabulary variety and punctuation habits. The final score is 65% the sentence reading and 35% the patterns, and every part is shown with its value.",
  },
  {
    question: "What do the scores mean?",
    answer: `Under ${AI_THRESHOLDS.human}% reads as likely human, ${AI_THRESHOLDS.human}-${AI_THRESHOLDS.ai - 1}% is mixed or unclear, and ${AI_THRESHOLDS.ai}% or more reads as likely AI. The same thresholds are used for the overall score, the heat map, the sentence list and the PDF report.`,
  },
  {
    question: "How accurate is it?",
    answer:
      "No AI detector is definitive, including this one. Formal or formulaic human writing, writing by non-native speakers and template-based assignments can be flagged, and edited AI text can score low. Use the result as one signal to look into, never as the only basis for an academic or disciplinary decision.",
  },
  {
    question: "Why does my short text say low confidence?",
    answer: `Short passages carry little evidence. Below ${FULL_EVIDENCE_WORDS} words, high scores are scaled back toward the middle and the confidence is marked low. For a more stable estimate, check at least a few hundred words. Low scores are never pushed up.`,
  },
  {
    question: "My own writing was flagged. What should I do?",
    answer:
      "A score isn't evidence on its own. Keep your notes, outlines and drafts, since version history in Google Docs or Word shows how a piece developed. If you're asked about your work, those records and a conversation about your ideas are far more reliable than any detector.",
  },
  {
    question: "Can I save the results?",
    answer:
      "Yes. Copy or download the report as a Word or text file, or open a printable PDF report with the score, the sentence breakdown and the analyzed text.",
  },
  {
    question: "How much does a check cost?",
    answer:
      "One text token per 6 characters, up to 50,000 characters per check. If a check fails, the tokens are refunded automatically.",
  },
]

export default function AiDetectorPage() {
  const { toast } = useToast()
  const { user, remaining, failure, setFailure, clearFailure, call } = useWritingTool()
  const [text, setText] = useState("")
  const [running, setRunning] = useState(false)
  const [result, setResult] = useState<{ data: DetectionResult; text: string } | null>(null)

  useDraft("ai-detector", text, setText)
  useHandoff((t) => {
    setText(t)
    setResult(null)
  })

  const words = countWords(text)
  const cost = estimateTokens(text)
  const tooLong = text.length > MAX_INPUT_CHARS
  const canRun = !!text.trim() && !tooLong && !running

  const run = async () => {
    if (!canRun) return
    if (words < MIN_WORDS) {
      setFailure({
        kind: "input",
        message: `Add at least ${MIN_WORDS} words. Shorter passages don't carry enough signal for a useful estimate.`,
      })
      return
    }
    const source = text
    setRunning(true)
    const res = await call<DetectionResult>("ai-detect", source)
    setRunning(false)
    if (res.ok) setResult({ data: res.data.result, text: source })
  }

  useRunShortcut(() => void run())

  const downloadPdf = async () => {
    if (!result) return
    const { generateAIDetectorReport } = await import("@/lib/pdf-generator")
    const r = result.data
    const opened = generateAIDetectorReport({
      text: result.text,
      aiScore: r.overallScore,
      humanLikelihood: BAND_LABEL[bandFor(r.overallScore)],
      analysis: `${r.analysis} ${DETECTOR_DISCLAIMER}`,
      sentences: r.sentences.map((s) => ({ text: s.text, score: s.score, type: s.type })),
      date: new Date(),
    })
    if (!opened) toast({ title: "Popup blocked", description: "Allow popups for this site to save the PDF report.", variant: "destructive" })
  }

  return (
    <div className="min-h-screen bg-background">
      <Nav />
      <ToolPageHeader
        icon={Brain}
        title="AI Detector"
        description="Estimate whether text was written with AI, sentence by sentence, with the evidence behind the score. An estimate to look into, never proof."
        category="Writing Tools"
        iconColor="text-purple-500"
        iconBg="bg-purple-500/10 border-purple-500/20"
        categoryColor="text-purple-600 dark:text-purple-400"
      />

      <section className="container mx-auto max-w-5xl space-y-6 px-4 py-6">
        <ToolNotice failure={failure} path={PATH} onRetry={() => void run()} onDismiss={clearFailure} />

        <div className="grid gap-4 lg:grid-cols-2">
          <Pane
            className="focus-within:border-foreground/25"
            title={<label htmlFor="detector-input">Text to analyze</label>}
            actions={
              <>
                <ImportTextButton onText={(t) => setText(t)} disabled={running} />
                {text ? (
                  <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setText("")} disabled={running}>
                    <Trash2 className="mr-1 h-3 w-3" />
                    Clear
                  </Button>
                ) : null}
              </>
            }
            footer={
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <InputStats text={text} cost={cost} remaining={user ? remaining : null} />
                  <div className="flex items-center gap-2">
                    <ShortcutHint />
                    <RunButton label="Analyze" runningLabel="Analyzing..." running={running} disabled={!canRun} onClick={() => void run()} />
                  </div>
                </div>
                {text.trim() && words < FULL_EVIDENCE_WORDS ? (
                  <p className="text-[11px] text-muted-foreground">
                    {words < MIN_WORDS
                      ? `At least ${MIN_WORDS} words are needed.`
                      : `Under ${FULL_EVIDENCE_WORDS} words the estimate is less reliable.`}
                  </p>
                ) : null}
              </div>
            }
          >
            <Textarea
              id="detector-input"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Paste at least a few paragraphs. Longer samples give steadier estimates."
              className="min-h-[340px] resize-y rounded-none border-0 bg-transparent px-3 py-3 text-base leading-relaxed shadow-none focus-visible:ring-0 focus-visible:ring-offset-0 md:text-[15px]"
            />
          </Pane>

          <Pane
            title="Estimate"
            actions={
              result ? (
                <>
                  <ResultActions text={detectionReport(result.data)} fileName="ai-detection-report" docTitle="AI writing estimate" showSend={false} />
                  <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => void downloadPdf()}>
                    <Download className="mr-1 h-3 w-3" />
                    PDF
                  </Button>
                </>
              ) : null
            }
          >
            {result ? (
              <div className="p-4">
                <ScoreSummary result={result.data} />
              </div>
            ) : (
              <EmptyResult icon={Brain} busy={running}>
                {running ? "Reading every sentence..." : "The estimate appears here, with the evidence behind it."}
              </EmptyResult>
            )}
          </Pane>
        </div>

        {result ? (
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
            <Pane title="Sentence by sentence" bodyClassName="p-4">
              <SentenceBreakdown result={result.data} text={result.text} />
            </Pane>
            <Pane title="Writing patterns" bodyClassName="p-4">
              <SignalList result={result.data} />
            </Pane>
          </div>
        ) : null}

        {result && result.text !== text ? (
          <p className="text-xs text-muted-foreground">The text has changed since this analysis. Analyze again to update the results.</p>
        ) : null}

        <HowItWorks
          className="mt-10"
          steps={[
            { title: "Add the text", body: "Paste or import a .docx, .pdf or .txt file. A few hundred words give the steadiest estimate." },
            { title: "Read the evidence", body: "See each sentence coloured by likelihood, the patterns that were measured, and how they were weighted." },
            { title: "Treat it as a signal", body: "Use the result to ask questions, not to decide them. No detector is definitive." },
          ]}
        />
        <RelatedTools className="pt-2" slugs={["plagiarism-checker", "grammar-checker", "word-counter"]} />
      </section>

      <FAQ items={FAQ_ITEMS} />
    </div>
  )
}
