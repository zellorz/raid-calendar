import { useCallback, useEffect, useState } from 'react'
import AccountDialog from './components/AccountDialog'
import { Button, Link } from './components/ui'
import { ApiError, api, useIsOutdated } from './lib/api'
import type { AppData } from './lib/context'
import { SheetsContext } from './lib/sheetsContext'
import { isProposal } from './lib/roster'
import { navigate, replaceAddress, useRoute, type Route } from './lib/router'
import {
  getAdminMode,
  getInviteKey,
  getInviteWord,
  getStoredPlayerId,
  leaveAdmin,
  storeAdminMode,
  storeInviteKey,
  storePlayerId,
} from './lib/storage'
import type { GuildPage, Meta, Player, Raid, SheetSummary, Week } from './lib/types'
import AdminView from './views/AdminView'
import BossView from './views/BossView'
import CharacterView from './views/CharacterView'
import CharactersView from './views/CharactersView'
import GuideView from './views/GuideView'
import ProgressView from './views/ProgressView'
import RaidView from './views/RaidView'
import SavesView from './views/SavesView'
import ScheduleView from './views/ScheduleView'
import WeekView from './views/WeekView'
import Welcome from './views/Welcome'

const REFRESH_EVERY = 30_000
let latestRequest = 0 // answers can arrive out of order: only the latest one counts

// `address` says which screen the data was loaded for, so an old week is never shown as the new one
type Loaded = {
  address: string
  meta: Meta
  players: Player[]
  guildPage: GuildPage
  week: Week
  sheets: SheetSummary[]
}

const addressOf = (route: Route) =>
  route.view === 'raid' ? `raid-${route.id}` : 'week' in route ? route.week : 'current'

async function load(route: Route): Promise<Loaded> {
  // A raid can be from any week, so ask for the raid first
  const week =
    route.view === 'raid' ? (await api.getRaid(route.id)).week : addressOf(route)
  const [meta, players, guildPage, weekData, sheets] = await Promise.all([
    api.getMeta(),
    api.getPlayers(),
    api.getGuild(),
    api.getWeek(week),
    api.getSheets().catch(() => []), // only an extra: the rest works without them
  ])
  return { address: addressOf(route), meta, players, guildPage, week: weekData, sheets }
}

/** A proposal has no page of its own: it opens over its week. The links in Discord come here. */
function ToWeek({ raid }: { raid: Raid }) {
  useEffect(() => replaceAddress(`/?semana=${raid.week}&raid=${raid.id}`), [raid.week, raid.id])
  return <p className="text-muted">Cargando…</p>
}

