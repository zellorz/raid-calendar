import { ANSWERS } from '../lib/answers'
import type { Status } from '../lib/types'
import { tooltipBox } from '../lib/useTooltip'

const THUMB =
  'M2 10.500h4V21H2ZM8 10.800 12.300 2c1.800 0 3 1.400 2.700 3.100L14.300 9H20c1.300 0 2.300 1.200 2 2.500l-1.900 7.900c-.2.900-1 1.600-2 1.600H8Z'

/** A thumb up, a question mark or a thumb down. */
export function AnswerIcon({ status, className = 'size-5' }: { status: Status; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={`shrink-0 ${className}`}>
      {status === 'maybe' ? (
        <g fill="none" stroke="currentColor" strokeWidth="3.400">
          <path d="M6.800 8.200C6.800 5 9 3.200 12 3.200s5.200 1.900 5.200 4.700c0 3.900-5.200 3.700-5.200 7.500" />
          <path d="M12 18.200v3.400" />
        </g>
      ) : (
        <path d={THUMB} fill="currentColor" transform={status === 'no' ? 'rotate(180 12 12)' : ''} />
      )}
    </svg>
  )
}

type Props = {
  value: Status | undefined
  onChoose: (status: Status) => void
  disabled: boolean
  about: string // "el sábado 26", for whoever cannot see the rest of the row
  options?: Status[]
}

export default function AnswerButtons({
  value,
  onChoose,
  disabled,
  about,
  options = ['yes', 'maybe', 'no'],
}: Props) {
  return (
    <div className="flex gap-1 @md:gap-1.5">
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
            className={`group relative flex size-11 items-center pointer-fine:size-10 justify-center rounded border transition-colors disabled:opacity-60 ${
              value === status ? on : `border-edge hover:bg-raised ${text}`
            }`}
          >
            <AnswerIcon status={status} />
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
