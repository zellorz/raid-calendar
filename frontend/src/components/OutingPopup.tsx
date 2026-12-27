import { useId, useRef, type ReactNode, type ToggleEvent } from 'react'
import { api } from '../lib/api'
import type { AppData } from '../lib/context'
import { formatWhen } from '../lib/dates'
import { reportUrl } from '../lib/logs'
import { placePopup, popupBox } from '../lib/popover'
import { INSTANCE_TEXT, allCharacters, wipesText } from '../lib/roster'
import type { Outing } from '../lib/types'
import { useAction } from '../lib/useAction'
import BossBar from './BossBar'
import ClassName from './ClassName'
import LiveLabel from './LiveLabel'
import LogButtons from './LogButtons'
import { Button, ErrorText } from './ui'

type Props = { outing: Outing; data: AppData; label: string; children: ReactNode; className?: string }

/** A raid that some of us did with other people. It has no page here, so what we know of it opens
 * over the calendar. */
export default function OutingPopup({ outing, data, label, children, className = '' }: Props) {
  const { meta, players, instances, refresh } = data
  const id = useId()
  const button = useRef<HTMLButtonElement>(null)
  const { busy, error, run } = useAction()
  const instance = instances.get(outing.instance)!
  const characters = allCharacters(players)
  const ours = outing.character_ids.flatMap((characterId) => characters.get(characterId) ?? [])
  const others = outing.people - ours.length
  const alive = instance.bosses.filter((boss) => !outing.bosses.includes(boss))

  function place(event: ToggleEvent<HTMLDivElement>) {
    if (event.newState !== 'open' || !button.current) return
    placePopup(event.currentTarget, button.current.getBoundingClientRect(), 416)
  }

  return (
    <>
      <button ref={button} type="button" popoverTarget={id} aria-label={label} className={className}>
        {children}
      </button>
      <div id={id} popover="auto" onToggle={place} className={popupBox}>
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3
              className={`font-display text-2xl leading-none font-semibold ${INSTANCE_TEXT[outing.instance]}`}
            >
              {instance.name}
            </h3>
            <p className="mt-1.5 text-soft first-letter:uppercase">
              {formatWhen(outing.starts_at, meta.timezone)}
            </p>
            {outing.is_live && <LiveLabel />}
          </div>
          <LogButtons urls={outing.reports.map(reportUrl)} owners={data.week.log_owners} />
        </div>
        <div className="mt-4">
          <BossBar
            instance={outing.instance}
            dead={outing.bosses.length}
            total={instance.bosses.length}
            isLarge
          />
        </div>
        <p className="mt-2 text-soft">
          {outing.wipes !== null && (outing.wipes ? wipesText(outing.wipes) : 'Sin wipes')}
          {outing.bosses.length > 0 && alive.length > 0 && `. ${outing.is_live ? 'Quedan' : 'Quedaron'}: ${alive.join(', ')}`}
        </p>
        <ul className="mt-3 border-t border-line pt-3">
          {ours.map((character) => (
            <li key={character.id}>
              <ClassName
                name={character.name}
                wowClass={character.wow_class}
                characterId={character.id}
              />
            </li>
          ))}
        </ul>
        {others > 0 && (
          <p className="text-muted">Con {others === 1 ? 'otra persona' : `otras ${others} personas`}</p>
        )}
        {meta.is_admin && (
          <Button
            className="mt-4"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await api.adoptOuting(outing)
                await refresh()
              })
            }
          >
            Contar como raid nuestra
          </Button>
        )}
        <ErrorText>{error}</ErrorText>
      </div>
    </>
  )
}
