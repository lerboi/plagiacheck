import { z } from 'zod';

import { ai, generateJson } from '@/lib/ai';
import { getUserFromRequest } from '@/lib/server-auth';
import { recordToolUse, type ToolHistoryTool } from '@/lib/server-history';
import { calculateTextTokenCost, deductTextTokens, refundTextTokens } from '@/lib/server-tokens';
import { countWords } from '@/lib/voice/text-stats';

/**
 * POST /api/voice-tools — turn a transcript into an essay or a summary.
 *
 * Body: { text: string, tool: "voice-to-essay" | "audio-summarize", options?: {...} }
 * `options` is optional (PlagiaAI sends none); see parseEssayOptions and
 * parseSummaryOptions for the accepted values.
 *
 * voice-to-essay returns  { result: { essay, title, wordCount, paragraphCount }, remainingTokens, tokensUsed }
 * audio-summarize returns { result: { title, overview, keyPoints, detailedSummary, contentType, actionItems,
 *                           decisions, questions, topics, keyTerms, reviewQuestions }, remainingTokens, tokensUsed }
 *
 * Costs ceil(text.length / 6) text tokens, refunded on failure.
 */
export const maxDuration = 60;

const MAX_INPUT_LENGTH: Record<VoiceTool, number> = {
  'voice-to-essay': 50_000,
  // A 90 minute lecture transcribes to roughly 80,000 characters.
  'audio-summarize': 120_000,
};

type VoiceTool = 'voice-to-essay' | 'audio-summarize';

function isVoiceTool(value: unknown): value is VoiceTool {
  return value === 'voice-to-essay' || value === 'audio-summarize';
}

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

function clampNumber(n: number, min: number, max: number) {
  return Math.round(Math.min(max, Math.max(min, n)));
}

// ── Voice to Essay ────────────────────────────────────────────────────────

const ESSAY_TYPES = ['auto', 'argumentative', 'expository', 'persuasive', 'compare', 'narrative', 'descriptive', 'reflective', 'report'] as const;
const ESSAY_TONES = ['match', 'academic', 'formal', 'neutral', 'conversational'] as const;
const ESSAY_LENGTHS = ['match', 'short', 'medium', 'long'] as const;
const ESSAY_LEVELS = ['auto', 'high-school', 'undergraduate', 'postgraduate'] as const;

interface EssayOptions {
  essayType: (typeof ESSAY_TYPES)[number];
  tone: (typeof ESSAY_TONES)[number];
  length: (typeof ESSAY_LENGTHS)[number];
  level: (typeof ESSAY_LEVELS)[number];
  headings: boolean;
  prompt: string;
}

function parseEssayOptions(raw: unknown): EssayOptions {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    essayType: pick(o.essayType, ESSAY_TYPES, 'auto'),
    tone: pick(o.tone, ESSAY_TONES, 'match'),
    length: pick(o.length, ESSAY_LENGTHS, 'match'),
    level: pick(o.level, ESSAY_LEVELS, 'auto'),
    headings: o.headings === true,
    prompt: typeof o.prompt === 'string' ? o.prompt.replace(/\s+/g, ' ').trim().slice(0, 600) : '',
  };
}

const ESSAY_TYPE_RULES: Record<EssayOptions['essayType'], string> = {
  auto: 'Choose the essay form that best fits the notes.',
  argumentative: 'Argumentative: state a clear thesis, support it with the reasons in the notes, and address at least one counterargument.',
  expository: 'Expository: explain the topic clearly and neutrally, building from basics to detail.',
  persuasive: 'Persuasive: argue for the speaker\'s position and end with a clear call to agree or act.',
  compare: 'Compare and contrast: organize around the similarities and differences the speaker raised.',
  narrative: 'Narrative: tell it as a story in a sensible order, keeping the speaker\'s point of view.',
  descriptive: 'Descriptive: build a vivid picture of the subject from the details in the notes.',
  reflective: 'Reflective: first person; describe the experience, what the speaker learned and what they would do next.',
  report: 'Report: factual and structured, with sections such as background, findings and conclusion.',
};

