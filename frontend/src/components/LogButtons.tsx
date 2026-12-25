type Props = { urls: string[]; className?: string }

/** Links to the logs of a raid. Nearly always there is only one. */
export default function LogButtons({ urls, className = '' }: Props) {
  if (urls.length === 0) return null
  return (
    <div className={`flex shrink-0 flex-wrap justify-end gap-2 ${className}`}>
      {urls.map((url, index) => (
        <a
          key={url}
          href={url}
          target="_blank"
          rel="noreferrer"
          title="Abrir en Warcraft Logs"
          className="flex min-h-11 items-center gap-2 rounded border border-edge bg-panel px-4 transition-colors hover:bg-raised"
        >
          <img src="/logos/warcraftlogs.png" alt="" className="size-5 object-cover object-left" />
          Log{urls.length > 1 && ` ${index + 1}`}
        </a>
      ))}
    </div>
  )
}
