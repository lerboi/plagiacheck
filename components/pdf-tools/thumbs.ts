/**
 * Page thumbnails rendered on demand, a couple at a time, newest request
 * first. Rendering everything up front would lock the page on a 200-page
 * PDF; this way only what scrolls into view gets drawn, and results are
 * cached per document so re-renders (reordering, rotating) are instant.
 */
import type { PDFDocumentProxy } from "pdfjs-dist"

export interface Thumb {
  src: string
  /** Page size in points as displayed (its own /Rotate applied). */
  width: number
  height: number
}

interface Job {
  run: () => Promise<void>
  started: boolean
  cancelled: boolean
  /** How many mounted thumbnails are waiting on this job. */
  waiting: number
  promise: Promise<Thumb>
}

const CONCURRENCY = 2
const stack: Job[] = []
let running = 0

const done = new WeakMap<PDFDocumentProxy, Map<string, Thumb>>()
const pending = new WeakMap<PDFDocumentProxy, Map<string, Job>>()

function pump() {
  while (running < CONCURRENCY && stack.length) {
    const job = stack.pop()!
    if (job.cancelled) continue
    job.started = true
    running++
    void job.run().finally(() => {
      running--
      pump()
    })
  }
}

function mapFor<T>(store: WeakMap<PDFDocumentProxy, Map<string, T>>, doc: PDFDocumentProxy): Map<string, T> {
  let map = store.get(doc)
  if (!map) {
    map = new Map()
    store.set(doc, map)
  }
  return map
}

/** A thumbnail that has already been rendered, if any. */
export function cachedThumb(doc: PDFDocumentProxy, pageNumber: number, width: number): Thumb | undefined {
  return done.get(doc)?.get(`${pageNumber}@${width}`)
}

/**
 * Queue a thumbnail. `cancel` drops it if it hasn't started yet (it scrolled
 * out of the list before its turn came).
 */
export function requestThumb(
  doc: PDFDocumentProxy,
  pageNumber: number,
  width: number,
): { promise: Promise<Thumb>; cancel: () => void } {
  const key = `${pageNumber}@${width}`
  const hit = done.get(doc)?.get(key)
  if (hit) return { promise: Promise.resolve(hit), cancel: () => {} }
  const inflight = pending.get(doc)?.get(key)
  if (inflight) {
    inflight.waiting++
    return { promise: inflight.promise, cancel: () => release(doc, key, inflight) }
  }

  const job = { started: false, cancelled: false, waiting: 1 } as Job
  job.promise = new Promise<Thumb>((resolve, reject) => {
    job.run = async () => {
      try {
        const { renderThumbnail } = await import("@/lib/files/pdf")
        const page = await doc.getPage(pageNumber)
        const vp = page.getViewport({ scale: 1 })
        const src = await renderThumbnail(page, width)
        page.cleanup()
        const thumb = { src, width: vp.width, height: vp.height }
        mapFor(done, doc).set(key, thumb)
        resolve(thumb)
      } catch (error) {
        reject(error)
      } finally {
        pending.get(doc)?.delete(key)
      }
    }
  })
  // Callers that unmount never read a rejection; keep it from going unhandled.
  job.promise.catch(() => {})
  mapFor(pending, doc).set(key, job)
  stack.push(job)
  pump()
  return { promise: job.promise, cancel: () => release(doc, key, job) }
}

function release(doc: PDFDocumentProxy, key: string, job: Job) {
  job.waiting--
  if (job.waiting > 0 || job.started) return
  job.cancelled = true
  pending.get(doc)?.delete(key)
}