const ESSAY_TONE_RULES: Record<EssayOptions['tone'], string> = {
  match: 'Keep roughly the same level of formality as the speaker.',
  academic: 'Academic tone: precise, measured claims, third person where natural, no contractions or slang.',
  formal: 'Formal tone: polished and professional, no slang.',
  neutral: 'Neutral tone: clear, plain and balanced.',
  conversational: 'Conversational tone: friendly and readable, contractions are fine.',
};

const ESSAY_LEVEL_RULES: Record<EssayOptions['level'], string> = {
  auto: '',
  'high-school': 'Write at a strong high-school level: clear structure and accessible vocabulary.',
  undergraduate: 'Write at an undergraduate university level.',
  postgraduate: 'Write at a postgraduate level: nuanced argument and precise terminology.',
};

function essayWordTarget(options: EssayOptions, inputWords: number): number {
  switch (options.length) {
    case 'short':
      return 350;
    case 'medium':
      return 700;
    case 'long':
      return 1200;
    default:
      return clampNumber(inputWords * 0.9, 250, 1500);
  }
}

const essaySchema = z.object({
  title: z.string().catch(''),
  essay: z.string().min(1),
});

const ESSAY_JSON_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'A short, specific title.' },
    essay: { type: 'string', description: 'The essay body. Paragraphs separated by a blank line.' },
  },
  required: ['title', 'essay'],
};

function essaySystem(options: EssayOptions, target: number): string {
  return [
    'You turn spoken notes or a voice transcript into a well-structured essay.',
    '',
    'Rules:',
    '- Build the essay only from the ideas in the notes. You may add topic sentences, transitions and reasoning that connects the speaker\'s points, but never invent facts, statistics, quotes, studies or sources. If the notes are thin, write a shorter essay rather than padding it.',
    '- Give it an introduction with a clear main point, body paragraphs that each develop one idea, and a conclusion.',
    '- Fix grammar and speech-recognition errors and drop filler words and repetition.',
    `- ${ESSAY_TYPE_RULES[options.essayType]}`,
    `- ${ESSAY_TONE_RULES[options.tone]}`,
    ESSAY_LEVEL_RULES[options.level] ? `- ${ESSAY_LEVEL_RULES[options.level]}` : '',
    `- Aim for about ${target} words.`,
    options.headings
      ? '- Use two to five section headings, each on its own line starting with "## ". Do not repeat the title as a heading.'
      : '- No headings: plain paragraphs only.',
    '- Write in the same language as the notes.',
    '- Do not use markdown other than the headings described above.',
  ]
    .filter(Boolean)
    .join('\n');
}

// ── Audio Summarizer ──────────────────────────────────────────────────────

const CONTENT_TYPES = ['lecture', 'interview', 'meeting', 'podcast', 'speech', 'other'] as const;
const SUMMARY_DETAIL = ['brief', 'standard', 'detailed'] as const;

interface SummaryOptions {
  contentType: 'auto' | (typeof CONTENT_TYPES)[number];
  detail: (typeof SUMMARY_DETAIL)[number];
  actions: boolean;
  questions: boolean;
  studyNotes: boolean;
}

function parseSummaryOptions(raw: unknown): SummaryOptions {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const sections = (o.sections && typeof o.sections === 'object' ? o.sections : {}) as Record<string, unknown>;
  return {
    contentType: pick(o.contentType, ['auto', ...CONTENT_TYPES] as const, 'auto'),
    detail: pick(o.detail, SUMMARY_DETAIL, 'standard'),
    actions: sections.actions !== false,
    questions: sections.questions !== false,
    studyNotes: sections.studyNotes === true,
  };
}

const stringList = (max: number) =>
  z
    .array(z.unknown())
    .catch([])
    .transform((items) =>
      items
        .filter((s): s is string => typeof s === 'string')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, max)
    );

