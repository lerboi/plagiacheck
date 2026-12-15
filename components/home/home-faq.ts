import type { FAQItem } from "@/components/FAQ"

/** General questions for the home page (tool pages pass their own). */
export const HOME_FAQ: FAQItem[] = [
  {
    question: "What is Plagiacheck?",
    answer:
      "Plagiacheck is a toolkit for students and writers: a plagiarism checker that compares your work with real web sources, AI detector, paraphraser, summarizer and grammar checker; study tools such as flashcards, practice quizzes, essay outlines and citations; free file converters (PDF to Word, Word to PDF, image and PDF tools); image and voice tools; plus PlagiaAI, a chat assistant that runs the AI tools for you.",
  },
  {
    question: "How does PlagiaAI work?",
    answer:
      "Describe what you need in plain words, paste your text, attach an image or dictate. PlagiaAI picks the right tool, can chain several in one request, and shows each step in the chat. Before a larger job or an image tool, it shows the estimated token cost and waits for your OK.",
  },
  {
    question: "Is Plagiacheck free to use?",
    answer:
      "New accounts start with 1,000 free text tokens, no card required. The file converters, Citation Generator, GPA Calculator, Word Counter and Text to Speech are always free and never use tokens. When you need more, you can top up or subscribe on the pricing page.",
  },
  {
    question: "What are tokens and how are they charged?",
    answer:
      "Text tokens power the writing and voice tools — the cost scales with the length of your text, at roughly one token per six characters. Image tokens power the visual tools. If a run fails, its tokens are refunded automatically.",
  },
  {
    question: "How accurate are the plagiarism and AI detection results?",
    answer:
      "Both are signals worth investigating, not verdicts. Formulaic human writing can look AI-generated and common phrases can look borrowed, so always review the highlighted passages yourself before acting on a score.",
  },
  {
    question: "Is my writing private?",
    answer:
      "Your content is sent over HTTPS. Only a short preview of each run is saved to your private history so you can revisit results, and you can delete it at any time. Your documents are never shared, published, or used to train models.",
  },
  {
    question: "Which browsers support the voice tools?",
    answer:
      "Speech to Text, Voice to Essay, Audio Summarizer and voice dictation in PlagiaAI use your browser's built-in speech recognition, which works in Chrome, Edge and Safari.",
  },
]
