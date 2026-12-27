import { useContext, useEffect, useId, useRef, useState } from 'react'
import { api } from '../lib/api'
import type { AppData } from '../lib/context'
import { formatWhen, isOver, timeLeft, toLocalInput } from '../lib/dates'
import { placePopup, popupBox } from '../lib/popover'
import {
  CLASSES,
  INSTANCE_TEXT,
  activeCharacters,
  deadBosses,
  getPlaces,
  hasOtherSave,
  raidCharacters,
  raidTitle,
  type PlaceEntry,
} from '../lib/roster'
import { navigate } from '../lib/router'
import { SheetsContext } from '../lib/sheetsContext'
import { OTHERS, OTHER_LABEL, SPOTS, SPOT_LABEL, charactersFor } from '../lib/spots'
import type { Raid, SignupInput } from '../lib/types'
import { useAction } from '../lib/useAction'
import BossBar from './BossBar'
import CharacterFace from './CharacterFace'
import CharacterPicker from './CharacterPicker'
import PeopleDialog from './PeopleDialog'
import RaidForm from './RaidForm'
import SpotIcon, { StatusIcon } from './SpotIcon'
import { ErrorText, Link } from './ui'

type Props = { raid: Raid; data: AppData; onClose: () => void }

const square =
  'flex size-10 shrink-0 items-center justify-center rounded border border-edge transition-colors hover:bg-raised'

/** A date to vote for, with the order and the buttons of an event of Raid-Helper, which is what
 * everyone knows. The only difference is that here you can only take the places of your characters. */
