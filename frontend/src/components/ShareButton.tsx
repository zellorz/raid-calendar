import { useState } from 'react'
import { formatWhen } from '../lib/dates'
import { groupLabel, getRoster, raidTitle } from '../lib/roster'
import { getInviteKey } from '../lib/storage'
import type { Instance, Player, Raid } from '../lib/types'
import { Button } from './ui'

type Props = { raid: Raid; instance: Instance; players: Player[]; timezone: string; inviteWord: string | null }

/** Copy a summary of the raid, ready to paste in the Telegram group. */
export default function ShareButton({ raid, instance, players, timezone, inviteWord }: Props) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')

  async function copy() {
    const { groups, count } = getRoster(raid, players)
    const roles = groups
      .filter((group) => group.members.length > 0)
      .map((group) => `${groupLabel(group.role)}: ${group.members.length}`)
    const text = [
      `${raidTitle(raid, instance)}, ${formatWhen(raid.starts_at, timezone)}`,
      `Somos ${count} de ${instance.size}.${roles.length ? ` ${roles.join(', ')}.` : ''}`,
      ...(raid.notes ? [raid.notes] : []),
      `${window.location.origin}/raid/${raid.id}#${inviteWord ?? `k=${encodeURIComponent(getInviteKey() ?? '')}`}`,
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
