import { useSyncExternalStore } from 'react'

// A few screens don't need a routing library: the address bar is the state

export type Route =
  | { view: 'week' | 'saves' | 'schedule'; week: string; raid: number | null }
  | { view: 'raid' | 'character'; id: number }
  | { view: 'boss'; slug: string }
  | { view: 'guide'; slug: string | null }
  | { view: 'characters' | 'progress' | 'admin' }

function subscribe(onChange: () => void) {
  window.addEventListener('popstate', onChange)
  return () => window.removeEventListener('popstate', onChange)
}

export function navigate(path: string): void {
  window.history.pushState(null, '', path)
  window.dispatchEvent(new PopStateEvent('popstate'))
  window.scrollTo(0, 0)
}

/** Change the address without a new step in the history. */
export function replaceAddress(path: string): void {
  window.history.replaceState(null, '', path)
  window.dispatchEvent(new PopStateEvent('popstate'))
}

export function useRoute(): Route {
  const address = useSyncExternalStore(
    subscribe,
    () => window.location.pathname + window.location.search,
  )
  const url = new URL(address, window.location.origin)
  const raid = url.pathname.match(/^\/raid\/(\d+)$/)
  if (raid) return { view: 'raid', id: Number(raid[1]) }
  const character = url.pathname.match(/^\/personajes\/(\d+)$/)
  if (character) return { view: 'character', id: Number(character[1]) }
  const boss = url.pathname.match(/^\/boss\/([a-z-]+)$/)
  if (boss) return { view: 'boss', slug: boss[1] }
  // It was called /raids before
  const guide = url.pathname.match(/^\/(?:guia|raids)(?:\/([a-z-]+))?$/)
  if (guide) return { view: 'guide', slug: guide[1] ?? null }
  if (url.pathname === '/admin') return { view: 'admin' }
  if (url.pathname === '/progreso') return { view: 'progress' }
  if (url.pathname === '/personajes') return { view: 'characters' }
  return {
    view:
      url.pathname === '/saves' ? 'saves' : url.pathname === '/horarios' ? 'schedule' : 'week',
    week: url.searchParams.get('semana') ?? 'current',
    raid: Number(url.searchParams.get('raid')) || null, // a proposal to open over the week
  }
}