export default function App() {
  const route = useRoute()
  const address = addressOf(route)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [failure, setFailure] = useState<{ address: string; error: ApiError } | null>(null)
  const isOutdated = useIsOutdated()
  const [playerId, setPlayerId] = useState(getStoredPlayerId)
  const [isAdminMode, setIsAdminMode] = useState(getAdminMode)
  const [isAccountOpen, setIsAccountOpen] = useState(false)

  const refresh = useCallback(async () => {
    const request = ++latestRequest
    try {
      const result = await load(route)
      if (request !== latestRequest) return // a newer request is on its way
      setLoaded(result)
      setFailure(null)
    } catch (error) {
      if (request !== latestRequest) return
      setFailure({
        address,
        error: error instanceof ApiError ? error : new ApiError(0, 'Algo ha fallado'),
      })
    }
    // `route` is a new object on every render; `address` only changes with the screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [address])

  useEffect(() => {
    if (!getInviteKey()) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state changes after the response
    void refresh()
    const refreshIfVisible = () => {
      if (document.visibilityState === 'visible') void refresh()
    }
    const timer = setInterval(refreshIfVisible, REFRESH_EVERY)
    document.addEventListener('visibilitychange', refreshIfVisible)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refreshIfVisible)
    }
  }, [refresh])

  const error = failure?.address === address ? failure.error : null

  if (!getInviteKey() || error?.status === 401) {
    return <Invite />
  }
  const data = loaded?.address === address ? loaded : null
  if (error && (!data || error.status === 404)) {
    return (
      <Message title={error.message}>
        <div className="flex gap-2">
          <Button variant="primary" onClick={() => void refresh()}>
            Reintentar
          </Button>
          <Button onClick={() => navigate('/')}>Ir a la semana</Button>
        </div>
      </Message>
    )
  }
  if (!loaded) return <Message title="Cargando…" />

  const sheets = {
    isEnabled: loaded.meta.has_sheets,
    byId: new Map(loaded.sheets.map((sheet) => [sheet.character_id, sheet])),
  }
  const me = loaded.players.find((player) => player.id === playerId)
  if (!me) {
    return (
      <Welcome
        players={loaded.players}
        onEnter={async (player, isNew) => {
          storePlayerId(player.id)
          await refresh()
          setPlayerId(player.id)
          if (isNew) navigate('/personajes')
        }}
      />
    )
  }

  const isAdmin = loaded.meta.is_admin && isAdminMode
  const appData: AppData | null = data && {
    ...data,
    hasGuild: data.guildPage.is_configured,
    guild: data.guildPage.guild,
    free: data.guildPage.characters,
    // Without the admin mode, the admin sees the same as everyone else
    meta: { ...data.meta, is_admin: isAdmin },
    week: isAdmin
      ? data.week
      : { ...data.week, raids: data.week.raids.filter((raid) => !raid.was_skipped) },
    me,
    refresh,
    instances: new Map(data.meta.instances.map((instance) => [instance.slug, instance])),
  }
  const raid = route.view === 'raid' ? data?.week.raids.find((r) => r.id === route.id) : undefined

  return (
    <SheetsContext value={sheets}>
      <div className="mx-auto flex max-w-7xl flex-col gap-7 px-4 pt-4 pb-14 sm:px-8">
        <nav className="flex flex-wrap items-center gap-x-3.5 sm:gap-x-6">
          <NavLink to="/" current={route.view === 'week'}>
            Semana
          </NavLink>
          <NavLink to="/horarios" current={route.view === 'schedule'}>
            Horarios
          </NavLink>
          <NavLink to="/guia" current={route.view === 'guide' || route.view === 'boss'}>
            Guía
          </NavLink>
          <NavLink to="/progreso" current={route.view === 'progress'}>
            Progreso
          </NavLink>
          <NavLink to="/personajes" current={route.view === 'characters' || route.view === 'character'}>
            Personajes
          </NavLink>
          <NavLink to="/saves" current={route.view === 'saves'}>
            Saves
          </NavLink>
          {loaded.meta.is_admin && isAdminMode && (
            <NavLink to="/admin" current={route.view === 'admin'}>
              Admin
            </NavLink>
          )}
          {/* On a phone the tabs take the whole width, so this goes above them */}
          <div className="ml-auto flex items-center gap-3 max-sm:order-first max-sm:w-full max-sm:justify-end">
            {loaded.meta.is_admin && (
              <button
                type="button"
                aria-pressed={isAdminMode}
                className={`min-h-11 rounded border px-3 ${isAdminMode ? 'border-accent font-semibold text-accent' : 'border-edge text-muted hover:text-ink'}`}
                onClick={() => {
                  storeAdminMode(!isAdminMode)
                  setIsAdminMode(!isAdminMode)
                }}
              >
                Modo admin
              </button>
            )}
            <button
              type="button"
              title="Ajustes"
              onClick={() => setIsAccountOpen(true)}
              className="flex min-h-11 max-w-48 items-center gap-2 text-soft hover:text-ink"
            >
              <svg viewBox="0 0 24 24" className="size-5 shrink-0" fill="currentColor" aria-hidden="true">
                <path d="M12 2a5 5 0 1 1 0 10 5 5 0 0 1 0-10ZM2.500 22c0-5 4.200-8 9.500-8s9.500 3 9.500 8Z" />
              </svg>
              <span className="truncate">{me.name}</span>
            </button>
          </div>
        </nav>
        {error && (
          <p role="status" className="text-danger">
            {error.message}. Lo que ves puede no estar al día.
          </p>
        )}
        {isOutdated && (
          <div role="status" className="flex flex-wrap items-center gap-4 rounded bg-raised px-5 py-3">
            <span className="grow">Hay una versión nueva de la web.</span>
            <Button variant="primary" onClick={() => window.location.reload()}>
              Recargar
            </Button>
          </div>
        )}
        <main className="flex flex-col gap-7">
          {!appData && <p className="text-muted">Cargando…</p>}
          {appData && route.view === 'week' && (
            <WeekView key={route.raid} data={appData} openRaidId={route.raid} />
          )}
          {appData && route.view === 'schedule' && <ScheduleView data={appData} />}
          {appData && route.view === 'saves' && <SavesView data={appData} />}
          {appData && raid && !isProposal(raid) && (
            <RaidView key={raid.id} raid={raid} data={appData} />
          )}
          {appData && raid && isProposal(raid) && <ToWeek raid={raid} />}
          {appData && route.view === 'progress' && <ProgressView data={appData} />}
          {appData && route.view === 'guide' && <GuideView slug={route.slug} data={appData} />}
          {appData && route.view === 'boss' && (
            <BossView key={route.slug} slug={route.slug} data={appData} />
          )}
          {appData && route.view === 'admin' && appData.meta.is_admin && (
            <AdminView
              data={appData}
              onLeave={() => {
                leaveAdmin()
                setIsAdminMode(false)
                navigate('/')
                void refresh()
              }}
            />
          )}
          {appData && route.view === 'admin' && !appData.meta.is_admin && (
            <p className="text-soft">{loaded.meta.is_admin
                ? 'Activa el modo admin, arriba a la derecha.'
                : 'Para entrar aquí hace falta el enlace de admin.'}</p>
          )}
          {appData && route.view === 'character' && (
            <CharacterView key={route.id} characterId={route.id} data={appData} />
          )}
          {appData && route.view === 'characters' && (
            <CharactersView data={appData} />
          )}
        </main>
        {isAccountOpen && (
          <AccountDialog
            me={me}
            refresh={refresh}
            onClose={() => setIsAccountOpen(false)}
            onLeave={() => {
              setIsAccountOpen(false)
              storePlayerId(null)
              setPlayerId(null)
            }}
          />
        )}
      </div>
    </SheetsContext>
  )
}

