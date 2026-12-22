import { useState } from 'react'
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

export default function CharacterForm({ initial, submitLabel, onSubmit, onCancel }: Props) {
  const [name, setName] = useState(initial?.name ?? '')
  const [wowClass, setWowClass] = useState<WowClass>(initial?.wow_class ?? 'warrior')
  const [role, setRole] = useState<Role>(initial?.role ?? 'dps')
  const { busy, error, run } = useAction()

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        void run(() => onSubmit({ name, wow_class: wowClass, role }))
      }}
    >
      <Field label="Nombre completo del personaje, con apellido">
        <input
          className={fieldClass}
          value={name}
          onChange={(event) => setName(event.target.value)}
          required
          minLength={2}
          maxLength={40}
          autoComplete="off"
        />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Clase">
          <select
            className={fieldClass}
            value={wowClass}
            onChange={(event) => setWowClass(event.target.value as WowClass)}
          >
            {Object.entries(CLASSES).map(([value, { label }]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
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
      </div>
      <ErrorText>{error}</ErrorText>
      <div className="flex gap-2">
        <Button type="submit" variant="primary" disabled={busy}>
          {submitLabel}
        </Button>
        {onCancel && <Button onClick={onCancel}>Cancelar</Button>}
      </div>
    </form>
  )
}
