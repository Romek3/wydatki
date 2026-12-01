import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo } from 'react'
import { db, type Category, type Kind } from '../db'

export interface CategoryNode extends Category {
  children: Category[]
}

const byOrder = (a: Category, b: Category) => a.order - b.order || a.name.localeCompare(b.name, 'pl')

export function buildTree(cats: Category[], kind: Kind): CategoryNode[] {
  return cats
    .filter((c) => c.kind === kind && !c.parentId)
    .sort(byOrder)
    .map((top) => ({ ...top, children: cats.filter((c) => c.parentId === top.id).sort(byOrder) }))
}

export function useCategories() {
  const cats = useLiveQuery(() => db.categories.toArray(), [])
  return useMemo(() => {
    const list = cats ?? []
    const byId = new Map(list.map((c) => [c.id, c]))
    const path = (id: string) => {
      const c = byId.get(id)
      if (!c) return '(usunięta kategoria)'
      const parent = c.parentId ? byId.get(c.parentId) : undefined
      return parent ? `${parent.name} › ${c.name}` : c.name
    }
    return {
      loaded: cats !== undefined,
      list,
      byId,
      path,
      tree: (kind: Kind) => buildTree(list, kind),
    }
  }, [cats])
}
