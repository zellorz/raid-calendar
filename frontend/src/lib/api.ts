import { useSyncExternalStore } from 'react'
import { getAdminKey, getDeviceId, getInviteKey } from './storage'
import type {
  Boss,
  CharacterPerformance,
  CharacterRaids,
  Character,
  GuildPage,
  Item,
  Role,
  CharacterInput,
  DiscordUser,
  GuestInput,
  InstanceProgress,
  InstanceSlug,
  LogApply,
  LogPreview,
  LootImportResult,
  Outing,
  Meta,
  Player,
  Raid,
  Schedule,
  Sheet,
  SheetSummary,
  SpecialDay,
  SignupInput,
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
  'Nobody of yours can go there': 'No hay ningún personaje de nivel 60 para eso.',
  'That name is already taken': 'Ese nombre ya existe',
  'Choose a character': 'Elige un personaje',
  'That character belongs to someone else': 'Ese personaje ya es de otra persona.',
  'Blizzard does not have this guild':
    'Blizzard no encuentra la guild. Revisa el nombre en GUILD_NAME, dentro del .env.',
  'Blizzard sent an incomplete guild': 'Blizzard ha mandado la guild a medias. No se ha cambiado nada.',
  'The text is not valid JSON':
    'Eso no es la exportación JSON de Gargul. Elige el formato "Detailed (JSON)" y copia todo el texto.',
  'Expected a list of awards': 'Eso no parece una exportación de loot de Gargul',
  'An award in the export is missing data': 'A la exportación le faltan datos',
  'This device already created a player':
    'Desde este dispositivo ya se ha creado un nick. Elígelo en la lista: puedes cambiarle el nombre arriba a la derecha.',
  'Only the admin can do this': 'Eso solo lo puede hacer el admin',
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
  'Blizzard is not answering': 'Blizzard no responde. Prueba dentro de un rato.',
  'Blizzard sent something unexpected':
    'Blizzard ha contestado algo que la web no entiende. Avisa al admin: el motivo está en los logs.',
  'Blizzard rejected our credentials': 'Blizzard no acepta nuestras claves. Avisa al admin.',
  'Blizzard does not have this character':
    'Blizzard no encuentra este personaje. Revisa el nombre y el apellido. Si es nuevo, sale después de desconectar del juego.',
  'The character needs its surname': 'Falta el apellido. Edita el personaje y pon el nombre completo.',
  'That save comes from a log or a raid': 'Ese save sale de un log o de una raid: no se cambia a mano',
  'This raid is closed': 'Esta raid está cerrada: solo la puede cambiar el admin',
  'Only level 60 can raid': 'A las raids solo pueden ir personajes de nivel 60',
  'That Discord user is already connected': 'Ese usuario de Discord ya está conectado con otra persona',
  'Character sheets are disabled': 'Las fichas no están activadas',
  'That invite does not exist': 'Esa invitación no existe',
  'Too soon': 'Se acaban de mirar. Espera unos 3 minutos.',
  'Too many attempts': 'Demasiados intentos. Espera un minuto.',
  'Character not found': 'Ese personaje ya no existe',
  'Two characters for the same person': 'Hay dos personajes asignados a la misma persona',
  'That week is over': 'Esa semana ya pasó: el save no sirve para seguir',
  'Nobody has gone yet': 'Todavía no se ha hecho ninguna raid esta semana',
  'A past week cannot change': 'Esa semana ya pasó',
  'The picture is too big': 'La imagen es demasiado grande',
  'That is not a picture': 'Eso no es una imagen',
  'Special day not found': 'Ese día ya no está señalado',
  'That day has passed': 'Ese día ya ha pasado',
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

/** The message for people behind an error of the API. */
export const explain = (error: string) => MESSAGES[error] ?? 'Algo ha fallado. Prueba otra vez.'

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: {
        'X-Invite-Key': getInviteKey() ?? '',
        'X-Admin-Key': getAdminKey() ?? '',
        // A picture goes as it is, and the browser says which kind it is
        ...(body !== undefined &&
          !(body instanceof Blob) && { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : body instanceof Blob ? body : JSON.stringify(body),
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
      : explain(detail)
    throw new ApiError(response.status, message)
  }
  return data as T
}

export const pictureUrl = (id: string) => `/api/pictures/${id}`

/** Item and talent icons, by the name they have in the game. */
export const iconUrl = (name: string) =>
  `https://render.worldofwarcraft.com/forever-eu/icons/56/${name}.jpg`

export const api = {
  getMeta: () => request<Meta>('GET', '/meta'),
  getPlayers: () => request<Player[]>('GET', '/players'),
  getGuild: () => request<GuildPage>('GET', '/guild'),
  /** Asks Blizzard now. */
  refreshGuild: () => request<GuildPage>('POST', '/guild/refresh'),
  getSchedules: (week: string) => request<Schedule[]>('GET', `/weeks/${week}/schedules`),
  /** Without a week, the usual one. */
  setSchedule: (playerId: number, week: string | null, hours: number[]) =>
    request<void>('PUT', `/players/${playerId}/schedule`, { week, hours }),
  deleteSchedule: (playerId: number, week: string) =>
    request<void>('DELETE', `/players/${playerId}/schedule/${week}`),
  setSpecialDay: (
    day: string,
    data: { title: string; message: string; color: string; keep_picture: boolean },
  ) => request<SpecialDay>('PUT', `/special-days/${day}`, data),
  setSpecialDayPicture: (day: string, picture: Blob) =>
    request<SpecialDay>('PUT', `/special-days/${day}/picture`, picture),
  deleteSpecialDay: (day: string) => request<void>('DELETE', `/special-days/${day}`),
  getWeek: (week: string) => request<Week>('GET', `/weeks/${week}`),
  getCharacterRaids: (id: number) =>
    request<CharacterRaids>('GET', `/characters/${id}/raids`),
  getProgress: () => request<InstanceProgress[]>('GET', '/progress'),
  /** How the loot of a raid is. */
  getRaidItems: (raidId: number) => request<Item[]>('GET', `/raids/${raidId}/items`),
  /** Looks for the logs of someone now. */
  findLogs: (playerId: number) =>
    request<{ found: number }>('POST', `/players/${playerId}/logs/refresh`),
  getBoss: (instance: string, boss: string) =>
    request<Boss>('GET', `/bosses/${instance}/${encodeURIComponent(boss)}`),
  getRaid: (id: number) => request<Raid>('GET', `/raids/${id}`),

  createPlayer: (name: string) => request<Player>('POST', '/players', { name, device_id: getDeviceId() }),
  getDiscordUsers: () => request<DiscordUser[]>('GET', '/discord/users'),
  connectDiscord: (id: number, discordId: string | null) =>
    request<Player>('PUT', `/players/${id}/discord`, { discord_id: discordId }),
  renamePlayer: (id: number, name: string) => request<Player>('PUT', `/players/${id}`, { name }),
  deletePlayer: (id: number) => request<void>('DELETE', `/players/${id}`),
  createCharacter: (playerId: number, data: CharacterInput) =>
    request<Character>('POST', `/players/${playerId}/characters`, data),
  updateCharacter: (id: number, data: CharacterInput) =>
    request<Character>('PUT', `/characters/${id}`, data),
  chooseMain: (id: number) => request<Player>('PUT', `/characters/${id}/main`),
  /** Say whose a character is. */
  setOwner: (id: number, playerId: number | null) =>
    request<Character>('PUT', `/characters/${id}/player`, { player_id: playerId }),
  setMains: (playerId: number, characterIds: number[]) =>
    request<Player>('PUT', `/players/${playerId}/mains`, { character_ids: characterIds }),
  archiveCharacter: (id: number) => request<void>('DELETE', `/characters/${id}`),

  getSheets: () => request<SheetSummary[]>('GET', '/sheets'),
  getSheet: (id: number) => request<Sheet>('GET', `/characters/${id}/sheet`),
  refreshSheet: (id: number) => request<Sheet>('POST', `/characters/${id}/sheet/refresh`),

  createRaids: (data: {
    instance: InstanceSlug
    dates: string[]
    notes: string
    player_id: number
  }) =>
    request<Raid[]>('POST', '/raids', data),
  getRecords: (raidId: number) =>
    request<Record<string, number>>('GET', `/raids/${raidId}/records`),
  /** Asks Warcraft Logs first, so it takes a few seconds. */
  refreshPerformances: (characterId: number) =>
    request<CharacterPerformance[]>('POST', `/characters/${characterId}/performances/refresh`),
  getPerformances: (characterId: number) =>
    request<CharacterPerformance[]>('GET', `/characters/${characterId}/performances`),
  updateRaid: (id: number, data: { starts_at?: string; notes?: string; log_url?: string | null }) =>
    request<Raid>('PATCH', `/raids/${id}`, data),
  deleteRaid: (id: number) => request<void>('DELETE', `/raids/${id}`),
  setKills: (id: number, bosses: string[]) => request<Raid>('PUT', `/raids/${id}/kills`, { bosses }),

  continueRaid: (id: number, data: { dates: string[]; bosses: string[]; player_id: number }) =>
    request<Raid[]>('POST', `/raids/${id}/continue`, data),

  /** What the timeline has with too few of us, when it was a raid of the group anyway. */
  adoptOuting: (outing: Outing) =>
    request<Raid>('POST', '/raids/from-log', {
      report: outing.reports[0],
      instance: outing.instance,
      starts_at: outing.starts_at,
    }),
  closeRaid: (id: number) => request<Raid>('POST', `/raids/${id}/close`),
  finishRaid: (id: number) => request<void>('POST', `/raids/${id}/finish`),
  reopenRaid: (id: number) => request<void>('DELETE', `/raids/${id}/finish`),
  restoreRaid: (id: number) => request<Raid>('POST', `/raids/${id}/restore`),

  setSignup: (
    raidId: number,
    playerId: number,
    data: SignupInput,
  ) => request<Raid>('PUT', `/raids/${raidId}/signups/${playerId}`, data),
  /** For someone who came and has no player. */
  setFreeRole: (raidId: number, characterId: number, role: Role) =>
    request<Raid>('PUT', `/raids/${raidId}/characters/${characterId}`, { role }),
  removeFree: (raidId: number, characterId: number) =>
    request<Raid>('DELETE', `/raids/${raidId}/characters/${characterId}`),
  deleteSignup: (raidId: number, playerId: number) =>
    request<Raid>('DELETE', `/raids/${raidId}/signups/${playerId}`),
  addGuest: (raidId: number, data: GuestInput) =>
    request<Raid>('POST', `/raids/${raidId}/guests`, data),
  updateGuest: (raidId: number, guestId: number, data: GuestInput) =>
    request<Raid>('PUT', `/raids/${raidId}/guests/${guestId}`, data),
  deleteGuest: (raidId: number, guestId: number) =>
    request<Raid>('DELETE', `/raids/${raidId}/guests/${guestId}`),

  openInvite: (word: string) =>
    request<{ key: string }>('GET', `/invite/${encodeURIComponent(word)}`),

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
