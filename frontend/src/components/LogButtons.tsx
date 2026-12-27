import { useId, useRef } from 'react'
import { placePopup, popupBox } from '../lib/popover'

type Props = {
  urls: string[]
  owners: Record<string, string> // code of a log -> who recorded it
  className?: string
}

const look =
  'flex min-h-11 items-center gap-2 rounded border border-edge bg-panel px-4 whitespace-nowrap transition-colors hover:bg-raised'

/** The log of a raid or, when several people recorded it, a list with their names. */
export default function LogButtons({ urls, owners, className = '' }: Props) {
  const id = useId()
  const button = useRef<HTMLButtonElement>(null)
  if (urls.length === 0) return null
  const logo = <img src="/logos/warcraftlogs.png" alt="" className="size-5 object-cover object-left" />

  if (urls.length === 1) {
    return (
      <a
        href={urls[0]}
        target="_blank"
        rel="noreferrer"
        title="Abrir en Warcraft Logs"
        className={`${look} shrink-0 ${className}`}
      >
        {logo}
        Log
      </a>
    )
  }
  return (
    <div className={`shrink-0 ${className}`}>
      <button ref={button} type="button" popoverTarget={id} className={look}>
        {logo}
        {urls.length} logs
        <svg viewBox="0 0 24 24" className="size-4 text-soft" aria-hidden="true">
          <path d="m5 9 7 7 7-7" fill="none" stroke="currentColor" strokeWidth="2.500" />
        </svg>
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
