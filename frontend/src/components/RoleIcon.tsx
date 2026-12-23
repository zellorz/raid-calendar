import type { Role } from '../lib/types'

// Drawn here, solid and simple like the letters next to them
const SHAPES: Record<Role, string> = {
  // a shield
  tank: 'M12 1.5 21 4.6V11c0 5.4-3.6 9.4-9 11.6C6.6 20.4 3 16.4 3 11V4.6Z',
  // a cross
  healer: 'M8.6 2h6.8v6.6H22v6.8h-6.6V22H8.6v-6.6H2V8.6h6.6Z',
  // a sword
  dps: 'M22 2v4.500L11.300 17.200l2 2-1.800 1.800-3-3-3.600 3.600-2.500-2.500L6 15.500l-3-3 1.800-1.800 2 2L17.500 2Z',
  // two arrows, one in each direction
  flex: 'M15.500 2 22 7.500 15.500 13V9.600H3V5.400h12.500ZM8.500 11v3.400H21v4.200H8.500V22L2 16.500Z',
}

export default function RoleIcon({ role, className = 'size-4' }: { role: Role; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`shrink-0 ${className}`} aria-hidden="true">
      <path d={SHAPES[role]} fill="currentColor" />
    </svg>
  )
}
