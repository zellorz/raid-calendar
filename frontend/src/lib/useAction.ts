import { useState } from 'react'

/** Run an API call keeping track of "busy" and of the error to show. */
export function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function run(action: () => Promise<unknown>): Promise<boolean> {
    setBusy(true)
    setError(null)
    try {
      await action()
      return true
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Algo ha fallado')
      return false
    } finally {
      setBusy(false)
    }
  }

  return { busy, error, run }
}
