import { useContext, useState } from 'react'
import BossGrid from '../components/BossGrid'
import BossList from '../components/BossList'
import CharacterFace from '../components/CharacterFace'
import ClassName from '../components/ClassName'
import ContinueDialog from '../components/ContinueDialog'
import FinishButton from '../components/FinishButton'
import GroupPhoto from '../components/GroupPhoto'
import LiveLabel from '../components/LiveLabel'
import LiveRaid from '../components/LiveRaid'
import LogDialog from '../components/LogDialog'
import LogButtons from '../components/LogButtons'
import Performances from '../components/Performances'
import RaidDates from '../components/RaidDates'
import RaidForm from '../components/RaidForm'
import RaidNumbers from '../components/RaidNumbers'
import RoleIcon from '../components/RoleIcon'
import { Button, Dialog, ErrorText, Field, Link, fieldClass } from '../components/ui'
import { raidSlug } from '../data/raids'
import { api } from '../lib/api'
import { raidLogs } from '../lib/logs'
import { itemUrl } from '../lib/sheet'
import type { AppData } from '../lib/context'
import { formatWhen, hasStarted, isOver, toLocalInput } from '../lib/dates'
import {
  CLASSES,
  INSTANCE_BORDER,
  INSTANCE_TEXT,
  ROLES,
  ROLE_LABEL,
  raidCharacters,
  allCharacters,
  deadBosses,
  getRoster,
  groupLabel,
  raidTitle,
  wasDone,
  type Member,
} from '../lib/roster'
import { navigate } from '../lib/router'
import { SheetsContext } from '../lib/sheetsContext'
import type { Instance, LogPreview, LootImportResult, Raid, Role, WowClass } from '../lib/types'
import { useAction } from '../lib/useAction'

type Props = { raid: Raid; data: AppData }

