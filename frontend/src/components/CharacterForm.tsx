import { useState } from 'react'
import { ApiError } from '../lib/api'
import { CLASSES, ROLES, ROLE_LABEL } from '../lib/roster'
import type { CharacterInput, Role, WowClass } from '../lib/types'
import { useAction } from '../lib/useAction'
import { Button, ErrorText, Field, fieldClass } from './ui'

type Props = {
  initial?: CharacterInput
  submitLabel: string
  onSubmit: (data: CharacterInput) => Promise<unknown>
  onCancel?: () => void
}

const CLASS_UNKNOWN = 424 // what the API answers when Blizzard doesn't tell the class

export default function CharacterForm({ initial, submitLabel, onSubmit, onCancel }: Props) {
  const [name, setName] = useState(initial?.name ?? '')
  const [role, setRole] = useState<Role>(initial?.role ?? 'dps')
  // Blizzard knows the class. We only ask for it when Blizzard doesn't answer
  const [asksClass, setAsksClass] = useState(false)
  const [wowClass, setWowClass] = useState<WowClass | ''>('')
  const { busy, error, run } = useAction()

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        void run(async () => {
          try {
            await onSubmit({ name, role, ...(asksClass && wowClass && { wow_class: wowClass }) })
          } catch (caught) {
            if (caught instanceof ApiError && caught.status === CLASS_UNKNOWN) setAsksClass(true)
            throw caught
          }
        })
      }}
    >
      <Field label="Nombre completo, con apellido">
        <input
          className={fieldClass}
          value={name}
          onChange={(event) => {
            setName(event.target.value)
            setAsksClass(false)
          }}
          required
          minLength={2}
          maxLength={40}
          autoComplete="off"
        />
      </Field>
      <Field label="Rol habitual">
        <select
          className={fieldClass}
          value={role}
          onChange={(event) => setRole(event.target.value as Role)}
        >
          {ROLES.map((value) => (
            <option key={value} value={value}>
              {ROLE_LABEL[value]}
            </option>
          ))}
        </select>
      </Field>
      <ErrorText>{error}</ErrorText>
      {asksClass && (
        <Field label="Si el nombre está bien, elige su clase">
          <select
            className={fieldClass}
            value={wowClass}
            onChange={(event) => setWowClass(event.target.value as WowClass)}
          >
            <option value="">Buscarla otra vez</option>
            {Object.entries(CLASSES).map(([value, { label }]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>
      )}
      <div className="flex gap-2">
        <Button type="submit" variant="primary" disabled={busy}>
          {busy ? 'Buscando…' : submitLabel}
        </Button>
        {onCancel && <Button onClick={onCancel}>Cancelar</Button>}
      </div>
    </form>
  )
}
