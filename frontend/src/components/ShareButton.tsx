import { useState } from 'react'
import { formatWhen } from '../lib/dates'
import { ROLE_LABEL, ROLE_PLURAL, getRoster } from '../lib/roster'
import { getInviteKey } from '../lib/storage'
import type { Instance, Player, Raid, Role } from '../lib/types'
import { Button } from './ui'

const nameOf = (role: Role, count: number) =>
  role === 'dps' ? 'DPS' : (count === 1 ? ROLE_LABEL : ROLE_PLURAL)[role].toLowerCase()

type Props = { raid: Raid; instance: Instance; players: Player[]; timezone: string }

/** Copy a summary of the raid, ready to paste in the Telegram group. */
export default function ShareButton({ raid, instance, players, timezone }: Props) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')

  async function copy() {
    const { groups, count } = getRoster(raid, instance, players)
    const missing = groups
      .filter((group) => group.missing > 0)
      .map((group) => `${group.missing} ${nameOf(group.role, group.missing)}`)
    const text = [
      `${instance.name}, ${formatWhen(raid.starts_at, timezone)}`,
      `Somos ${count} de ${instance.size}.${missing.length ? ` Faltan: ${missing.join(', ')}.` : ' Estamos todos.'}`,
      ...(raid.notes ? [raid.notes] : []),
      `${window.location.origin}/raid/${raid.id}#k=${encodeURIComponent(getInviteKey() ?? '')}`,
    ].join('\n')
    try {
      await navigator.clipboard.writeText(text)
      setState('copied')
    } catch {
      setState('failed')
    }
    setTimeout(() => setState('idle'), 2500)
  }

  return (
    <Button onClick={() => void copy()} aria-live="polite">
      {{ idle: 'Copiar para Telegram', copied: 'Copiado', failed: 'No se ha podido copiar' }[state]}
    </Button>
  )
}
