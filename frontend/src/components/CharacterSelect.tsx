import { useId, useRef, type KeyboardEvent } from 'react'
import { placePopup, popupBox } from '../lib/popover'
import { groupLabel } from '../lib/roster'
import type { Role, WowClass } from '../lib/types'
import CharacterFace from './CharacterFace'
import ClassName from './ClassName'
import RoleIcon from './RoleIcon'

export type CharacterOption = {
  id: number
  name: string
  wowClass: WowClass
  role: Role | null
  note?: string
}

type Props = {
  label: string
  options: CharacterOption[] // the ones of the same role have to come together
  value: number | undefined
  disabled?: boolean
  hasRoles?: boolean
  onChange: (id: number) => void
}

const CROWD = 25 // with more, the faces only make the list longer

/** A list to choose a character from, with its face and its class. The one of the browser can only
 * show plain text. */
export default function CharacterSelect({
  label,
  options,
  value,
  disabled,
  hasRoles,
  onChange,
}: Props) {
  const id = useId()
  const button = useRef<HTMLButtonElement>(null)
  const popup = useRef<HTMLDivElement>(null)
  const current = options.find((option) => option.id === value)
  const hasFaces = options.length <= CROWD

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return
    event.preventDefault()
    const items = [...event.currentTarget.querySelectorAll<HTMLElement>('[role=option]')]
    const index = items.indexOf(document.activeElement as HTMLElement)
    items[(index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus()
  }

  return (
    <>
      <button
        ref={button}
        type="button"
        popoverTarget={id}
        aria-haspopup="listbox"
        aria-label={`${label}: ${current?.name ?? 'elige'}`}
        disabled={disabled}
        className="flex min-h-13 w-full items-center gap-3 rounded border border-edge bg-ground px-2.5 py-1.5 text-left hover:border-soft disabled:opacity-50"
      >
        {current ? (
          <Option option={current} hasFace />
        ) : (
          <span className="px-1 text-muted">Elige personaje</span>
        )}
        <svg viewBox="0 0 24 24" className="ml-auto size-5 shrink-0 text-soft" aria-hidden="true">
          <path d="m5 9 7 7 7-7" fill="none" stroke="currentColor" strokeWidth="2.500" />
        </svg>
      </button>
      <div
        ref={popup}
        id={id}
        popover="auto"
        role="listbox"
        aria-label={label}
        onKeyDown={onKeyDown}
        onToggle={(event) => {
          if (event.newState !== 'open' || !button.current) return
          placePopup(event.currentTarget, button.current.getBoundingClientRect(), 240)
          event.currentTarget.querySelector<HTMLElement>('[aria-selected=true]')?.focus()
        }}
        className={`${popupBox} p-2!`}
      >
        {options.map((option, index) => (
          <div key={option.id} role="presentation">
            {hasRoles && option.role !== options[index - 1]?.role && (
              <p className="flex items-center gap-2 px-2 pt-2 pb-1 text-sm text-muted">
                {option.role && <RoleIcon role={option.role} className="size-3.5" />}
                {groupLabel(option.role)}
              </p>
            )}
            <button
              type="button"
              role="option"
              aria-selected={option.id === value}
              onClick={() => {
                popup.current?.hidePopover()
                onChange(option.id)
              }}
              className={`flex w-full items-center gap-3 rounded-sm px-2 text-left hover:bg-raised ${
                hasFaces ? 'min-h-11 py-1' : 'min-h-9'
              } ${option.id === value ? 'bg-raised' : ''}`}
            >
              <Option option={option} hasFace={hasFaces} />
            </button>
          </div>
        ))}
      </div>
    </>
  )
}

function Option({ option, hasFace }: { option: CharacterOption; hasFace: boolean }) {
  return (
    <>
      {hasFace && (
        <CharacterFace characterId={option.id} wowClass={option.wowClass} className="size-9" />
      )}
      <span className="min-w-0 leading-tight">
        <ClassName name={option.name} wowClass={option.wowClass} hasLink={false} />
        {option.note && <span className="block text-sm text-accent">{option.note}</span>}
      </span>
    </>
  )
}
