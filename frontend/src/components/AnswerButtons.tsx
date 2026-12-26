import { ANSWERS } from '../lib/answers'
import type { Status } from '../lib/types'
import { tooltipBox } from '../lib/useTooltip'

const SHAPES: Record<Status, string[]> = {
  yes: ['M3.500 12.800 9.400 18.700 20.500 6'],
  maybe: [
    'M6.800 8.200C6.800 5 9 3.200 12 3.200s5.200 1.900 5.200 4.700c0 3.900-5.200 3.700-5.200 7.500',
    'M12 18.200v3.400',
  ],
  no: ['M5 5 19 19', 'M19 5 5 19'],
}

/** A check, a question mark or a cross, like in a ready check of the game. */
export function AnswerIcon({ status, className = 'size-5' }: { status: Status; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={`shrink-0 ${className}`}>
      <g fill="none" stroke="currentColor" strokeWidth="3.600">
        {SHAPES[status].map((d) => (
          <path key={d} d={d} />
        ))}
      </g>
    </svg>
  )
}

type Props = {
  value: Status | undefined
  onChoose: (status: Status) => void
  disabled: boolean
  about: string // "el sábado 26", for whoever cannot see the rest of the row
  options?: Status[]
  isSmall?: boolean // inside a day of the calendar, over the color of the raid
}

export default function AnswerButtons({
  value,
  onChoose,
  disabled,
  about,
  options = ['yes', 'maybe', 'no'],
  isSmall = false,
}: Props) {
  return (
    <div className={`flex gap-1 ${isSmall ? '' : '@md:gap-1.5'}`}>
      {options.map((status) => {
        const { label, text, on } = ANSWERS[status]
        return (
          <button
            key={status}
            type="button"
            aria-pressed={value === status}
            aria-label={`${label} ${about}`}
            disabled={disabled}
            onClick={() => onChoose(status)}
            className={`group relative flex items-center justify-center border transition-colors disabled:opacity-60 ${
              isSmall ? 'h-8 grow rounded-sm' : 'size-11 rounded @max-xs:w-10 pointer-fine:size-10'
            } ${
              value === status
                ? on
                : `${isSmall ? 'border-transparent bg-ground/85' : 'border-edge'} hover:bg-raised ${text}`
            }`}
          >
            <AnswerIcon status={status} className={isSmall ? 'size-4' : 'size-5'} />
            <span
              aria-hidden="true"
              className={`${tooltipBox} bottom-full left-1/2 mb-1.5 hidden w-max -translate-x-1/2 text-ink pointer-fine:group-hover:block`}
            >
              {label}
            </span>
          </button>
        )
      })}
    </div>
  )
}