export default function RaidView({ raid, data }: Props) {
  const { meta, players, week, instances, refresh } = data
  const instance = instances.get(raid.instance)!
  const over = isOver(raid.starts_at) || wasDone(raid)
  const isClosed = raid.is_closed
  const isPastWeek = hasStarted(week.ends_at)
  const creator = players.find((player) => player.id === raid.created_by_id)
  const [isEditing, setIsEditing] = useState(false)
  const { busy, error, run } = useAction()

  async function remove() {
    const log = raid.log_urls.length > 0 ? ' Su log no volverá a crearla.' : ''
    const question =
      wasDone(raid) && raid.was_proposed
        ? `¿Quitar esta raid? La propuesta vuelve a quedar como estaba, con sus respuestas.${log}`
        : `¿Borrar esta raid, con sus asistentes y su loot${raid.discord_url ? ', y su canal de Discord' : ''}? No se puede deshacer.${log}`
    if (!window.confirm(question)) return
    if (await run(() => api.deleteRaid(raid.id))) navigate(`/?semana=${raid.week}`)
  }

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link to={`/?semana=${raid.week}`} className="text-accent underline">
            Volver a la semana
          </Link>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
            <h1
              className={`font-display text-4xl leading-none font-bold sm:text-5xl ${INSTANCE_TEXT[raid.instance]}`}
            >
              {raidTitle(raid, instance)}
            </h1>
            {raid.is_live ? (
              <LiveLabel className={`${tag} border-accent`} />
            ) : wasDone(raid) ? (
              <span className={`${tag} ${INSTANCE_BORDER[raid.instance]}`}>Hecha</span>
            ) : null}
          </div>
          <p className="mt-2 text-soft first-letter:uppercase">
            {formatWhen(raid.starts_at, meta.timezone)}
          </p>
          {creator && <p className="text-muted">Creada por {creator.name}</p>}
          {isPastWeek && !raid.was_skipped && (
            <p className="text-muted">Cerrada: es de una semana pasada.</p>
          )}
          {raid.was_skipped && (
            <p className="text-muted">
              {raid.is_retired
                ? 'Ya no hace falta: la raid se acabó otro día. Si se hizo, añade su log.'
                : 'No sale en la semana porque no se hizo. Si sí se hizo, añade su log.'}
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {raid.discord_url && !over && (
            <a
              href={raid.discord_url}
              target="_blank"
              rel="noreferrer"
              className="flex min-h-11 items-center rounded border border-edge px-4 transition-colors hover:bg-raised"
            >
              Ver en Discord
            </a>
          )}
          {(!isClosed || meta.is_admin) && (
            <Button onClick={() => setIsEditing(true)}>Editar</Button>
          )}
          {meta.is_admin && (
            <Button variant="danger" disabled={busy} onClick={() => void remove()}>
              Borrar
            </Button>
          )}
        </div>
      </header>
      <ErrorText>{error}</ErrorText>
      {raid.notes && (
        <p className="max-w-prose wrap-anywhere whitespace-pre-line text-soft">{raid.notes}</p>
      )}
      {raid.is_live && <LiveRaid raid={raid} refresh={refresh} className="max-w-xl" />}
      <RaidDates raid={raid} data={data} />

      <GroupPhoto raid={raid} group={data} />

      <div className="grid items-start gap-6 lg:grid-cols-[3fr_2fr]">
        {/* On a narrow screen both columns become one, with its own order: before the raid, who
            comes goes first; afterwards, the bosses. Loot is always last */}
        <div className="flex flex-col gap-6 max-lg:contents">
          <div className={over ? 'max-lg:order-1' : 'max-lg:order-3'}>
            <Bosses raid={raid} data={data} instance={instance} />
          </div>
          {wasDone(raid) && raid.boss_logs.length > 0 && (
            <section className={`${panel} max-lg:order-1`}>
              <div className="mb-3 flex items-center justify-between gap-4">
                <h2 className={heading}>Resumen</h2>
                <LogButtons urls={raidLogs(raid, week)} owners={data.week.log_owners} />
              </div>
              <RaidNumbers raid={raid} data={data} />
            </section>
          )}
          <div className="max-lg:order-5">
            <Loot raid={raid} refresh={refresh} canClear={!isClosed || meta.is_admin} />
          </div>
        </div>
        <div className="flex flex-col gap-6 max-lg:contents">
          <div className="max-lg:order-2">
            <Roster raid={raid} data={data} instance={instance} />
          </div>
          {raid.performances.length > 0 && (
            <section className={`${panel} max-lg:order-3`}>
              <h2 className={`${heading} mb-4`}>Rendimiento</h2>
              <Performances raid={raid} data={data} />
            </section>
          )}
          <div className="max-lg:order-4">
            <LogLink key={raid.log_urls.join()} raid={raid} data={data} />
          </div>
        </div>
      </div>

      {isEditing && (
        <RaidForm
          initial={{
            starts_at: toLocalInput(raid.starts_at, meta.timezone),
            notes: raid.notes,
          }}
          onClose={() => setIsEditing(false)}
          onSubmit={async ({ starts_at, notes }) => {
            await api.updateRaid(raid.id, { starts_at, notes })
            await refresh()
            setIsEditing(false)
          }}
        />
      )}
    </>
  )
}

const tag = 'rounded-sm border-2 px-2.5 py-0.5 font-semibold'
const panel = 'rounded bg-panel p-5 sm:p-6'
const heading = 'font-display text-3xl leading-none font-semibold'

type SectionProps = { raid: Raid; refresh: () => Promise<void> }

function Bosses({ raid, data, instance }: Props & { instance: Instance }) {
  const { meta, refresh } = data
  const [isContinuing, setIsContinuing] = useState(false)
  const { busy, error, run } = useAction()
  const over = isOver(raid.starts_at) || wasDone(raid)
  const dead = deadBosses(raid).size
  // The log says it. By hand, only the admin, for the day nobody records
  const canEdit = meta.is_admin || !meta.can_read_logs
  const canContinue =
    instance.bosses.length > 1 &&
    dead < instance.bosses.length &&
    (hasStarted(raid.starts_at) || wasDone(raid)) &&
    // After the reset there is no save to go on with
    !hasStarted(data.week.ends_at) &&
    !raid.is_finished

  return (
    <section className={panel}>
      <div className="mb-2 flex items-center justify-between gap-4">
        <h2 className={heading}>
          Bosses <span className="text-soft">{dead}/{instance.bosses.length}</span>
        </h2>
        <Link
          to={`/guia/${raidSlug(raid.instance)}`}
          className="flex min-h-11 items-center rounded border border-edge px-4 transition-colors hover:bg-raised"
        >
          Ver la guía
        </Link>
      </div>
      {over && dead === 0 && meta.can_read_logs && (
        <p className="mb-1 text-muted">Los que cayeron salen solos cuando haya log.</p>
      )}
      <div className="mt-3">
        <BossGrid
          instance={instance}
          kills={raid.kills}
          earlier={raid.earlier_kills}
          logs={raid.boss_logs}
          links={raid.boss_links}
        />
      </div>
      {canEdit && (
        <details className="mt-4 border-t border-line pt-2">
          <summary className="min-h-11 cursor-pointer py-2.5 text-accent underline">
            Marcarlos a mano
          </summary>
          <p className="text-muted">Quienes vinieron quedan con ese save.</p>
          <BossList
            instance={instance}
            kills={raid.kills}
            earlier={raid.earlier_kills}
            disabled={busy}
            onChange={(kills) =>
              void run(async () => {
                await api.setKills(raid.id, kills)
                await refresh()
              })
            }
          />
        </details>
      )}
      <ErrorText>{error}</ErrorText>
      {canContinue && (
        <div className="mt-4 flex flex-wrap items-start gap-2 border-t border-line pt-4">
          <Button onClick={() => setIsContinuing(true)}>Seguir otro día</Button>
          {meta.is_admin && wasDone(raid) && <FinishButton raid={raid} refresh={refresh} />}
        </div>
      )}
      {raid.is_finished && (
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line pt-4">
          <span className="grow text-soft">Dada por acabada esta semana.</span>
          {meta.is_admin && !hasStarted(data.week.ends_at) && (
            <Button
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await api.reopenRaid(raid.id)
                  await refresh()
                })
              }
            >
              Reabrir
            </Button>
          )}
        </div>
      )}
      {isContinuing && (
        <ContinueDialog
          raid={raid}
          instance={instance}
          weekStart={data.week.starts_at}
          me={data.me}
          onClose={() => setIsContinuing(false)}
        />
      )}
    </section>
  )
}

