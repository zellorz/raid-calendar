import { useState } from 'react'

export type Site = {
  label: string // the first part goes in color and the rest in white, after a "|"
  url: string
  logo: string
  color: string
}

/** A button to another website, with the logo that people know. */
export default function SiteLink({ label, url, logo, color }: Site) {
  const [hasLogo, setHasLogo] = useState(true)
  const [hasName, setHasName] = useState(false) // some logos are already the name
  const [first, rest] = label.split('|')
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className="flex min-h-11 items-center gap-2.5 rounded border border-edge px-3.5 transition-colors hover:bg-raised"
    >
      {hasLogo && (
        <img
          src={logo}
          alt=""
          className="h-5.5 w-auto"
          onLoad={({ currentTarget: image }) =>
            setHasName(image.naturalWidth > image.naturalHeight * 2)
          }
          onError={() => setHasLogo(false)}
        />
      )}
      <span className={hasName ? 'sr-only' : 'text-[1.0625rem] tracking-wide uppercase'}>
        <span style={{ color }}>{first}</span>
        {rest}
      </span>
    </a>
  )
}
