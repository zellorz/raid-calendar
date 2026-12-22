import { useState } from 'react'
import { api } from '../lib/api'
import { ROLES, ROLE_LABEL, activeCharacters, findSave } from '../lib/roster'
import type { Player, Raid, Role, Save, Status } from '../lib/types'
import { useAction } from '../lib/useAction'
import { Button, ErrorText, Link, fieldClass } from './ui'

const ANSWERS: [Status, string][] = [
  ['yes', 'Voy'],
  ['maybe', 'Quizá'],
  ['no', 'No puedo'],
]

type Props = { raid: Raid; me: Player; saves: Save[]; onChange: () => Promise<void> }

/** The answer of the person using this browser. */
export default function SignupBar({ raid, me, saves, onChange }: Props) {
  const characters = activeCharacters(me)
  const signup = raid.signups.find((s) => s.player_id === me.id)
  // Once this raid has kills, the save comes from the raid itself: nothing to warn about
  const hasSave = (id: number) =>
    raid.kills.length === 0 && findSave(saves, id, raid.instance) !== undefined

  // Until the person chooses: the one already signed, else one without a save, else the first
  const [chosenId, setChosenId] = useState<number | null>(null)
  const [chosenRole, setChosenRole] = useState<Role | null>(null)
  const character =
    characters.find((c) => c.id === (chosenId ?? signup?.character_id)) ??
    characters.find((c) => !hasSave(c.id)) ??
    characters[0]
  const signedWithThis = signup?.character_id === character?.id
  const role = chosenRole ?? (signedWithThis ? signup?.role : null) ?? character?.role
  const { busy, error, run } = useAction()

  if (!character) {
    return (
      <p className="text-soft">
        Para apuntarte,{' '}
        <Link to="/personajes" className="text-accent underline">
          añade tu personaje
        </Link>
        .
      </p>
    )
  }

  function send(status: Status, characterId = character.id, newRole = role) {
    return run(async () => {
      await api.setSignup(
        raid.id,
        me.id,
        status === 'no' ? { status } : { status, character_id: characterId, role: newRole },
      )
      await onChange()
    })
  }

  function pickCharacter(id: number) {
    const picked = characters.find((c) => c.id === id)!
    setChosenId(id)
    setChosenRole(null)
    // Already going: changing the character updates the answer at once
    if (signup && signup.status !== 'no') void send(signup.status, id, picked.role)
  }

  function pickRole(newRole: Role) {
    setChosenRole(newRole)
    if (signup && signup.status !== 'no') void send(signup.status, character.id, newRole)
  }

  const isSaved = hasSave(character.id)
  const free = characters.find((c) => !hasSave(c.id))

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2 sm:max-w-md">
        <select
          aria-label="Personaje"
          className={fieldClass}
          value={character.id}
          disabled={busy}
          onChange={(event) => pickCharacter(Number(event.target.value))}
        >
          {characters.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
              {hasSave(c.id) ? ' (con save)' : ''}
            </option>
          ))}
        </select>
        <select
          aria-label="Rol"
          className={fieldClass}
          value={role}
          disabled={busy}
          onChange={(event) => pickRole(event.target.value as Role)}
        >
          {ROLES.map((value) => (
            <option key={value} value={value}>
              {ROLE_LABEL[value]}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Tu respuesta">
        {ANSWERS.map(([status, label]) => (
          <Button
            key={status}
            variant={signup?.status === status ? 'selected' : 'secondary'}
            aria-pressed={signup?.status === status}
            disabled={busy}
            onClick={() => void send(status)}
          >
            {label}
          </Button>
        ))}
      </div>
      {isSaved && (
        <p className="text-accent">
          {character.name} ya tiene save esta semana.{' '}
          {free && (
            <button type="button" className="underline" onClick={() => pickCharacter(free.id)}>
              Usar {free.name}, que está libre
            </button>
          )}
        </p>
      )}
      <ErrorText>{error}</ErrorText>
    </div>
  )
}
