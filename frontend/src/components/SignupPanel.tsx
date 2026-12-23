import { useState } from 'react'
import { api } from '../lib/api'
import { ROLES, ROLE_LABEL, activeCharacters, findSave } from '../lib/roster'
import type { Character, Player, Raid, Role, Save, Status } from '../lib/types'
import { useAction } from '../lib/useAction'
import CharacterFace from './CharacterFace'
import ClassName from './ClassName'
import RoleIcon from './RoleIcon'
import { Button, ErrorText, Link, fieldClass } from './ui'

type Props = {
  raid: Raid
  me: Player
  saves: Save[]
  onChange: () => Promise<void>
  large?: boolean
}

/** The answer of the person using this browser. Before answering, one button for each of their
 * characters; afterwards only the answer, with the rest behind "Editar". */
export default function SignupPanel({ raid, me, saves, onChange, large = false }: Props) {
  const { busy, error, run } = useAction()
  const [isEditing, setIsEditing] = useState(false)
  const characters = activeCharacters(me)
  const signup = raid.signups.find((s) => s.player_id === me.id)
  const signed = characters.find((c) => c.id === signup?.character_id)

  // A save matters only when it comes from another raid, not from this one or its first part
  const hasSave = (character: Character) =>
    raid.kills.length === 0 &&
    !raid.earlier_character_ids.includes(character.id) &&
    findSave(saves, character.id, raid.instance) !== undefined
  const free = characters.find((c) => !hasSave(c))

  if (characters.length === 0) {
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

  function send(status: Status, character?: Character, role?: Role) {
    void run(async () => {
      await api.setSignup(
        raid.id,
        me.id,
        status === 'no' ? { status } : { status, character_id: character!.id, role },
      )
      await onChange()
      setIsEditing(false)
    })
  }

  const warning = signup?.status === 'yes' && signed && hasSave(signed) && (
    <p className="text-accent">
      {signed.name} ya tiene save de otra raid esta semana.
      {free && ` ${free.name} está libre.`}
    </p>
  )

  if (signup && !isEditing && (signed || signup.status === 'no')) {
    return (
      <div className="flex flex-col gap-3">
        <div
          className={`flex items-center gap-3 rounded border-l-4 bg-raised py-2.5 pr-3 pl-3.5 ${ANSWER[signup.status].border}`}
        >
          {signed && signup.status !== 'no' && (
            <CharacterFace
              characterId={signed.id}
              wowClass={signed.wow_class}
              className={large ? 'size-14' : 'size-11'}
            />
          )}
          <div className="min-w-0 grow leading-tight">
            <p className={`font-semibold ${ANSWER[signup.status].text}`}>
              {ANSWER[signup.status].label}
            </p>
            {signed && signup.status !== 'no' && (
              <p className="flex flex-wrap items-center gap-x-3">
                <ClassName
                  name={signed.name}
                  wowClass={signed.wow_class}
                  hasLink={false}
                  className="font-semibold"
                />
                <RoleName role={signup.role ?? signed.role} />
              </p>
            )}
          </div>
          <Button onClick={() => setIsEditing(true)}>Editar</Button>
        </div>
        {warning}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Apúntate con un personaje">
        {characters.map((character) => {
          const isGoing = signup?.status === 'yes' && signed?.id === character.id
          return (
            <button
              key={character.id}
              type="button"
              disabled={busy}
              aria-pressed={isGoing}
              onClick={() => send('yes', character)}
              className={`flex items-center gap-3 rounded py-1.5 pr-4 pl-1.5 text-left transition-colors disabled:opacity-50 ${
                large ? 'w-full' : ''
              } ${
                isGoing
                  ? 'bg-raised outline-2 -outline-offset-2 outline-accent'
                  : 'border border-accent hover:bg-raised'
              }`}
            >
              <CharacterFace
                characterId={character.id}
                wowClass={character.wow_class}
                className={large ? 'size-14' : 'size-11'}
              />
              <span className="leading-tight">
                <ClassName
                  name={character.name}
                  wowClass={character.wow_class}
                  hasLink={false}
                  className="font-semibold"
                />
                <span className="flex items-center gap-x-1.5">
                  <RoleName role={isGoing && signup.role ? signup.role : character.role} />
                  {hasSave(character) && <span className="text-accent">, con save</span>}
                </span>
              </span>
            </button>
          )
        })}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant={signup?.status === 'maybe' ? 'selected' : 'secondary'}
          aria-pressed={signup?.status === 'maybe'}
          disabled={busy}
          onClick={() => send('maybe', signed ?? free ?? characters[0])}
        >
          Quizá
        </Button>
        <Button
          variant={signup?.status === 'no' ? 'selected' : 'secondary'}
          aria-pressed={signup?.status === 'no'}
          disabled={busy}
          onClick={() => send('no')}
        >
          No puedo
        </Button>
        {signup && signed && (
          <label className="flex items-center gap-2 text-muted">
            Rol
            <select
              aria-label="Tu rol"
              className={`${fieldClass} w-auto!`}
              value={signup.role ?? signed.role}
              disabled={busy}
              onChange={(event) => send(signup.status, signed, event.target.value as Role)}
            >
              {ROLES.map((role) => (
                <option key={role} value={role}>
                  {ROLE_LABEL[role]}
                </option>
              ))}
            </select>
          </label>
        )}
        {isEditing && (
          <Button className="ml-auto" onClick={() => setIsEditing(false)}>
            Cerrar
          </Button>
        )}
      </div>
      {warning}
      <ErrorText>{error}</ErrorText>
    </div>
  )
}

const ANSWER: Record<Status, { label: string; text: string; border: string }> = {
  yes: { label: 'Apuntado', text: 'text-[#3ddc3d]', border: 'border-[#3ddc3d]' },
  maybe: { label: 'Quizá vengas', text: 'text-accent', border: 'border-accent' },
  no: { label: 'No puedes venir', text: 'text-soft', border: 'border-edge' },
}

function RoleName({ role }: { role: Role }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-soft">
      <RoleIcon role={role} className="size-3.5" />
      {ROLE_LABEL[role]}
    </span>
  )
}
