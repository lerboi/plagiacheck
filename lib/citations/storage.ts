/**
 * Bibliographies saved in the browser (localStorage). Several named lists
 * ("projects") are supported; each remembers its citation style.
 */
import { StoreSchema } from "./schema"
import type { Citation, StyleId } from "./types"

export interface Project {
  id: string
  name: string
  style: StyleId
  items: Citation[]
  updatedAt: number
}

export interface CitationStore {
  version: 1
  activeId: string
  projects: Project[]
}

const KEY = "plagiacheck.citations.v1"

export function newId(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)
}

export function emptyProject(name = "My bibliography", style: StyleId = "apa"): Project {
  return { id: newId(), name, style, items: [], updatedAt: Date.now() }
}

export function defaultStore(): CitationStore {
  const p = emptyProject()
  return { version: 1, activeId: p.id, projects: [p] }
}

export function loadStore(): CitationStore {
  if (typeof window === "undefined") return defaultStore()
  try {
    const raw = window.localStorage.getItem(KEY)
    if (!raw) return defaultStore()
    const parsed = StoreSchema.safeParse(JSON.parse(raw))
    if (!parsed.success) return defaultStore()
    const store = parsed.data as CitationStore
    if (!store.projects.some((p) => p.id === store.activeId)) store.activeId = store.projects[0].id
    return store
  } catch {
    return defaultStore()
  }
}

/** Returns false when storage is full or unavailable (private mode). */
export function saveStore(store: CitationStore): boolean {
  if (typeof window === "undefined") return false
  try {
    window.localStorage.setItem(KEY, JSON.stringify(store))
    return true
  } catch {
    return false
  }
}
