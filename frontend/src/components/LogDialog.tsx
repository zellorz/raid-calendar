import { useState, type ReactNode } from 'react'
import { api } from '../lib/api'
import type { AppData } from '../lib/context'
import { formatDuration } from '../lib/dates'
import { ROLE_LABEL, activeCharacters, allCharacters, bossLogText } from '../lib/roster'
import type { LogPreview, Raid } from '../lib/types'
import { useAction } from '../lib/useAction'
import ClassName from './ClassName'
import { Button, Dialog, ErrorText } from './ui'

type Props = {
  raid: Raid
  data: AppData
  url: string
  preview: LogPreview
  onClose: () => void
}

/** Show what the log says and let the person confirm it before saving. */
export default function LogDialog({ raid, data, url, preview, onClose }: Props) {
  // Each person starts as what the server thinks, and can be reassigned here
  const [members, setMembers] = useState(preview.members)
  const [removeAbsent, setRemoveAbsent] = useState(!preview.is_addition) // the other log can have them
  const [addOutsiders, setAddOutsiders] = useState(preview.members.some((m) => m.is_guest))
  const { busy, error, run } = useAction()
  const characters = allCharacters(data)

  // Each person stays in the block where they started, so a wrong choice can be undone
  const outside = new Set(
    preview.members.filter((m) => personOf(m) === null).map((member) => member.name),
  )
  const suggested = members.filter((member) => member.is_suggestion)
  const outsiders = members.filter((member) => outside.has(member.name))
  const known = members.filter((m) => !m.is_suggestion && !outside.has(m.name))
  const taken = new Set(members.map(personOf))
  const absent = preview.absent_character_ids.flatMap((id) => {
    const character = characters.get(id)
    return character && !taken.has(character.player_id ?? -id) ? [character] : []
  })
  const dead = preview.bosses.filter((log) => log.kill_seconds !== null).length

  function assign(name: string, owner: Owner) {
    setMembers(members.map((member) => (member.name === name ? { ...member, ...owner } : member)))
  }

  const row = (member: PreviewMember) => (
    <li key={member.name} className="flex flex-wrap items-center justify-between gap-x-4">
      <span>
        <ClassName name={member.name} wowClass={member.wow_class} />{' '}
        <span className="text-muted">{member.role && ROLE_LABEL[member.role]}</span>
      </span>
      <OwnerSelect member={member} data={data} taken={taken} onChange={assign} />
    </li>
  )

  return (
    <Dialog title="Esto dice el log" onClose={onClose}>
      <form
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault()
          void run(async () => {
            await api.applyLog(raid.id, {
              url,
              pulls: preview.pulls,
              members: members.filter((member) => personOf(member) !== null || addOutsiders),
              remove_character_ids: removeAbsent ? absent.map((character) => character.id) : [],
            })
            await data.refresh()
            onClose()
          })
        }}
      >
        <Block title={`Bosses muertos: ${dead}, en ${formatDuration(preview.seconds * 1000)}`}>
          {preview.is_addition && (
            <p className="mb-1 text-soft">Sumado a los otros logs de esta raid.</p>
          )}
          <ul>
            {preview.bosses.map((log) => (
              <li key={log.boss} className="flex flex-wrap justify-between gap-x-4">
                <span className={log.kill_seconds === null ? '' : 'font-semibold'}>{log.boss}</span>
                <span className="text-soft">{bossLogText(log)}</span>
              </li>
            ))}
          </ul>
        </Block>
        {known.length > 0 && (
          <Block title={`De la guild: ${known.length}`}>
            <People people={known} />
          </Block>
        )}
        {suggested.length > 0 && (
          <Block title="Creo que son del grupo. ¿Es correcto?">
            <ul className="flex flex-col gap-1.5">{suggested.map(row)}</ul>
          </Block>
        )}
        {absent.length > 0 && (
          <Block title="Asistentes que no salen en el log">
            <People people={absent} />
            <Check checked={removeAbsent} onChange={setRemoveAbsent}>
              Quitarlos de la raid
            </Check>
          </Block>
        )}
        {outsiders.length > 0 && (
          <Block title={`De fuera: ${outsiders.length}. Si alguno es del grupo, dime quién.`}>
            <Check checked={addOutsiders} onChange={setAddOutsiders}>
              Añadirlos como invitados
            </Check>
            <ul className="flex flex-col gap-1.5">{outsiders.map(row)}</ul>
          </Block>
        )}
        {!preview.has_roles && (
          <p className="text-soft">
            Este log no dice los roles. Quien no lo tenga saldrá como «Sin rol» y podrás ponérselo
            en la raid.
          </p>
        )}
        <ErrorText>{error}</ErrorText>
        <div className="flex gap-2">
          <Button type="submit" variant="primary" disabled={busy}>
            Guardar en la raid
          </Button>
          <Button onClick={onClose}>Cancelar</Button>
        </div>
      </form>
    </Dialog>
  )
}

type PreviewMember = LogPreview['members'][number]
type Owner = Pick<PreviewMember, 'player_id' | 'character_id'>

/** To count people. A character of the guild without a player is someone else. */
const personOf = ({ player_id, character_id }: Owner) =>
  player_id ?? (character_id && -character_id)

/** Say who someone in the log is: an outsider, a known character or a new one of a player. */
function OwnerSelect({
  member,
  data,
  taken,
  onChange,
}: {
  member: PreviewMember
  data: AppData
  taken: Set<number | null>
  onChange: (name: string, owner: Owner) => void
}) {
  // The value is "player" or "player-character"
  const value = member.player_id === null ? '' : [member.player_id, member.character_id ?? 'new'].join('-')
  return (
    <select
      aria-label={`Quién es ${member.name}`}
      className="min-h-11 max-w-44 rounded border border-edge bg-ground px-2"
      value={value}
      onChange={(event) => {
        const [player, character] = event.target.value.split('-')
        onChange(member.name, {
          player_id: player ? Number(player) : null,
          character_id: character && character !== 'new' ? Number(character) : null,
        })
      }}
    >
      <option value="">De fuera</option>
      {data.players
        .filter((player) => player.id === member.player_id || !taken.has(player.id))
        .map((player) => (
          <optgroup key={player.id} label={player.name}>
            {activeCharacters(player).map((character) => (
              <option key={character.id} value={`${player.id}-${character.id}`}>
                Es {character.name}
              </option>
            ))}
            <option value={`${player.id}-new`}>{player.name} (nuevo)</option>
          </optgroup>
        ))}
    </select>
  )
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-1 text-muted">{title}</h3>
      {children}
    </section>
  )
}

function People({ people }: { people: Pick<PreviewMember, 'name' | 'wow_class'>[] }) {
  return (
    <p className="flex flex-wrap gap-x-4 gap-y-1">
      {people.map((person) => (
        <ClassName key={person.name} name={person.name} wowClass={person.wow_class} />
      ))}
    </p>
  )
}

function Check({
  checked,
  onChange,
  children,
}: {
  checked: boolean
  onChange: (checked: boolean) => void
  children: ReactNode
}) {
  return (
    <label className="mt-1 flex min-h-11 cursor-pointer items-center gap-3">
      <input
        type="checkbox"
        className="size-5 shrink-0 accent-accent"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      {children}
    </label>
  )
}
