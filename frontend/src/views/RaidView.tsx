import { useState } from 'react'
import RaidForm from '../components/RaidForm'
import ShareButton from '../components/ShareButton'
import SignupBar from '../components/SignupBar'
import { Button, Dialog, ErrorText, Field, Link, fieldClass } from '../components/ui'
import { api } from '../lib/api'
import type { AppData } from '../lib/context'
import { formatWhen, isOver, toLocalInput } from '../lib/dates'
import { INSTANCE_TEXT, ROLES, ROLE_LABEL, ROLE_PLURAL, activeCharacters, getRoster } from '../lib/roster'
import { navigate } from '../lib/router'
import type { Instance, LootImportResult, Raid, Role } from '../lib/types'
import { useAction } from '../lib/useAction'

type Props = { raid: Raid; data: AppData }

export default function RaidView({ raid, data }: Props) {
  const { meta, players, me, week, instances, refresh } = data
  const instance = instances.get(raid.instance)!
  const [isEditing, setIsEditing] = useState(false)
  const { busy, error, run } = useAction()

  async function remove() {
    if (!window.confirm('¿Borrar esta raid, con sus apuntados y su loot? No se puede deshacer.')) return
    if (await run(() => api.deleteRaid(raid.id))) navigate(`/?semana=${raid.week}`)
  }

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link to={`/?semana=${raid.week}`} className="text-accent underline">
            Volver a la semana
          </Link>
          <h1
            className={`mt-3 font-display text-4xl leading-none font-bold sm:text-5xl ${INSTANCE_TEXT[raid.instance]}`}
          >
            {instance.name}
          </h1>
          <p className="mt-2 text-soft first-letter:uppercase">
            {formatWhen(raid.starts_at, meta.timezone)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <ShareButton raid={raid} instance={instance} players={players} timezone={meta.timezone} />
          <Button onClick={() => setIsEditing(true)}>Editar</Button>
          <Button variant="danger" disabled={busy} onClick={() => void remove()}>
            Borrar
          </Button>
        </div>
      </header>
      <ErrorText>{error}</ErrorText>
      {raid.notes && (
        <p className="max-w-prose wrap-anywhere whitespace-pre-line text-soft">{raid.notes}</p>
      )}
      {!isOver(raid.starts_at) && (
        <SignupBar raid={raid} me={me} saves={week.saves} onChange={refresh} />
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[3fr_2fr]">
        <div className="flex flex-col gap-6">
          <Bosses raid={raid} instance={instance} refresh={refresh} />
          <Loot raid={raid} refresh={refresh} />
        </div>
        <div className="flex flex-col gap-6">
          <Roster raid={raid} data={data} instance={instance} />
          <LogLink key={raid.log_url} raid={raid} refresh={refresh} />
        </div>
      </div>

      {isEditing && (
        <RaidForm
          title="Editar raid"
          instances={meta.instances}
          lockInstance
          initial={{
            instance: raid.instance,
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

const panel = 'rounded bg-panel p-5 sm:p-6'
const heading = 'font-display text-3xl leading-none font-semibold'

type SectionProps = { raid: Raid; refresh: () => Promise<void> }

function Bosses({ raid, instance, refresh }: SectionProps & { instance: Instance }) {
  const { busy, error, run } = useAction()

  function save(bosses: string[]) {
    void run(async () => {
      await api.setKills(raid.id, bosses)
      await refresh()
    })
  }

  return (
    <section className={panel}>
      <div className="mb-3 flex items-baseline justify-between gap-4">
        <h2 className={heading}>Jefes</h2>
        <span className="text-soft">
          {raid.kills.length} de {instance.bosses.length}
        </span>
      </div>
      <p className="mb-3 text-muted">Al marcarlos, quienes fueron quedan con save esta semana.</p>
      <ul>
        {instance.bosses.map((boss) => {
          const isDead = raid.kills.includes(boss)
          return (
            <li key={boss} className="border-b border-line last:border-b-0">
              <label className="flex min-h-11 cursor-pointer items-center gap-3">
                <input
                  type="checkbox"
                  className="size-5 accent-accent"
                  checked={isDead}
                  disabled={busy}
                  onChange={() =>
                    save(isDead ? raid.kills.filter((kill) => kill !== boss) : [...raid.kills, boss])
                  }
                />
                <span className={isDead ? 'font-semibold' : 'text-soft'}>{boss}</span>
              </label>
            </li>
          )
        })}
      </ul>
      <ErrorText>{error}</ErrorText>
    </section>
  )
}

function Roster({ raid, data, instance }: Props & { instance: Instance }) {
  const { players, refresh } = data
  const roster = getRoster(raid, instance, players)
  const [guestName, setGuestName] = useState('')
  const [guestRole, setGuestRole] = useState<Role>('dps')
  const { busy, error, run } = useAction()
  const going = new Set(
    raid.signups.filter((signup) => signup.status === 'yes').map((signup) => signup.player_id),
  )
  const available = players.filter((player) => !going.has(player.id))

  const change = (action: () => Promise<unknown>) =>
    run(async () => {
      await action()
      await refresh()
    })

  return (
    <section className={panel}>
      <div className="mb-4 flex items-baseline justify-between gap-4">
        <h2 className={heading}>Apuntados</h2>
        <span className="text-soft">
          {roster.count} de {instance.size}
        </span>
      </div>
      <div className="flex flex-col gap-4">
        {roster.groups.map((group) => (
          <div key={group.role}>
            <h3 className="flex justify-between text-muted">
              {ROLE_PLURAL[group.role]}
              {group.missing > 0 && !isOver(raid.starts_at) && (
                <span className="text-accent">
                  {group.missing === 1 ? 'falta 1' : `faltan ${group.missing}`}
                </span>
              )}
            </h3>
            <ul>
              {group.members.map((member) => (
                <li key={member.key} className="flex items-center justify-between gap-3">
                  <span className="min-w-0 wrap-anywhere" style={{ color: member.color }}>
                    {member.name}
                    {member.guestId && <span className="text-muted"> (invitado)</span>}
                  </span>
                  <button
                    type="button"
                    disabled={busy}
                    aria-label={`Quitar a ${member.name}`}
                    className="min-h-11 px-2 text-muted hover:text-ink"
                    onClick={() =>
                      void change(() =>
                        member.guestId
                          ? api.deleteGuest(raid.id, member.guestId)
                          : api.deleteSignup(raid.id, member.playerId!),
                      )
                    }
                  >
                    Quitar
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
        {(['maybe', 'no'] as const).map(
          (status) =>
            roster[status].length > 0 && (
              <div key={status}>
                <h3 className="text-muted">{status === 'maybe' ? 'Quizá' : 'No pueden'}</h3>
                <p className="wrap-anywhere">{roster[status].join(', ')}</p>
              </div>
            ),
        )}
        {roster.pending.length > 0 && (
          <div>
            <h3 className="text-muted">Por contestar</h3>
            <p className="wrap-anywhere">{roster.pending.join(', ')}</p>
          </div>
        )}

        <div className="flex flex-col gap-3 border-t border-line pt-4">
          <Field label="Apuntar a alguien del grupo">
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
                  {activeCharacters(player).map((character) => (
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
              if (await change(() => api.addGuest(raid.id, { name: guestName, role: guestRole })))
                setGuestName('')
            }}
          >
            <span className="text-muted">Añadir un invitado</span>
            <div className="flex flex-wrap gap-2">
              <input
                aria-label="Nombre del invitado"
                className={`${fieldClass} min-w-32 flex-1`}
                placeholder="Nombre"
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
              <Button type="submit" disabled={busy}>
                Añadir
              </Button>
            </div>
          </form>
          <ErrorText>{error}</ErrorText>
        </div>
      </div>
    </section>
  )
}

function LogLink({ raid, refresh }: SectionProps) {
  const [url, setUrl] = useState(raid.log_url ?? '')
  const { busy, error, run } = useAction()
  return (
    <section className={panel}>
      <h2 className={`${heading} mb-4`}>Log</h2>
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault()
          void run(async () => {
            await api.updateRaid(raid.id, { log_url: url.trim() || null })
            await refresh()
          })
        }}
      >
        {raid.log_url && (
          <a
            href={raid.log_url}
            target="_blank"
            rel="noreferrer"
            className="font-semibold text-accent underline"
          >
            Abrir en Warcraft Logs
          </a>
        )}
        <Field label="Enlace de Warcraft Logs">
          <input
            type="url"
            className={fieldClass}
            placeholder="https://forever.warcraftlogs.com/reports/…"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
          />
        </Field>
        <ErrorText>{error}</ErrorText>
        <Button
          type="submit"
          className="self-start"
          disabled={busy || url.trim() === (raid.log_url ?? '')}
        >
          Guardar enlace
        </Button>
      </form>
    </section>
  )
}

function Loot({ raid, refresh }: SectionProps) {
  const [isImporting, setIsImporting] = useState(false)
  const [result, setResult] = useState<LootImportResult | null>(null)
  const { busy, error, run } = useAction()

  return (
    <section className={panel}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className={heading}>Loot</h2>
        <div className="flex gap-2">
          {raid.loot.length > 0 && (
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
                {item.item_name}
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
