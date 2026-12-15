/** Small, dependency-free helpers for working with files in the browser. */

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "—"
  if (bytes < 1024) return `${bytes} B`
  const units = ["KB", "MB", "GB"]
  let value = bytes / 1024
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit++
  }
  // 50 MB rather than 50.0 MB; one decimal only when it adds information.
  const shown = value >= 100 || Number.isInteger(value) ? String(Math.round(value)) : value.toFixed(1)
  return `${shown} ${units[unit]}`
}

/** "report.final.pdf" -> "report.final" */
export function baseName(name: string): string {
  const slash = Math.max(name.lastIndexOf("/"), name.lastIndexOf("\\"))
  const file = slash >= 0 ? name.slice(slash + 1) : name
  const dot = file.lastIndexOf(".")
  return dot > 0 ? file.slice(0, dot) : file
}

/** Lower-case extension without the dot ("" when there is none). */
export function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".")
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : ""
}

export function withExtension(name: string, ext: string): string {
  return `${baseName(name) || "file"}.${ext.replace(/^\./, "")}`
}

/**
 * Make a list of output names unique ("a.png", "a (2).png") so zips and
 * batch downloads never silently overwrite each other.
 */
export function uniqueNames(names: string[]): string[] {
  const seen = new Map<string, number>()
  return names.map((name) => {
    const key = name.toLowerCase()
    const count = seen.get(key) ?? 0
    seen.set(key, count + 1)
    if (count === 0) return name
    const dot = name.lastIndexOf(".")
    return dot > 0 ? `${name.slice(0, dot)} (${count + 1})${name.slice(dot)}` : `${name} (${count + 1})`
  })
}

/** Percent change from `before` to `after`, rounded, e.g. -62. */
export function percentChange(before: number, after: number): number {
  if (!before) return 0
  return Math.round(((after - before) / before) * 100)
}
