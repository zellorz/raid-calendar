import { useSyncExternalStore } from 'react'
import { getAdminKey, getDeviceId, getInviteKey } from './storage'
import type {
  Character,
  CharacterInput,
  GuestInput,
  InstanceProgress,
  InstanceSlug,
  LogApply,
  LogPreview,
  LootImportResult,
  Meta,
  Player,
  Raid,
  Role,
  Status,
  Week,
} from './types'

export class ApiError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

// The API answers in English; these are the messages people can run into
const MESSAGES: Record<string, string> = {
  'That name is already taken': 'Ese nombre ya existe',
  'Choose a character': 'Elige un personaje',
  'The text is not valid JSON':
    'Eso no es la exportación JSON de Gargul. Elige el formato "Detailed (JSON)" y copia todo el texto.',
  'Expected a list of awards': 'Eso no parece una exportación de loot de Gargul',
  'An award in the export is missing data': 'A la exportación le faltan datos',
  'This device already created a player':
    'Desde este dispositivo ya se ha creado un nick. Elígelo en la lista: puedes cambiarle el nombre en Personajes.',
  'Only the admin can do this': 'Eso solo lo puede hacer el admin',
  'This raid already has a continuation': 'Esta raid ya tiene una continuación',
  'The continuation must be later': 'La continuación tiene que ser después de la primera parte',
  'The continuation must be before the reset':
    'Tiene que ser antes del reset del miércoles a las 05:00: después ya es otro save',
  'The link is not a report':
    'Ese enlace no es de un log. Tiene que ser como forever.warcraftlogs.com/reports/…',
  'The log has no bosses of this raid': 'En ese log no sale ningún boss de esta raid',
  'The log is from another day':
    'Ese log es de otro día. Si no lo es, revisa la fecha y la hora de la raid.',
  'The report does not exist or is private': 'Ese log no existe o es privado',
  'Warcraft Logs is not answering': 'Warcraft Logs no responde. Prueba dentro de un rato.',
  'Warcraft Logs limit reached': 'Hemos hecho demasiadas consultas. Prueba dentro de una hora.',
  'Warcraft Logs rejected our credentials':
    'Warcraft Logs no acepta nuestras claves. Avisa al admin.',
  'Two characters for the same person': 'Hay dos personajes asignados a la misma persona',
  'Raid not found': 'Esa raid ya no existe',
}

// Every answer says which build the server has. If it changes, this tab is running an old one
let firstVersion: string | null = null
let isOutdated = false

function checkVersion(response: Response): void {
  const version = response.headers.get('X-App-Version')
  if (!version || isOutdated) return
  firstVersion ??= version
  if (version !== firstVersion) {
    isOutdated = true
    window.dispatchEvent(new Event('app-outdated'))
  }
}

export function useIsOutdated(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      window.addEventListener('app-outdated', onChange)
      return () => window.removeEventListener('app-outdated', onChange)
    },
    () => isOutdated,
  )
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: {
        'X-Invite-Key': getInviteKey() ?? '',
        'X-Admin-Key': getAdminKey() ?? '',
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(0, 'No hay conexión con el servidor')
  }
  checkVersion(response)
  if (response.status === 204) return undefined as T
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    // FastAPI sends { detail: "..." }, or a list when a field is not valid
    const detail = data?.detail
    const message = Array.isArray(detail)
      ? ['log_url', 'url'].some((field) => detail[0]?.loc?.includes(field))
        ? 'El log tiene que ser un enlace de warcraftlogs.com'
        : 'Revisa los datos: hay algo que no es válido'
      : MESSAGES[detail]
    throw new ApiError(response.status, message ?? 'Algo ha fallado. Prueba otra vez.')
  }
  return data as T
}

export const api = {
  getMeta: () => request<Meta>('GET', '/meta'),
  getPlayers: () => request<Player[]>('GET', '/players'),
  getWeek: (week: string) => request<Week>('GET', `/weeks/${week}`),
  getProgress: () => request<InstanceProgress[]>('GET', '/progress'),
  getRaid: (id: number) => request<Raid>('GET', `/raids/${id}`),

  createPlayer: (name: string) => request<Player>('POST', '/players', { name, device_id: getDeviceId() }),
  renamePlayer: (id: number, name: string) => request<Player>('PUT', `/players/${id}`, { name }),
  deletePlayer: (id: number) => request<void>('DELETE', `/players/${id}`),
  createCharacter: (playerId: number, data: CharacterInput) =>
    request<Character>('POST', `/players/${playerId}/characters`, data),
  updateCharacter: (id: number, data: CharacterInput) =>
    request<Character>('PUT', `/characters/${id}`, data),
  archiveCharacter: (id: number) => request<void>('DELETE', `/characters/${id}`),

  createRaid: (data: { instance: InstanceSlug; starts_at: string; notes: string }) =>
    request<Raid>('POST', '/raids', data),
  updateRaid: (id: number, data: { starts_at?: string; notes?: string; log_url?: string | null }) =>
    request<Raid>('PATCH', `/raids/${id}`, data),
  deleteRaid: (id: number) => request<void>('DELETE', `/raids/${id}`),
  setKills: (id: number, bosses: string[]) => request<Raid>('PUT', `/raids/${id}/kills`, { bosses }),

  continueRaid: (id: number, data: { starts_at: string; bosses: string[] }) =>
    request<Raid>('POST', `/raids/${id}/continue`, data),

  setSignup: (
    raidId: number,
    playerId: number,
    data: { status: Status; character_id?: number; role?: Role },
  ) => request<Raid>('PUT', `/raids/${raidId}/signups/${playerId}`, data),
  deleteSignup: (raidId: number, playerId: number) =>
    request<Raid>('DELETE', `/raids/${raidId}/signups/${playerId}`),
  addGuest: (raidId: number, data: GuestInput) =>
    request<Raid>('POST', `/raids/${raidId}/guests`, data),
  updateGuest: (raidId: number, guestId: number, data: GuestInput) =>
    request<Raid>('PUT', `/raids/${raidId}/guests/${guestId}`, data),
  deleteGuest: (raidId: number, guestId: number) =>
    request<Raid>('DELETE', `/raids/${raidId}/guests/${guestId}`),

  previewLog: (raidId: number, url: string) =>
    request<LogPreview>('POST', `/raids/${raidId}/log/preview`, { url }),
  applyLog: (raidId: number, data: LogApply) =>
    request<Raid>('POST', `/raids/${raidId}/log/apply`, data),

  importLoot: (raidId: number, text: string) =>
    request<LootImportResult>('POST', `/raids/${raidId}/loot/gargul`, { export: text }),
  clearLoot: (raidId: number) => request<Raid>('DELETE', `/raids/${raidId}/loot`),

  setSave: (data: { character_id: number; instance: InstanceSlug; week: string; bosses: number }) =>
    request<void>('PUT', '/saves', data),
}