const summarySchema = z.object({
  title: z.string().catch(''),
  overview: z.string().min(1),
  contentType: z.enum(CONTENT_TYPES).catch('other'),
  keyPoints: stringList(25),
  detailedSummary: z.string().catch(''),
  actionItems: stringList(30),
  decisions: stringList(20),
  questions: stringList(20),
  topics: stringList(20),
  keyTerms: z
    .array(z.unknown())
    .catch([])
    .transform((items) =>
      items
        .map((item) => {
          const t = (item && typeof item === 'object' ? item : {}) as { term?: unknown; definition?: unknown };
          return {
            term: typeof t.term === 'string' ? t.term.trim() : '',
            definition: typeof t.definition === 'string' ? t.definition.trim() : '',
          };
        })
        .filter((t) => t.term && t.definition)
        .slice(0, 25)
    ),
  reviewQuestions: stringList(15),
});

const listSchema = (description: string) => ({ type: 'array', items: { type: 'string' }, description });

const SUMMARY_JSON_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'Topic or title of the recording.' },
    overview: { type: 'string', description: 'Two or three sentence overview.' },
    contentType: { type: 'string', enum: [...CONTENT_TYPES] },
    keyPoints: listSchema('The most important points, each a complete sentence.'),
    detailedSummary: { type: 'string', description: 'Plain paragraphs separated by a blank line.' },
    actionItems: listSchema('Tasks, assignments, deadlines or next steps that were stated.'),
    decisions: listSchema('Decisions or conclusions that were agreed.'),
    questions: listSchema('Questions raised and points left open.'),
    topics: listSchema('Topics covered, in the order they came up.'),
    keyTerms: {
      type: 'array',
      description: 'Terms and concepts explained in the recording, with the definition given.',
      items: {
        type: 'object',
        properties: { term: { type: 'string' }, definition: { type: 'string' } },
        required: ['term', 'definition'],
      },
    },
    reviewQuestions: listSchema('Self-test questions answerable from the recording.'),
  },
  required: [
    'title', 'overview', 'contentType', 'keyPoints', 'detailedSummary', 'actionItems',
    'decisions', 'questions', 'topics', 'keyTerms', 'reviewQuestions',
  ],
};

function summarySystem(options: SummaryOptions, inputWords: number): string {
  const budget =
    options.detail === 'brief'
      ? { points: '3 to 6', words: clampNumber(inputWords * 0.08, 60, 200) }
      : options.detail === 'detailed'
        ? { points: '8 to 15', words: clampNumber(inputWords * 0.3, 250, 1200) }
        : { points: '5 to 10', words: clampNumber(inputWords * 0.18, 120, 700) };
  const typeRule =
    options.contentType === 'auto'
      ? 'Work out what kind of recording it is (lecture, interview, meeting, podcast, speech or other) and set contentType.'
      : `It is a ${options.contentType}; set contentType to "${options.contentType}".`;
  return [
    'You summarize transcripts of spoken recordings: lectures, meetings, interviews, podcasts and talks.',
    '',
    'Rules:',
    `- ${typeRule} Tailor the summary to it: for lectures focus on concepts, definitions and examples; for meetings on decisions and next steps; for interviews on the main questions and answers.`,
    '- Only use what is in the transcript. Keep names, numbers, dates and important quotes accurate. Drop filler and repetition.',
    `- keyPoints: ${budget.points} points, each a complete sentence.`,
    `- detailedSummary: about ${budget.words} words of plain paragraphs separated by a blank line. No markdown.`,
    options.actions
      ? '- actionItems: tasks, homework, deadlines and next steps that were actually stated (include who and when if said). decisions: what was decided or concluded. Use empty lists when there are none; never invent them.'
      : '- Return empty lists for actionItems and decisions.',
    options.questions
      ? '- questions: questions asked and points left open or unresolved. topics: the topics covered, in order, as short phrases.'
      : '- Return empty lists for questions and topics.',
    options.studyNotes
      ? '- keyTerms: important terms and concepts with the definition or explanation given in the recording (up to 15). reviewQuestions: 4 to 8 questions a student could use to test themselves, answerable from the recording.'
      : '- Return empty lists for keyTerms and reviewQuestions.',
    '- Write everything in the same language as the transcript.',
  ].join('\n');
}

// ── Route ─────────────────────────────────────────────────────────────────

