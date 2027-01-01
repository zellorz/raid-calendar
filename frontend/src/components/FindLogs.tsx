import { useState } from 'react'
import { api } from '../lib/api'
import type { AppData } from '../lib/context'
import { activeCharacters } from '../lib/roster'
import { useAction } from '../lib/useAction'
import { Button, ErrorText } from './ui'

/** For who has just finished a raid and doesn't want to wait for their turn. */
export default function FindLogs({ data }: { data: AppData }) {
  const { me, meta, refresh } = data
  const { busy, error, run } = useAction()
  const [found, setFound] = useState<number | null>(null)
  if (!meta.has_logs || activeCharacters(me).length === 0) return null

  return (
    <div className="ml-auto flex flex-wrap items-center gap-x-4 gap-y-2">
      <ErrorText>{error}</ErrorText>
      <p role="status" className="text-soft empty:hidden">
        {found === null
          ? ''
          : found === 0
            ? 'No hay nada nuevo.'
            : found === 1
              ? '1 log nuevo.'
              : `${found} logs nuevos.`}
      </p>
      <Button
        disabled={busy}
        onClick={() => {
          setFound(null)
          void run(async () => {
            const answer = await api.findLogs(me.id)
            await refresh()
            setFound(answer.found)
          })
        }}
      >
        {busy ? 'Buscando…' : 'Buscar mis logs ahora'}
      </Button>
    </div>
  )
}
