import { useState } from 'react'
import { api } from '../lib/api'
import type { AppData } from '../lib/context'
import { CLASSES } from '../lib/roster'
import type { Player } from '../lib/types'
import { useAction } from '../lib/useAction'
import CharacterFace from './CharacterFace'
import CharacterForm from './CharacterForm'
import ClassName from './ClassName'
import { Button, ErrorText, fieldClass } from './ui'

type Props = { player: Player; data: AppData; onClose: () => void }

const simple = (text: string) =>
  text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim()

/** Choose a character among the ones of the guild that are of nobody, or write another one. */
export default function AddCharacter({ player, data, onClose }: Props) {
  const free = data.free
    .filter((character) => !character.is_archived)
    .sort((a, b) => (b.level ?? 0) - (a.level ?? 0) || a.name.localeCompare(b.name))
  const [isTyping, setIsTyping] = useState(free.length === 0)
  const [search, setSearch] = useState('')
  const { busy, error, run } = useAction()

  if (isTyping) {
    return (
      <CharacterForm
        submitLabel="Añadir"
        onCancel={onClose}
        onSubmit={async (values) => {
          await api.createCharacter(player.id, values)
          await data.refresh()
          onClose()
        }}
      />
    )
  }
  const found = free.filter((character) => simple(character.name).includes(simple(search)))
  return (
    <div className="flex flex-col gap-3">
      <input
        type="search"
        aria-label="Buscar un personaje de la guild"
        placeholder="Buscar en la guild"
        className={fieldClass}
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      <ul className="-mx-2 max-h-84 overflow-y-auto">
        {found.map((character) => (
          <li key={character.id}>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await api.setOwner(character.id, player.id)
                  await data.refresh()
                  onClose()
                })
              }
              className="flex min-h-13 w-full items-center gap-3 rounded-sm px-2 text-left hover:bg-raised"
            >
              <CharacterFace
                characterId={character.id}
                wowClass={character.wow_class}
                className="size-10"
              />
              <span className="min-w-0 grow leading-tight">
                <ClassName name={character.name} wowClass={character.wow_class} hasLink={false} />
                <span className="block text-sm text-muted">
                  {CLASSES[character.wow_class].label}
                </span>
              </span>
              <span className="text-soft">{character.level}</span>
            </button>
          </li>
        ))}
      </ul>
      {found.length === 0 && <p className="text-soft">No hay ninguno libre con ese nombre.</p>}
      <ErrorText>{error}</ErrorText>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => setIsTyping(true)}>No está en la lista</Button>
        <Button onClick={onClose}>Cancelar</Button>
      </div>
    </div>
  )
}
