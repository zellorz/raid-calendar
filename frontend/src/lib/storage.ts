// What this browser remembers: the invite key and who is using it

const KEY = 'raids-invite-key'
const PLAYER = 'raids-player-id'

function read(name: string): string | null {
  try {
    return localStorage.getItem(name)
  } catch {
    return null // storage can be blocked, for example in private windows
  }
}

function write(name: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(name)
    else localStorage.setItem(name, value)
  } catch {
    // the app still works until the tab is closed
  }
}

function keyFromLink(): string | null {
  // The key travels after the "#", a part of the link that browsers never send to servers
  const key = new URLSearchParams(window.location.hash.slice(1)).get('k')
  if (!key) return null
  write(KEY, key)
  window.history.replaceState(null, '', window.location.pathname + window.location.search)
  return key
}

const inviteKey = keyFromLink() ?? read(KEY)

// Pasting the invite link in an open tab only changes the part after "#", without a reload
window.addEventListener('hashchange', () => {
  if (keyFromLink()) window.location.reload()
})

export const getInviteKey = () => inviteKey

export function getStoredPlayerId(): number | null {
  const id = Number(read(PLAYER))
  return id > 0 ? id : null
}

export const storePlayerId = (id: number | null) => write(PLAYER, id === null ? null : String(id))
