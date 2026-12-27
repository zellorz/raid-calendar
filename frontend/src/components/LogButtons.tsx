import { useId, useRef } from 'react'
import { placePopup, popupBox } from '../lib/popover'

type Props = {
  urls: string[]
  owners: Record<string, string> // code of a log -> who recorded it
  isCompact?: boolean // only the emblem, for a table
  className?: string
}

const look =
  'flex min-h-11 items-center gap-2 rounded border border-edge bg-panel px-4 whitespace-nowrap transition-colors hover:bg-raised'
const compactLook =
  'flex h-10 w-7 items-center justify-center rounded-sm transition-colors hover:bg-raised sm:w-9'

/** The log of a raid. When several people recorded it, the same button opens a list with their names. */
export default function LogButtons({ urls, owners, isCompact = false, className = '' }: Props) {
  const id = useId()
  const button = useRef<HTMLButtonElement>(null)
  if (urls.length === 0) return null
  const emblem = 'size-5 shrink-0 object-cover object-left'
  const logo = <img src="/logos/warcraftlogs.png" alt="" className={emblem} />
  const content = isCompact ? (
    <img src="/logos/warcraftlogs.png" alt="Log" className={`${emblem} size-6!`} />
  ) : (
    <>
      {logo}
      Log
    </>
  )
  const buttonLook = isCompact ? compactLook : look

  if (urls.length === 1) {
    return (
      <a
        href={urls[0]}
        target="_blank"
        rel="noreferrer"
        title="Abrir en Warcraft Logs"
        className={`${buttonLook} shrink-0 ${className}`}
      >
        {content}
      </a>
    )
  }
  return (
    <div className={`shrink-0 ${className}`}>
      <button
        ref={button}
        type="button"
        popoverTarget={id}
        title={`Elegir entre ${urls.length} logs`}
        className={buttonLook}
      >
        {content}
      </button>
      <div
        id={id}
        popover="auto"
        onToggle={(event) => {
          if (event.newState !== 'open' || !button.current) return
          placePopup(event.currentTarget, button.current.getBoundingClientRect(), 200)
        }}
        className={`${popupBox} p-2!`}
      >
        <ul>
          {urls.map((url, index) => (
            <li key={url}>
              <a
                href={url}
                target="_blank"
                rel="noreferrer"
                className="flex min-h-10 items-center gap-2.5 rounded-sm px-2 hover:bg-raised"
              >
                {logo}
                <span className="truncate">{owners[url.split('/').pop()!] ?? `Log ${index + 1}`}</span>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
