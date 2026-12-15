/** Case changes for the Word Counter toolbar. */

export type CaseMode = "upper" | "lower" | "sentence" | "title"

// Short words left lower case inside a title.
const SMALL_WORDS = new Set(
  "a an and as at but by en for from if in into nor of on onto or per so the to up via vs with yet".split(" "),
)

export function changeCase(text: string, mode: CaseMode): string {
  switch (mode) {
    case "upper":
      return text.toLocaleUpperCase()
    case "lower":
      return text.toLocaleLowerCase()
    case "sentence": {
      const shouting = mostlyUpper(text)
      return text
        .replace(/[\p{L}\p{N}][\p{L}\p{N}'’]*/gu, (word) =>
          !shouting && /\p{Lu}/u.test(word.slice(1)) ? word : word.toLocaleLowerCase(),
        )
        .replace(/(^|[.!?]\s+|\n\s*)(["'“‘(]*)(\p{L})/gu, (_m, pre: string, quote: string, ch: string) => pre + quote + ch.toLocaleUpperCase())
        .replace(/\bi\b/g, "I")
    }
    case "title":
      return titleCase(text)
  }
}

function mostlyUpper(text: string): boolean {
  let upper = 0
  let letters = 0
  for (const ch of text) {
    if (!/\p{L}/u.test(ch)) continue
    letters++
    if (/\p{Lu}/u.test(ch)) upper++
    if (letters >= 2000) break
  }
  return letters > 0 && upper / letters > 0.6
}

/**
 * Capitalise each word except short joining words in the middle of a line or
 * sentence. Acronyms and names like "NASA" or "iPhone" are kept, unless the
 * whole text is in capitals.
 */
function titleCase(text: string): string {
  const shouting = mostlyUpper(text)
  const words = Array.from(text.matchAll(/[\p{L}\p{N}][\p{L}\p{N}'’]*/gu))
  let out = ""
  let last = 0
  words.forEach((m, i) => {
    const word = m[0]
    const start = m.index ?? 0
    const next = words[i + 1]
    const gapBefore = text.slice(last, start)
    const gapAfter = next ? text.slice(start + word.length, next.index ?? start + word.length) : ""
    const atStart = i === 0 || /[.!?:\n]/.test(gapBefore)
    const atEnd = !next || /[.!?\n]/.test(gapAfter)
    const lower = word.toLocaleLowerCase()
    let cased: string
    if (!shouting && /\p{Lu}/u.test(word.slice(1))) cased = word
    else if (!atStart && !atEnd && SMALL_WORDS.has(lower)) cased = lower
    else cased = lower.charAt(0).toLocaleUpperCase() + lower.slice(1)
    out += gapBefore + cased
    last = start + word.length
  })
  return out + text.slice(last)
}
