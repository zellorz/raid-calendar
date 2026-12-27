import type { Role, Spot, Status } from '../lib/types'

type Kind = Spot | Role

// Drawn here, with the colors that the group knows from Raid-Helper: white over a dark round badge
const SHAPES: Record<Kind, string> = {
  tank: 'M12 5.200 17.600 7v4.700c0 3.500-2.300 5.900-5.600 7.300-3.300-1.400-5.600-3.800-5.600-7.300V7Z',
  healer: 'M10 5.500h4V10h4.500v4H14v4.500h-4V14H5.500v-4H10Z',
  melee: 'M18.500 5.500v2.800l-6.700 6.700 1.300 1.300-1.200 1.200-1.900-1.900-2.300 2.400-1.700-1.700 2.400-2.300-1.900-1.900 1.200-1.200 1.300 1.300 6.700-6.700Z',
  dps: 'M18.500 5.500v2.800l-6.700 6.700 1.300 1.300-1.200 1.200-1.900-1.900-2.300 2.400-1.700-1.700 2.400-2.300-1.900-1.900 1.200-1.200 1.300 1.300 6.700-6.700Z',
  ranged: '',
  flex: 'M14 6.500 18.500 10 14 13.500v-2.200H6.500V8.700H14ZM10 12.800v2.200h7.500v2.600H10v2.100L5.500 16.200Z',
}
const FILLS: Partial<Record<Kind, string>> = { healer: '#12402f', flex: '#33383f' }

/** Tank, melee, ranged and healer. */
export default function SpotIcon({ spot, className = 'size-5' }: { spot: Kind; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`shrink-0 ${className}`} aria-hidden="true">
      <circle cx="12" cy="12" r="11" fill={FILLS[spot] ?? '#5a1f1a'} stroke="#d9d5cf" strokeWidth="1.500" />
      {spot === 'ranged' ? (
        // A bow with its arrow
        <g
          transform="rotate(-45 12 12)"
          fill="none"
          stroke="#fff"
          strokeWidth="1.700"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M8.500 4.600C13.500 6.200 15.200 9 15.200 12s-1.700 5.800-6.700 7.400" />
          <path d="M8.500 4.600 6.800 12l1.700 7.400" strokeWidth="1" />
          <path d="M6.800 12h12.400M17 9.800l2.200 2.200-2.200 2.200" strokeWidth="1.400" />
        </g>
      ) : (
        <path d={SHAPES[spot]} fill="#fff" />
      )}
    </svg>
  )
}

const LINES: Record<Exclude<Status, 'yes'>, string> = {
  bench: 'M3 6h18M3 11h18M5.500 6v5M18.500 6v5M6 11v8M18 11v8M3 15h3M18 15h3',
  late: 'M20.500 12a8.500 8.500 0 1 1-3-6.500M12 7v5l3.500 2.500',
  maybe: 'M12 3v18M7.500 21h9M4 6.500h16M4 6.500 1.800 13h4.400ZM20 6.500 17.800 13h4.400ZM1.800 13a2.200 2.200 0 0 0 4.400 0M17.800 13a2.200 2.200 0 0 0 4.400 0',
  no: 'M12 3.500a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17ZM6 18 18 6',
}

/** Bench, late, tentative and absence. */
export function StatusIcon({
  status,
  className = 'size-5',
}: {
  status: Exclude<Status, 'yes'>
  className?: string
}) {
  return (
    <svg viewBox="0 0 24 24" className={`shrink-0 ${className}`} aria-hidden="true">
      <path
        d={LINES[status]}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.900"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
