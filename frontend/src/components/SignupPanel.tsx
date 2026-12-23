import { useContext, useState } from 'react'
import { api } from '../lib/api'
import { ROLES, ROLE_LABEL, activeCharacters, findSave, raidCharacters } from '../lib/roster'
import { SheetsContext } from '../lib/sheetsContext'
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

/** The answer of the person using this browser. Before answering, their characters, each one with its
 * buttons; afterwards only the answer, with the rest behind "Editar". Whoever can't come says
 * nothing. A "no" can still arrive from Discord, and here it is the same as not answering. */
export default function SignupPanel({ raid, me, saves, onChange, large = false }: Props) {
  const { busy, error, run } = useAction()
  const [isEditing, setIsEditing] = useState(false)
  const sheets = useContext(SheetsContext)
  const characters = raidCharacters(me, sheets.byId)
  const signup = raid.signups.find((s) => s.player_id === me.id && s.status !== 'no')
  const signed = activeCharacters(me).find((c) => c.id === signup?.character_id)

  // A save matters only when it comes from another raid, not from this one or its first part
  const hasSave = (character: Character) =>
    raid.kills.length === 0 &&
    !raid.earlier_character_ids.includes(character.id) &&
    findSave(saves, character.id, raid.instance) !== undefined
  const free = characters.find((c) => !hasSave(c))

  if (characters.length === 0 && activeCharacters(me).length > 0) {
    return (
      <p className="text-soft">
        A las raids van los de nivel 60. Si acabas de subir,{' '}
        <Link to={`/personajes/${activeCharacters(me)[0].id}`} className="text-accent underline">
          abre su ficha
        </Link>{' '}
        para que se actualice.
      </p>
    )
  }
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

  const change = (action: () => Promise<unknown>) =>
    void run(async () => {
      await action()
      await onChange()
      setIsEditing(false)
    })

  const send = (status: Status, character: Character, role?: Role) =>
    change(() => api.setSignup(raid.id, me.id, { status, character_id: character.id, role }))

  const warning = signup?.status === 'yes' && signed && hasSave(signed) && (
    <p className="text-accent">
      {signed.name} ya tiene save de otra raid esta semana.
      {free && ` ${free.name} está libre.`}
    </p>
  )

  if (signup && signed && !isEditing) {
    const answer = ANSWER[signup.status === 'yes' ? 'yes' : 'maybe']
    return (
      <div className="flex flex-col gap-3">
        <div
          className={`flex items-center gap-3 rounded border-l-4 bg-raised py-2.5 pr-3 pl-3.5 ${answer.border}`}
        >
          <CharacterFace
            characterId={signed.id}
            wowClass={signed.wow_class}
            className={large ? 'size-14' : 'size-11'}
          />
          <div className="min-w-0 grow leading-tight">
            <p className={`font-semibold ${answer.text}`}>
              {answer.label}
            </p>
            <p className="flex flex-wrap items-center gap-x-3">
              <ClassName
                name={signed.name}
                wowClass={signed.wow_class}
                hasLink={false}
                className="font-semibold"
              />
              <RoleName role={signup.role ?? signed.role} />
            </p>
          </div>
          <Button onClick={() => setIsEditing(true)}>Editar</Button>
        </div>
        {warning}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col gap-2">
        {characters.map((character) => {
          const answer = signed?.id === character.id ? signup : undefined
          return (
            <li
              key={character.id}
              className="flex flex-wrap items-center gap-x-3 gap-y-2.5 rounded border border-line bg-ground p-2.5"
            >
              <CharacterFace
                characterId={character.id}
                wowClass={character.wow_class}
                className={large ? 'size-14' : 'size-11'}
              />
              <div className="min-w-32 grow basis-0 leading-tight">
                <ClassName
                  name={character.name}
                  wowClass={character.wow_class}
                  hasLink={false}
                  className="font-semibold"
                />
                <p className="flex items-center gap-x-1.5">
                  <RoleName role={answer?.role ?? character.role} />
                  {hasSave(character) && <span className="text-accent">, con save</span>}
                </p>
              </div>
              <div className="flex gap-2 max-sm:w-full max-sm:*:grow">
                {(['yes', 'maybe'] as const).map((status) => (
                  <Button
                    key={status}
                    // Yellow is for what to do next, so once answered only the choice stands out
                    variant={
                      answer?.status === status
                        ? 'selected'
                        : status === 'yes' && !signup
                          ? 'primary'
                          : 'secondary'
                    }
                    aria-pressed={answer?.status === status}
                    aria-label={`${status === 'yes' ? 'Voy' : 'Quizá'} con ${character.name}`}
                    disabled={busy}
                    onClick={() => send(status, character, answer?.role ?? undefined)}
                  >
                    {status === 'yes' ? 'Voy' : 'Quizá'}
                  </Button>
                ))}
              </div>
            </li>
          )
        })}
      </ul>
      {signup && (
        <div className="flex flex-wrap items-center gap-2">
          {signed && (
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
          <Button
            variant="danger"
            disabled={busy}
            onClick={() => change(() => api.deleteSignup(raid.id, me.id))}
          >
            Quitarme
          </Button>
          {isEditing && (
            <Button className="ml-auto" onClick={() => setIsEditing(false)}>
              Cerrar
            </Button>
          )}
        </div>
      )}
      {warning}
      <ErrorText>{error}</ErrorText>
    </div>
  )
}

const ANSWER = {
  yes: { label: 'Apuntado', text: 'text-[#3ddc3d]', border: 'border-[#3ddc3d]' },
  maybe: { label: 'Quizá vengas', text: 'text-accent', border: 'border-accent' },
}

function RoleName({ role }: { role: Role }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-soft">
      <RoleIcon role={role} className="size-3.5" />
      {ROLE_LABEL[role]}
    </span>
  )
}
