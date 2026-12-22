// What this browser remembers: the keys and who is using it

const KEY = 'raids-invite-key'
const ADMIN = 'raids-admin-key'
const DEVICE = 'raids-device-id'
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

/** Take the keys out of the link. Returns whether there was any. */
function readKeysFromLink(): boolean {
  // They travel after the "#", a part of the link that browsers never send to servers
  const params = new URLSearchParams(window.location.hash.slice(1))
  const invite = params.get('k')
  const admin = params.get('admin')
  if (invite) write(KEY, invite)
  if (admin) write(ADMIN, admin)
  if (!invite && !admin) return false
  inviteKey = invite ?? inviteKey
  adminKey = admin ?? adminKey
  window.history.replaceState(null, '', window.location.pathname + window.location.search)
  return true
}

let inviteKey = read(KEY)
let adminKey = read(ADMIN)
readKeysFromLink()

// Pasting a link in an open tab only changes the part after "#", without a reload
window.addEventListener('hashchange', () => {
  if (readKeysFromLink()) window.location.reload()
})

export const getInviteKey = () => inviteKey
export const getAdminKey = () => adminKey

export function leaveAdmin(): void {
  adminKey = null
  write(ADMIN, null)
}

/** Random ID of this browser: the API allows creating one player with each. */
export function getDeviceId(): string {
  const stored = read(DEVICE)
  if (stored) return stored
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  const id = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  write(DEVICE, id)
  return id
}

export function getStoredPlayerId(): number | null {
  const id = Number(read(PLAYER))
  return id > 0 ? id : null
}

export const storePlayerId = (id: number | null) => write(PLAYER, id === null ? null : String(id))
