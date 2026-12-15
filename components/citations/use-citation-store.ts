"use client"

import { useCallback, useEffect, useRef, useState } from "react"

import { defaultStore, emptyProject, loadStore, newId, saveStore, type CitationStore, type Project } from "@/lib/citations/storage"
import type { Citation, CitationFields, SourceType, StyleId } from "@/lib/citations/types"

/**
 * The user's bibliographies, persisted to localStorage. Loads after mount
 * (so server and client render the same markup) and saves on every change.
 */
export function useCitationStore() {
  const [store, setStore] = useState<CitationStore>(defaultStore)
  const [hydrated, setHydrated] = useState(false)
  const [saveFailed, setSaveFailed] = useState(false)
  const first = useRef(true)

  useEffect(() => {
    setStore(loadStore())
    setHydrated(true)
  }, [])

  useEffect(() => {
    if (!hydrated) return
    if (first.current) {
      first.current = false
      return
    }
    setSaveFailed(!saveStore(store))
  }, [store, hydrated])

  const project: Project = store.projects.find((p) => p.id === store.activeId) ?? store.projects[0]

  const updateProject = useCallback((id: string, fn: (p: Project) => Project) => {
    setStore((s) => ({ ...s, projects: s.projects.map((p) => (p.id === id ? { ...fn(p), updatedAt: Date.now() } : p)) }))
  }, [])

  const setStyle = useCallback((style: StyleId) => updateProject(project.id, (p) => ({ ...p, style })), [project.id, updateProject])

  const addCitation = useCallback(
    (type: SourceType, fields: CitationFields): Citation => {
      const c: Citation = { id: newId(), type, fields, createdAt: Date.now() }
      updateProject(project.id, (p) => ({ ...p, items: [...p.items, c] }))
      return c
    },
    [project.id, updateProject],
  )

  const updateCitation = useCallback(
    (id: string, type: SourceType, fields: CitationFields) =>
      updateProject(project.id, (p) => ({ ...p, items: p.items.map((c) => (c.id === id ? { ...c, type, fields } : c)) })),
    [project.id, updateProject],
  )

  const removeCitation = useCallback(
    (id: string): { item: Citation; index: number } | null => {
      const index = project.items.findIndex((c) => c.id === id)
      if (index < 0) return null
      const item = project.items[index]
      updateProject(project.id, (p) => ({ ...p, items: p.items.filter((c) => c.id !== id) }))
      return { item, index }
    },
    [project.id, project.items, updateProject],
  )

  const restoreCitation = useCallback(
    (projectId: string, item: Citation, index: number) =>
      updateProject(projectId, (p) => {
        if (p.items.some((c) => c.id === item.id)) return p
        const items = [...p.items]
        items.splice(Math.min(index, items.length), 0, item)
        return { ...p, items }
      }),
    [updateProject],
  )

  /** Move an entry up or down (used for IEEE, where order is citation order). */
  const moveCitation = useCallback(
    (id: string, dir: -1 | 1) =>
      updateProject(project.id, (p) => {
        const i = p.items.findIndex((c) => c.id === id)
        const j = i + dir
        if (i < 0 || j < 0 || j >= p.items.length) return p
        const items = [...p.items]
        ;[items[i], items[j]] = [items[j], items[i]]
        return { ...p, items }
      }),
    [project.id, updateProject],
  )

  const clearProject = useCallback(() => updateProject(project.id, (p) => ({ ...p, items: [] })), [project.id, updateProject])

  const restoreItems = useCallback((projectId: string, items: Citation[]) => updateProject(projectId, (p) => ({ ...p, items })), [updateProject])

  const createProject = useCallback((name: string, style: StyleId): string => {
    const p = emptyProject(name, style)
    setStore((s) => ({ ...s, activeId: p.id, projects: [...s.projects, p] }))
    return p.id
  }, [])

  const renameProject = useCallback(
    (id: string, name: string) => updateProject(id, (p) => ({ ...p, name: name.trim().slice(0, 120) || p.name })),
    [updateProject],
  )

  const deleteProject = useCallback((id: string) => {
    setStore((s) => {
      const rest = s.projects.filter((p) => p.id !== id)
      if (!rest.length) {
        const fresh = emptyProject()
        return { ...s, activeId: fresh.id, projects: [fresh] }
      }
      return { ...s, activeId: s.activeId === id ? rest[0].id : s.activeId, projects: rest }
    })
  }, [])

  const switchProject = useCallback((id: string) => setStore((s) => ({ ...s, activeId: id })), [])

  return {
    hydrated,
    saveFailed,
    projects: store.projects,
    project,
    setStyle,
    addCitation,
    updateCitation,
    removeCitation,
    restoreCitation,
    moveCitation,
    clearProject,
    restoreItems,
    createProject,
    renameProject,
    deleteProject,
    switchProject,
  }
}
