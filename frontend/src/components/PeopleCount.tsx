type Props = {
  count: number
  size: number
  className?: string
  isTight?: boolean // on a phone, without the person
}

/** "5/10" next to a person, so that nobody takes it for bosses. */
export default function PeopleCount({ count, size, className = '', isTight }: Props) {
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap ${className}`}>
      <svg viewBox="0 0 24 24" className={`size-[0.8em] shrink-0 ${isTight ? 'max-md:hidden' : ''}`} aria-hidden="true">
        <path
          fill="currentColor"
          d="M12 12a5.500 5.500 0 1 0 0-11 5.500 5.500 0 0 0 0 11Zm0 2C6 14 2 17.300 2 23h20c0-5.700-4-9-10-9Z"
        />
      </svg>
      <span>
        <span className="sr-only">Van </span>
        {count}/{size}
      </span>
    </span>
  )
}