function NavLink({ to, current, children }: { to: string; current: boolean; children: string }) {
  return (
    <Link
      to={to}
      current={current}
      className={`flex min-h-11 items-center ${current ? 'font-semibold text-accent' : 'text-soft hover:text-ink'}`}
    >
      {children}
    </Link>
  )
}

/** Someone without the key. A short invite link gives it to them. */
function Invite() {
  const [word] = useState(getInviteWord)
  const [error, setError] = useState<ApiError | null>(null)

  useEffect(() => {
    if (!word) return
    api.openInvite(word).then(
      ({ key }) => {
        storeInviteKey(key)
        // The word is either the whole path or what goes after the "#"
        window.history.replaceState(null, '', window.location.hash ? window.location.pathname : '/')
        window.location.reload()
      },
      (caught: ApiError) => setError(caught),
    )
  }, [word])

  if (word && !error) return <Message title="Entrando…" />
  return (
    <Message title="Necesitas la invitación">
      <p className="text-soft">Abre el enlace que está en el grupo de Telegram.</p>
      {error && error.status !== 404 && <p className="text-danger">{error.message}</p>}
    </Message>
  )
}

function Message({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <main className="mx-auto flex max-w-md flex-col gap-5 px-5 py-20">
      <h1 className="font-display text-4xl leading-none font-bold">{title}</h1>
      {children}
    </main>
  )
}
