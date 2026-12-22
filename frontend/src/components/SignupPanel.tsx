import { api } from '../lib/api'
import { ROLES, ROLE_LABEL, activeCharacters, findSave } from '../lib/roster'
import type { Character, Player, Raid, Role, Save, Status } from '../lib/types'
import { useAction } from '../lib/useAction'
import ClassName from './ClassName'
import { Button, ErrorText, Link, fieldClass } from './ui'

type Props = {
  raid: Raid
  me: Player
  saves: Save[]
  onChange: () => Promise<void>
  large?: boolean
}

/** The answer of the person using this browser: one button for each of their characters. */
export default function SignupPanel({ raid, me, saves, onChange, large = false }: Props) {
  const { busy, error, run } = useAction()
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
    })
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Tu respuesta">
        {characters.map((character) => {
          const isGoing = signup?.status === 'yes' && signed?.id === character.id
          const role = isGoing && signup.role ? signup.role : character.role
          return (
            <button
              key={character.id}
              type="button"
              disabled={busy}
              aria-pressed={isGoing}
              onClick={() => send('yes', character)}
              className={`flex flex-wrap items-center gap-x-2 rounded px-4 py-2 text-left font-semibold transition-colors disabled:opacity-50 ${
                large ? 'min-h-16 w-full text-lg sm:text-xl' : 'min-h-11'
              } ${
                isGoing
                  ? 'bg-raised outline-2 -outline-offset-2 outline-accent'
                  : 'border border-accent hover:bg-raised'
              }`}
            >
              <span>{isGoing ? 'Vas con' : 'Voy con'}</span>
              <ClassName
                name={character.name}
                wowClass={character.wow_class}
                characterId={character.id}
                hasLink={false}
              />
              <span className="font-normal text-soft">
                {ROLE_LABEL[role]}
                {hasSave(character) && ', con save'}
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
      </div>
      {signup?.status === 'yes' && signed && hasSave(signed) && (
        <p className="text-accent">
          {signed.name} ya tiene save de otra raid esta semana.
          {free && ` ${free.name} está libre.`}
        </p>
      )}
      <ErrorText>{error}</ErrorText>
    </div>
  )
}
