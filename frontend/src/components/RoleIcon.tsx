import type { Role } from '../lib/types'
import SpotIcon from './SpotIcon'

/** What a log says about someone: it does not tell melee from ranged. */
export default function RoleIcon({ role, className = 'size-5' }: { role: Role; className?: string }) {
  return <SpotIcon spot={role} className={className} />
}
