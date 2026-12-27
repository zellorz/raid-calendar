import { useContext, useState } from 'react'
import { api } from '../lib/api'
import { CLASSES, ROLE_LABEL, activeCharacters, mainOf } from '../lib/roster'
import { SheetsContext } from '../lib/sheetsContext'
import type { Character, Player } from '../lib/types'
import { useAction } from '../lib/useAction'
import CharacterFace from './CharacterFace'
import CharacterForm from './CharacterForm'
import ClassName from './ClassName'
import { Button, ErrorText, Field, fieldClass } from './ui'

type Props = { player: Player; refresh: () => Promise<void> }

/** Change the nick of a player. */
export function NickForm({ player, refresh, onSaved }: Props & { onSaved?: () => void }) {
  const [name, setName] = useState(player.name)
  const { busy, error, run } = useAction()
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault()
        void run(async () => {
          await api.renamePlayer(player.id, name)
          await refresh()
          onSaved?.()
        })
      }}
    >
      <div className="flex items-end gap-2">
        <div className="grow">
          <Field label="Nick">
            <input
              className={fieldClass}
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
              minLength={2}
              maxLength={40}
              autoComplete="off"
            />
          </Field>
        </div>
        <Button type="submit" disabled={busy || name.trim() === player.name}>
          Cambiar
        </Button>
      </div>
      <ErrorText>{error}</ErrorText>
    </form>
  )
}

/** Add, edit and remove the characters of a player. */
export function CharacterList({ player, refresh }: Props) {
  const [open, setOpen] = useState<number | 'new' | null>(null)
  const { busy, error, run } = useAction()
  const characters = activeCharacters(player)
  const main = mainOf(player, useContext(SheetsContext).byId)

  function remove(character: Character) {
    if (!window.confirm(`¿Quitar a ${character.name}? Las raids que ya hizo se conservan.`)) return
    void run(async () => {
      await api.archiveCharacter(character.id)
      await refresh()
    })
  }

  return (
    <div className="flex flex-col">
      <ErrorText>{error}</ErrorText>
      {characters.map((character) => (
        <div key={character.id} className="border-b border-line py-3">
          {open === character.id ? (
            <CharacterForm
              initial={character}
              submitLabel="Guardar"
              onCancel={() => setOpen(null)}
              onSubmit={async (values) => {
                await api.updateCharacter(character.id, values)
                await refresh()
                setOpen(null)
              }}
            />
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <CharacterFace characterId={character.id} wowClass={character.wow_class} />
              <div className="ml-1 min-w-0 grow">
                <ClassName
                  name={character.name}
                  wowClass={character.wow_class}
                  characterId={character.id}
                  className="font-semibold"
                />
                <p className="text-muted">
                  {CLASSES[character.wow_class].label}, {ROLE_LABEL[character.role]}
                  {characters.length > 1 && character === main && (
                    <span className="text-accent">, main</span>
                  )}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {character !== main && (
                  <Button
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        await api.chooseMain(character.id)
                        await refresh()
                      })
                    }
                  >
                    Hacer main
                  </Button>
                )}
                <Button onClick={() => setOpen(character.id)}>Editar</Button>
                <Button variant="danger" disabled={busy} onClick={() => remove(character)}>
                  Quitar
                </Button>
              </div>
            </div>
          )}
        </div>
      ))}
      <div className="pt-4">
        {open === 'new' ? (
          <CharacterForm
            submitLabel="Añadir"
            onCancel={() => setOpen(null)}
            onSubmit={async (values) => {
              await api.createCharacter(player.id, values)
              await refresh()
              setOpen(null)
            }}
          />
        ) : (
          <Button
            variant={characters.length === 0 ? 'primary' : 'secondary'}
            onClick={() => setOpen('new')}
          >
            Añadir personaje
          </Button>
        )}
      </div>
    </div>
  )
}