function Roster({ raid, data, instance }: Props & { instance: Instance }) {
  const { players, me, refresh } = data
  const sheets = useContext(SheetsContext)
  const roster = getRoster(raid, data)
  const over = isOver(raid.starts_at) || wasDone(raid)
  const [guestName, setGuestName] = useState('')
  const [guestRole, setGuestRole] = useState<Role>('dps')
  const [guestClass, setGuestClass] = useState<WowClass | ''>('')
  const { busy, error, run } = useAction()
  // Once it is over, the log says who came
  const canEdit =
    data.meta.is_admin || (!raid.is_closed && (!over || !data.meta.can_read_logs))
  const going = new Set(
    raid.signups.filter((signup) => signup.status === 'yes' || signup.status === 'late').map((signup) => signup.player_id),
  )
  // Yourself you sign up with the big button, until the raid is over
  const available = players.filter(
    (player) =>
      !going.has(player.id) &&
      (over || player.id !== me.id) &&
      raidCharacters(player, sheets.byId).length > 0,
  )
  const camePreviously = [...allCharacters(data).values()].filter((character) =>
    raid.earlier_character_ids.includes(character.id),
  )

  const change = (action: () => Promise<unknown>) =>
    run(async () => {
      await action()
      await refresh()
    })

  function changeRole(member: Member, role: Role) {
    void change(() =>
      member.guestId
        ? api.updateGuest(raid.id, member.guestId, {
            name: member.name,
            role,
            wow_class: member.wowClass ?? null,
          })
        : member.playerId
          ? api.setSignup(raid.id, member.playerId, {
              status: 'yes',
              character_id: member.characterId,
              role,
            })
          : api.setFreeRole(raid.id, member.characterId!, role),
    )
  }

  return (
    <section className={panel}>
      <div className="mb-4 flex items-baseline justify-between gap-4">
        <h2 className={heading}>Asistentes</h2>
        <span className="text-soft">
          {roster.count} de {instance.size}
        </span>
      </div>
      <div className="flex flex-col gap-4">
        {roster.groups.map((group) => (
          <div key={group.role ?? 'none'}>
            <h3 className="flex items-center gap-1.5 border-b border-line pb-1 font-display text-xl leading-6 font-semibold">
              {group.role && <RoleIcon role={group.role} />}
              {groupLabel(group.role)}
              <span className="ml-auto text-muted">{group.members.length}</span>
            </h3>
            <ul>
              {group.members.map((member) => (
                <li key={member.key} className="flex min-h-13 items-center justify-between gap-3">
                  <CharacterFace
                    characterId={member.characterId}
                    wowClass={member.wowClass}
                    className="size-10"
                  />
                  <span className="flex min-w-0 grow flex-wrap items-center gap-x-1.5">
                    <ClassName
                      name={member.name}
                      wowClass={member.wowClass}
                      characterId={member.characterId}
                      isGuest={member.guestId !== undefined}
                    />
                    {member.guestId && <span className="text-muted">(invitado)</span>}
                    {!member.guestId && !member.playerId && !member.characterId && (
                      <span className="text-muted">(en Discord)</span>
                    )}
                  </span>
                  {canEdit && (member.guestId || member.playerId || member.characterId) && (
                    <>
                      <select
                        aria-label={`Rol de ${member.name}`}
                        className="min-h-11 rounded bg-transparent text-muted hover:text-ink [&_option]:bg-panel"
                        value={group.role ?? ''}
                        disabled={busy}
                        onChange={(event) => changeRole(member, event.target.value as Role)}
                      >
                        {group.role === null && <option value="">Sin rol</option>}
                        {ROLES.map((role) => (
                          <option key={role} value={role}>
                            {ROLE_LABEL[role]}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={busy}
                        aria-label={`Quitar a ${member.name}`}
                        className="min-h-11 px-2 text-muted hover:text-ink"
                        onClick={() =>
                          void change(() =>
                            member.guestId
                              ? api.deleteGuest(raid.id, member.guestId)
                              : member.playerId
                                ? api.deleteSignup(raid.id, member.playerId)
                                : api.removeFree(raid.id, member.characterId!),
                          )
                        }
                      >
                        Quitar
                      </button>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
        {[
          { title: 'Quizá', members: roster.maybe },
          { title: 'No van', members: over ? [] : roster.absent },
        ].map(
          ({ title, members }) =>
            members.length > 0 && (
              <div key={title}>
                <h3 className="text-muted">{title}</h3>
                <p className="flex flex-wrap gap-x-4 gap-y-1">
                  {members.map((member) => (
                    <ClassName
                      key={member.key}
                      name={member.name}
                      wowClass={member.wowClass}
                      characterId={member.characterId}
                      isGuest={member.guestId !== undefined}
                    />
                  ))}
                </p>
              </div>
            ),
        )}
        {camePreviously.length > 0 && (
          <div>
            <h3 className="text-muted">Vinieron el otro día</h3>
            <p className="flex flex-wrap gap-x-4 gap-y-1">
              {camePreviously.map((character) => (
                <ClassName
                  key={character.id}
                  name={character.name}
                  wowClass={character.wow_class}
                  characterId={character.id}
                />
              ))}
            </p>
          </div>
        )}
        {canEdit && (
          <div className="flex flex-col gap-3 border-t border-line pt-4">
            <Field label={over ? 'Añadir a alguien que vino' : 'Apuntar a otra persona del grupo'}>
              <select
                className={fieldClass}
                value=""
                disabled={busy}
                onChange={(event) => {
                  const id = Number(event.target.value)
                  const player = available.find((p) => p.characters.some((c) => c.id === id))
                  if (player)
                    void change(() =>
                      api.setSignup(raid.id, player.id, { status: 'yes', character_id: id }),
                    )
                }}
              >
                <option value="">Elige personaje</option>
                {available.map((player) => (
                  <optgroup key={player.id} label={player.name}>
                    {raidCharacters(player, sheets.byId).map((character) => (
                      <option key={character.id} value={character.id}>
                        {character.name} ({ROLE_LABEL[character.role]})
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </Field>
              <form
                className="flex flex-col gap-1.5"
                onSubmit={async (event) => {
                  event.preventDefault()
                  if (await change(() => api.addGuest(raid.id, {
                        name: guestName,
                        role: guestRole,
                        wow_class: guestClass || null,
                      })))
                    {
                    setGuestName('')
                    setGuestClass('')
                  }
                }}
              >
                <span className="text-muted">Añadir a alguien de fuera</span>
                <div className="flex flex-wrap gap-2">
                  <input
                    aria-label="Nombre del invitado"
                    className={`${fieldClass} min-w-32 flex-1`}
                    placeholder="Nombre y apellido"
                    value={guestName}
                    onChange={(event) => setGuestName(event.target.value)}
                    required
                    minLength={2}
                    maxLength={40}
                  />
                  <select
                    aria-label="Rol del invitado"
                    className={`${fieldClass} w-auto!`}
                    value={guestRole}
                    onChange={(event) => setGuestRole(event.target.value as Role)}
                  >
                    {ROLES.map((role) => (
                      <option key={role} value={role}>
                        {ROLE_LABEL[role]}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Clase del invitado"
                    className={`${fieldClass} w-auto!`}
                    value={guestClass}
                    onChange={(event) => setGuestClass(event.target.value as WowClass | '')}
                  >
                    <option value="">Clase (opcional)</option>
                    {Object.entries(CLASSES).map(([value, { label }]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                  <Button type="submit" disabled={busy}>
                    Añadir
                  </Button>
                </div>
              </form>
            <ErrorText>{error}</ErrorText>
          </div>
        )}
      </div>
    </section>
  )
}

function LogLink({ raid, data }: Props) {
  const canRead = data.meta.can_read_logs
  const hasLogs = raid.log_urls.length > 0
  const [url, setUrl] = useState('')
  const [preview, setPreview] = useState<LogPreview | null>(null)
  const { busy, error, run } = useAction()

  function saveLink(link: string | null) {
    void run(async () => {
      await api.updateRaid(raid.id, { log_url: link })
      await data.refresh()
    })
  }

  return (
    <section className={panel}>
      <h2 className={`${heading} mb-4`}>Log</h2>
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault()
          if (canRead) void run(async () => setPreview(await api.previewLog(raid.id, url.trim())))
          else saveLink(url.trim())
        }}
      >
        <Field label={hasLogs && canRead ? 'Sumar otro log de esta raid' : 'Enlace de Warcraft Logs'}>
          <input
            type="url"
            className={fieldClass}
            placeholder="https://forever.warcraftlogs.com/reports/…"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
          />
        </Field>
        <ErrorText>{error}</ErrorText>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={busy || !url.trim()}>
            {!canRead ? 'Guardar' : busy ? 'Leyendo…' : 'Leer el log'}
          </Button>
          {hasLogs && (data.meta.is_admin || !canRead) && (
            <Button
              variant="danger"
              disabled={busy}
              onClick={() => {
                if (window.confirm(
                  '¿Quitar los logs de esta raid, con sus wipes, tiempos y números? Los bosses, los asistentes y el loot se quedan, y la raid sigue cerrada.',
                ))
                  saveLink(null)
              }}
            >
              Quitar los logs
            </Button>
          )}
        </div>
      </form>
      {preview && (
        <LogDialog
          raid={raid}
          data={data}
          url={url.trim()}
          preview={preview}
          onClose={() => setPreview(null)}
        />
      )}
    </section>
  )
}

function Loot({ raid, refresh, canClear }: SectionProps & { canClear: boolean }) {
  const [isImporting, setIsImporting] = useState(false)
  const [result, setResult] = useState<LootImportResult | null>(null)
  const { busy, error, run } = useAction()

  return (
    <section className={panel}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className={heading}>Loot</h2>
        <div className="flex gap-2">
          {raid.loot.length > 0 && canClear && (
            <Button
              variant="danger"
              disabled={busy}
              onClick={() => {
                if (!window.confirm('¿Quitar todo el loot importado de esta raid?')) return
                setResult(null)
                void run(async () => {
                  await api.clearLoot(raid.id)
                  await refresh()
                })
              }}
            >
              Vaciar
            </Button>
          )}
          <Button onClick={() => setIsImporting(true)}>Importar de Gargul</Button>
        </div>
      </div>
      <ErrorText>{error}</ErrorText>
      {result && (
        <p role="status" className="mb-3 text-accent">
          {result.added === 1 ? '1 objeto nuevo.' : `${result.added} objetos nuevos.`}
          {result.already_there > 0 && ` ${result.already_there} ya estaban.`}
          {result.outside_raid > 0 && ` ${result.outside_raid} de otras noches, sin importar.`}
        </p>
      )}
      {raid.loot.length === 0 ? (
        <p className="text-soft">Todavía no hay loot de esta raid.</p>
      ) : (
        <ul>
          {raid.loot.map((item) => (
            <li
              key={item.id}
              className="flex justify-between gap-4 border-b border-line py-2.5 last:border-b-0"
            >
              <span className="wrap-anywhere">
                <a
                  href={itemUrl(item.item_id)}
                  target="_blank"
                  rel="noreferrer"
                  className="underline decoration-edge underline-offset-3 hover:decoration-ink"
                >
                  {item.item_name}
                </a>
                {item.is_offspec && <span className="text-muted"> (offspec)</span>}
              </span>
              <span className="text-right wrap-anywhere text-soft">
                {item.awarded_to ?? 'Desencantado'}
              </span>
            </li>
          ))}
        </ul>
      )}
      {isImporting && (
        <ImportDialog
          raid={raid}
          onClose={() => setIsImporting(false)}
          onDone={async (imported) => {
            await refresh()
            setResult(imported)
            setIsImporting(false)
          }}
        />
      )}
    </section>
  )
}

function ImportDialog({
  raid,
  onClose,
  onDone,
}: {
  raid: Raid
  onClose: () => void
  onDone: (result: LootImportResult) => Promise<void>
}) {
  const [text, setText] = useState('')
  const { busy, error, run } = useAction()
  return (
    <Dialog title="Importar loot" onClose={onClose}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault()
          void run(async () => onDone(await api.importLoot(raid.id, text)))
        }}
      >
        <p className="text-soft">
          En el juego, quien repartió el loot escribe <code className="text-ink">/gl export</code>,
          elige el formato Detailed (JSON) y copia todo el texto. Solo entra el loot de esta noche.
        </p>
        <Field label="Texto de Gargul">
          <textarea
            className={`${fieldClass} py-2 font-mono text-sm!`}
            rows={7}
            required
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
        </Field>
        <ErrorText>{error}</ErrorText>
        <div className="flex gap-2">
          <Button type="submit" variant="primary" disabled={busy}>
            Importar
          </Button>
          <Button onClick={onClose}>Cancelar</Button>
        </div>
      </form>
    </Dialog>
  )
}