export async function POST(req: Request) {
  const user = await getUserFromRequest(req);
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

  let body: { text?: unknown; tool?: unknown; options?: unknown };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: 'Invalid request body' }, { status: 400 });
  }
  const { text, tool, options } = body;

  if (!text || !tool) {
    return Response.json({ error: 'Missing text or tool parameter' }, { status: 400 });
  }
  if (typeof text !== 'string' || !text.trim()) {
    return Response.json({ error: 'Invalid text parameter' }, { status: 400 });
  }
  if (!isVoiceTool(tool)) {
    return Response.json({ error: 'Invalid tool' }, { status: 400 });
  }
  const maxLength = MAX_INPUT_LENGTH[tool];
  if (text.length > maxLength) {
    return Response.json(
      { error: `Text exceeds maximum length of ${maxLength.toLocaleString('en-US')} characters` },
      { status: 400 }
    );
  }
  if (!ai.isConfigured()) {
    return Response.json({ error: 'AI service not configured' }, { status: 500 });
  }

  const cost = calculateTextTokenCost(text);
  let newBalance: number | null;
  try {
    newBalance = await deductTextTokens(user.id, cost);
  } catch {
    return Response.json({ error: "Couldn't check your token balance. Try again in a moment." }, { status: 503 });
  }
  if (newBalance === null) {
    return Response.json({ error: 'Insufficient tokens', code: 'INSUFFICIENT_TOKENS' }, { status: 402 });
  }

  const inputWords = countWords(text);
  let result: Record<string, unknown>;
  let outputPreview: string;
  let metadata: Record<string, unknown>;

  try {
    if (tool === 'voice-to-essay') {
      const opts = parseEssayOptions(options);
      const target = essayWordTarget(opts, inputWords);
      const essay = await generateJson(
        {
          system: essaySystem(opts, target),
          prompt: `${opts.prompt ? `Essay question or brief: ${opts.prompt}\n\n` : ''}Notes / transcript:\n\n${text}`,
          temperature: 0.5,
          jsonSchema: ESSAY_JSON_SCHEMA,
          maxOutputTokens: 8192,
        },
        essaySchema
      );
      const essayText = essay.essay.replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim();
      const paragraphs = essayText.split(/\n\s*\n/).filter((p) => p.trim() && !/^#{1,6}\s/.test(p.trim()));
      result = {
        essay: essayText,
        title: essay.title.trim().replace(/^#+\s*/, '') || 'Untitled essay',
        wordCount: countWords(essayText.replace(/^#{1,6}\s.*$/gm, '')),
        paragraphCount: paragraphs.length,
      };
      outputPreview = `${result.title}: ${essayText.slice(0, 400)}`;
      metadata = { tool, ...opts };
    } else {
      const opts = parseSummaryOptions(options);
      const summary = await generateJson(
        {
          system: summarySystem(opts, inputWords),
          prompt: `Summarize this transcript:\n\n${text}`,
          temperature: 0.3,
          jsonSchema: SUMMARY_JSON_SCHEMA,
          maxOutputTokens: 8192,
        },
        summarySchema
      );
      result = {
        ...summary,
        title: summary.title.trim() || 'Summary',
        // Sections the user switched off stay empty even if the model filled them.
        actionItems: opts.actions ? summary.actionItems : [],
        decisions: opts.actions ? summary.decisions : [],
        questions: opts.questions ? summary.questions : [],
        topics: opts.questions ? summary.topics : [],
        keyTerms: opts.studyNotes ? summary.keyTerms : [],
        reviewQuestions: opts.studyNotes ? summary.reviewQuestions : [],
      };
      outputPreview = summary.overview;
      metadata = { tool, ...opts };
    }
  } catch (error) {
    console.error('Voice tools API error:', error);
    await refundTextTokens(user.id, cost);
    return Response.json(
      { error: "Couldn't finish this right now. Your tokens were refunded. Try again." },
      { status: 502 }
    );
  }

  await recordToolUse({
    userId: user.id,
    tool: tool as ToolHistoryTool,
    input: text,
    output: outputPreview,
    metadata,
    tokensUsed: cost,
  });

  return Response.json({ result, remainingTokens: newBalance, tokensUsed: cost });
}
