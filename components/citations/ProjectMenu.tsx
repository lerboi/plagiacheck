"use client"

import { useEffect, useRef, useState } from "react"
import { Check, ChevronDown, Eraser, FolderPlus, Pencil, Trash2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import type { Project } from "@/lib/citations/storage"

interface ProjectMenuProps {
  projects: Project[]
  active: Project
  onSwitch: (id: string) => void
  onCreate: () => string
  onRename: (id: string, name: string) => void
  onDelete: (id: string) => void
  onClear: () => void
}

/** Name of the current list with a menu to switch, create, rename, clear or delete lists. */
export function ProjectMenu({ projects, active, onSwitch, onCreate, onRename, onDelete, onClear }: ProjectMenuProps) {
  const [renaming, setRenaming] = useState(false)
  const [name, setName] = useState(active.name)
  const inputRef = useRef<HTMLInputElement>(null)
  // When a menu item starts renaming, keep focus in the name field instead of returning it to the trigger.
  const keepFocus = useRef(false)

  useEffect(() => {
    if (renaming) {
      inputRef.current?.focus()
      inputRef.current?.select()
    }
  }, [renaming])

  const startRename = (current: string) => {
    keepFocus.current = true
    setName(current)
    setRenaming(true)
  }

  const commit = () => {
    onRename(active.id, name)
    setRenaming(false)
  }

  if (renaming) {
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault()
          commit()
        }}
        className="flex min-w-0 items-center gap-1.5"
      >
        <Input
          ref={inputRef}
          value={name}
          maxLength={120}
          onChange={(e) => setName(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Escape") setRenaming(false)
          }}
          aria-label="List name"
          className="h-8 w-48 max-w-full text-sm"
        />
      </form>
    )
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="-ml-2 h-8 min-w-0 max-w-full gap-1 px-2 text-sm font-semibold">
          <span className="truncate">{active.name}</span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="w-60"
        onCloseAutoFocus={(e) => {
          if (keepFocus.current) {
            e.preventDefault()
            keepFocus.current = false
          }
        }}
      >
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Your lists (saved in this browser)</DropdownMenuLabel>
        {projects.map((p) => (
          <DropdownMenuItem key={p.id} onSelect={() => onSwitch(p.id)} className="gap-2">
            <Check className={p.id === active.id ? "h-3.5 w-3.5" : "h-3.5 w-3.5 opacity-0"} />
            <span className="min-w-0 flex-1 truncate">{p.name}</span>
            <span className="text-xs tabular-nums text-muted-foreground">{p.items.length}</span>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={() => {
            onCreate()
            startRename(`List ${projects.length + 1}`)
          }}
        >
          <FolderPlus className="mr-2 h-3.5 w-3.5" />
          New list
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => startRename(active.name)}>
          <Pencil className="mr-2 h-3.5 w-3.5" />
          Rename
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onClear} disabled={!active.items.length}>
          <Eraser className="mr-2 h-3.5 w-3.5" />
          Remove all sources
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onDelete(active.id)} disabled={projects.length < 2} className="text-destructive focus:text-destructive">
          <Trash2 className="mr-2 h-3.5 w-3.5" />
          Delete this list
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
