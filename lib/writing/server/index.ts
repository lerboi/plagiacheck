/**
 * The tools /api/ai-tools serves. This map is the single list of valid tool
 * names; adding a tool means adding a handler here.
 */
import type { WritingToolName } from "../types"
import type { ToolHandler } from "./common"
import { detect } from "./detect"
import { grammar } from "./grammar"
import { humanize } from "./humanize"
import { paraphrase } from "./paraphrase"
import { summarize } from "./summarize"

export const WRITING_TOOLS: Record<WritingToolName, ToolHandler> = {
  humanize,
  paraphrase,
  summarize,
  grammar,
  "ai-detect": detect,
}

export function isWritingTool(name: unknown): name is WritingToolName {
  return typeof name === "string" && Object.prototype.hasOwnProperty.call(WRITING_TOOLS, name)
}

export type { ToolHandler, ToolRun } from "./common"
