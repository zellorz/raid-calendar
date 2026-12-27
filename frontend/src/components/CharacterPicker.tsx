import { useId, useRef } from 'react'
import { placePopup, popupBox } from '../lib/popover'
import type { Character } from '../lib/types'
import CharacterFace from './CharacterFace'
import ClassName from './ClassName'

type Props = {
  characters: Character[]
  value: Character
  disabled: boolean
  note: (character: Character) => string | undefined
  onChange: (id: number) => void
}

/** Your character, with two arrows to change it. Only when more than one can go there. */
export default function CharacterPicker({ characters, value, disabled, note, onChange }: Props) {
  const id = useId()
  const button = useRef<HTMLButtonElement>(null)
  const popup = useRef<HTMLDivElement>(null)
  return (
    <>
      <button
        ref={button}
        type="button"
        popoverTarget={id}
        disabled={disabled}
        aria-label={`Vas con ${value.name}. Cambiar de personaje`}
        title="Cambiar de personaje"
        className="flex min-h-10 items-center gap-2 rounded px-2 transition-colors hover:bg-raised"
      >
        <svg viewBox="0 0 24 24" className="size-5 text-soft" aria-hidden="true">
          <path
            d="M4 8.500h15M15 4.500l4 4-4 4M20 15.500H5M9 11.500l-4 4 4 4"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.200"
          />
        </svg>
        <CharacterFace characterId={value.id} wowClass={value.wow_class} className="size-7 border" />
        <ClassName name={value.name} wowClass={value.wow_class} hasLink={false} />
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
        {characters.map((character) => (
          <button
            key={character.id}
            type="button"
            aria-pressed={character.id === value.id}
            onClick={() => {
              popup.current?.hidePopover()
              if (character.id !== value.id) onChange(character.id)
            }}
            className={`flex min-h-11 w-full items-center gap-3 rounded-sm px-2 py-1 text-left leading-tight hover:bg-raised ${
              character.id === value.id ? 'bg-raised' : ''
            }`}
          >
            <CharacterFace
              characterId={character.id}
              wowClass={character.wow_class}
              className="size-9"
            />
            <span>
              <ClassName name={character.name} wowClass={character.wow_class} hasLink={false} />
              {note(character) && (
                <span className="block text-sm text-accent">{note(character)}</span>
              )}
            </span>
          </button>
        ))}
      </div>
    </>
  )
}