export default function ProposalDialog({ raid, data, onClose }: Props) {
  const { meta, players, me, week, refresh } = data
  const instance = data.instances.get(raid.instance)!
  const sheets = useContext(SheetsContext)
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const { busy, error, run } = useAction()
  const [open, setOpen] = useState<'edit' | 'people' | null>(null)
  const over = isOver(raid.starts_at)
  const places = getPlaces(raid, players)
  const mine = raid.signups.find((signup) => signup.player_id === me.id)
  const character = activeCharacters(me).find((c) => c.id === mine?.character_id)
  const hasCharacters = raidCharacters(me, sheets.byId).length > 0
  const candidates = mine?.spot ? charactersFor(me, mine.spot, sheets.byId) : []
  const dead = deadBosses(raid)
  const alive = instance.bosses.filter((boss) => !dead.has(boss))

  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal() // the browser handles focus and the Escape key
    return () => dialog?.close()
  }, [])

  const send = (answer: SignupInput | null) =>
    void run(async () => {
      if (answer) await api.setSignup(raid.id, me.id, answer)
      else await api.deleteSignup(raid.id, me.id)
      await refresh()
    })

  function remove() {
    const question = `¿Borrar esta propuesta, con sus respuestas${raid.discord_url ? ' y su canal de Discord' : ''}? No se puede deshacer.`
    if (!window.confirm(question)) return
    void run(async () => {
      await api.deleteRaid(raid.id)
      onClose()
      await refresh()
    })
  }

  return (
    <>
      <dialog
        ref={ref}
        aria-labelledby={titleId}
        onCancel={(event) => {
          // The dialogs over this one close first
          if (event.target !== event.currentTarget) return
          event.preventDefault()
          onClose()
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) onClose()
        }}
        className="m-auto w-[min(46rem,calc(100vw-1.5rem))] rounded border border-edge bg-panel p-0 text-ink backdrop:bg-black/70"
      >
        <div className="flex flex-col gap-5 p-4 sm:p-6">
          <header className="flex items-start gap-2">
            <div className="grow">
              <h2
                id={titleId}
                className={`font-display text-3xl leading-none font-semibold ${INSTANCE_TEXT[raid.instance]}`}
              >
                {raidTitle(raid, instance)}
              </h2>
              <p className="mt-1.5 text-soft first-letter:uppercase">
                {formatWhen(raid.starts_at, meta.timezone)}
                <span className="text-muted"> ({timeLeft(raid.starts_at)})</span>
              </p>
            </div>
            <Menu
              items={[
                { label: 'Cambiar día, hora o notas', onClick: () => setOpen('edit') },
                { label: 'Apuntar o quitar a alguien', onClick: () => setOpen('people') },
                ...(raid.discord_url && !over ? [{ label: 'Abrir en Discord', url: raid.discord_url }] : []),
                ...(meta.is_admin ? [{ label: 'Borrar la propuesta', onClick: remove, isDanger: true }] : []),
              ]}
            />
            <button type="button" aria-label="Cerrar" onClick={onClose} className={square}>
              <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true">
                <path d="M5 5 19 19M19 5 5 19" fill="none" stroke="currentColor" strokeWidth="2.500" />
              </svg>
            </button>
          </header>

          {raid.part > 1 && (
            <div>
              <BossBar
                instance={raid.instance}
                dead={dead.size}
                total={instance.bosses.length}
                isLarge
              />
              <p className="mt-2 text-soft">Quedan: {alive.join(', ')}</p>
            </div>
          )}
          {raid.notes && (
            <p className="wrap-anywhere whitespace-pre-line text-soft">{raid.notes}</p>
          )}

          <div className="grid grid-cols-2 gap-x-5 gap-y-4 sm:grid-cols-4">
            {SPOTS.map((spot) => (
              <section key={spot}>
                <h3 className="flex items-center gap-2 border-b border-line pb-1.5 font-semibold">
                  <SpotIcon spot={spot} />
                  {SPOT_LABEL[spot]}
                  <span className="font-normal text-muted">{places.spots[spot].length}</span>
                </h3>
                <ul className="mt-1.5">
                  {places.spots[spot].map((entry) => (
                    <li key={entry.key} className="flex min-h-8 items-center gap-2">
                      <Position entry={entry} />
                      <CharacterFace
                        characterId={entry.characterId}
                        wowClass={entry.wowClass}
                        className="size-6 border"
                      />
                      <Name entry={entry} />
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
          {OTHERS.some((status) => places.others[status].length > 0) && (
            <dl className="flex flex-wrap gap-x-6 gap-y-2">
              {OTHERS.filter((status) => places.others[status].length > 0).map((status) => (
                <div key={status} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <dt className="flex items-center gap-1.5 text-muted">
                    <StatusIcon status={status} className="size-4" />
                    {OTHER_LABEL[status]} {places.others[status].length}
                  </dt>
                  {places.others[status].map((entry) => (
                    <dd key={entry.key} className="flex items-center gap-1.5">
                      <Position entry={entry} />
                      <Name entry={entry} />
                    </dd>
                  ))}
                </div>
              ))}
            </dl>
          )}

          {over ? (
            <p className="border-t border-line pt-4 text-soft">
              Su hora ya ha pasado. Si se hizo, saldrá sola cuando haya un log. Si nadie la grabó,{' '}
              <Link to={`/raid/${raid.id}`} className="text-accent underline">
                ponla a mano
              </Link>
              .
            </p>
          ) : (
            <div className="flex flex-col gap-2 border-t border-line pt-4">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {SPOTS.map((spot) => (
                  <Choice
                    key={spot}
                    isOn={mine?.status === 'yes' && mine.spot === spot}
                    disabled={busy || charactersFor(me, spot, sheets.byId).length === 0}
                    title={
                      charactersFor(me, spot, sheets.byId).length === 0
                        ? 'No tienes ningún personaje de nivel 60 para esto'
                        : undefined
                    }
                    onClick={(isOn) => send(isOn ? null : { status: 'yes', spot })}
                  >
                    <SpotIcon spot={spot} />
                    {SPOT_LABEL[spot]}
                  </Choice>
                ))}
                {OTHERS.map((status) => (
                  <Choice
                    key={status}
                    isOn={mine?.status === status}
                    disabled={busy || (status !== 'no' && !hasCharacters)}
                    onClick={(isOn) => send(isOn ? null : { status })}
                  >
                    <StatusIcon status={status} />
                    {OTHER_LABEL[status]}
                  </Choice>
                ))}
              </div>
              {character && mine && mine.status !== 'no' && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  {candidates.length > 1 && (
                    <CharacterPicker
                      characters={candidates}
                      value={character}
                      disabled={busy}
                      note={(c) => (hasOtherSave(raid, week.saves, c) ? 'Con save' : undefined)}
                      onChange={(id) =>
                        send({ status: mine.status, spot: mine.spot ?? undefined, character_id: id })
                      }
                    />
                  )}
                  {hasOtherSave(raid, week.saves, character) && (
                    <p className="text-accent">
                      {character.name} ya tiene save de otra raid esta semana.
                    </p>
                  )}
                </div>
              )}
              {!hasCharacters && (
                <p className="text-soft">
                  {activeCharacters(me).length > 0 ? (
                    'A las raids van los de nivel 60. Si acabas de subir, abre tu ficha para que se actualice.'
                  ) : (
                    <>
                      Para apuntarte,{' '}
                      <Link to="/personajes" className="text-accent underline">
                        añade tu personaje
                      </Link>
                      .
                    </>
                  )}
                </p>
              )}
              <ErrorText>{error}</ErrorText>
            </div>
          )}
        </div>
      </dialog>
      {open === 'edit' && (
        <RaidForm
          initial={{ starts_at: toLocalInput(raid.starts_at, meta.timezone), notes: raid.notes }}
          onClose={() => setOpen(null)}
          onSubmit={async (values) => {
            const { week: newWeek } = await api.updateRaid(raid.id, values)
            setOpen(null)
            if (newWeek === week.week) await refresh()
            else navigate(`/?semana=${newWeek}&raid=${raid.id}`)
          }}
        />
      )}
      {open === 'people' && <PeopleDialog raid={raid} data={data} onClose={() => setOpen(null)} />}
    </>
  )
}

/** In which order they answered, like in Discord. */
function Position({ entry }: { entry: PlaceEntry }) {
  return (
    <span className="min-w-5 rounded-sm bg-ground px-1 text-center text-sm text-muted">
      {entry.position}
    </span>
  )
}

function Name({ entry }: { entry: PlaceEntry }) {
  return (
    <span
      className="min-w-0 truncate"
      title={entry.characterName ? `${entry.name}, con ${entry.characterName}` : entry.name}
      style={entry.wowClass ? { color: CLASSES[entry.wowClass].color } : undefined}
    >
      {entry.name}
      {entry.isOdd && (
        <span
          role="img"
          aria-label="Ninguno de sus personajes puede ir de esto"
          title="Lo eligió en Discord, pero ninguno de sus personajes puede ir de esto"
          className="ml-1.5 text-accent"
        >
          ⚠
        </span>
      )}
    </span>
  )
}

type ChoiceProps = {
  isOn: boolean
  disabled: boolean
  title?: string
  onClick: (isOn: boolean) => void
  children: React.ReactNode
}

function Choice({ isOn, disabled, title, onClick, children }: ChoiceProps) {
  return (
    <button
      type="button"
      aria-pressed={isOn}
      disabled={disabled}
      title={title}
      onClick={() => onClick(isOn)}
      className={`flex min-h-11 items-center justify-center gap-2 rounded border px-3 transition-colors ${
        isOn
          ? 'border-ink bg-ink font-semibold text-ground'
          : 'border-edge bg-ground hover:bg-raised disabled:border-line disabled:bg-transparent disabled:opacity-40'
      }`}
    >
      {children}
    </button>
  )
}

type MenuItem = { label: string; url?: string; onClick?: () => void; isDanger?: boolean }

function Menu({ items }: { items: MenuItem[] }) {
  const id = useId()
  const button = useRef<HTMLButtonElement>(null)
  const popup = useRef<HTMLDivElement>(null)
  const row = 'flex min-h-10 w-full items-center rounded-sm px-3 text-left hover:bg-raised'
  return (
    <>
      <button
        ref={button}
        type="button"
        popoverTarget={id}
        aria-label="Más opciones"
        title="Más opciones"
        className={square}
      >
        <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true">
          <path
            fill="currentColor"
            fillRule="evenodd"
            d="M10 2h4l.5 2.700 1.900.8L18.700 4l2.800 2.800-1.500 2.300.8 1.900 2.700.5v4l-2.700.5-.8 1.900 1.500 2.300-2.800 2.800-2.300-1.500-1.900.8L14 25h-4l-.5-2.700-1.900-.8L5.300 23l-2.800-2.800L4 17.900 3.200 16l-2.700-.5v-4L3.200 11 4 9.100 2.500 6.800 5.300 4l2.300 1.500 1.900-.8ZM12 9.500a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z"
            transform="translate(1 .1) scale(.915)"
          />
        </svg>
      </button>
      <div
        ref={popup}
        id={id}
        popover="auto"
        onToggle={(event) => {
          if (event.newState !== 'open' || !button.current) return
          placePopup(event.currentTarget, button.current.getBoundingClientRect(), 260)
        }}
        className={`${popupBox} p-2!`}
      >
        {items.map(({ label, url, onClick, isDanger }) =>
          url ? (
            <a key={label} href={url} target="_blank" rel="noreferrer" className={row}>
              {label}
            </a>
          ) : (
            <button
              key={label}
              type="button"
              className={`${row} ${isDanger ? 'text-danger' : ''}`}
              onClick={() => {
                popup.current?.hidePopover()
                onClick?.()
              }}
            >
              {label}
            </button>
          ),
        )}
      </div>
    </>
  )
}
