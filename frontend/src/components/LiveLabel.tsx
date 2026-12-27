type Props = {
  isShort?: boolean // only the light in a phone, where a day is very narrow
  className?: string
}

/** For a raid that is going on now, like a camera that is recording. */
export default function LiveLabel({ isShort = false, className = '' }: Props) {
  return (
    <span className={`inline-flex items-center gap-1.5 text-accent ${isShort ? 'max-md:w-full max-md:justify-center max-md:py-1' : ''} ${className}`}>
      <span
        aria-hidden="true"
        className="size-2 shrink-0 animate-pulse rounded-full bg-[#ff3b30] motion-reduce:animate-none"
      />
      <span className={isShort ? 'max-md:sr-only' : ''}>En curso</span>
    </span>
  )
}
