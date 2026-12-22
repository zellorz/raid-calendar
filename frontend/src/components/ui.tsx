import {
  useEffect,
  useId,
  useRef,
  type ButtonHTMLAttributes,
  type MouseEvent,
  type ReactNode,
} from 'react'
import { navigate } from '../lib/router'

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'danger' | 'selected'
}

const variants = {
  primary: 'bg-accent text-ground font-semibold hover:bg-[#ffdd70]',
  secondary: 'border border-edge hover:bg-raised',
  danger: 'border border-edge text-danger hover:bg-raised',
  selected: 'bg-ink text-ground font-semibold',
}

export function Button({ variant = 'secondary', className = '', ...props }: ButtonProps) {
  return (
    <button
      type="button"
      className={`min-h-11 rounded px-4 transition-colors disabled:opacity-50 ${variants[variant]} ${className}`}
      {...props}
    />
  )
}

/** Link inside the app: changes the screen without reloading, but can open in a new tab. */
export function Link({
  to,
  className,
  children,
  current,
}: {
  to: string
  className?: string
  children: ReactNode
  current?: boolean
}) {
  function onClick(event: MouseEvent) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return
    event.preventDefault()
    navigate(to)
  }
  return (
    <a href={to} onClick={onClick} className={className} aria-current={current ? 'page' : undefined}>
      {children}
    </a>
  )
}

export const fieldClass =
  'min-h-11 w-full rounded border border-edge bg-ground px-3 text-base text-ink placeholder:text-muted'

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-muted">{label}</span>
      {children}
    </label>
  )
}

export function Dialog({
  title,
  onClose,
  children,
}: {
  title: string
  onClose: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal() // the browser handles focus and the Escape key
    return () => dialog?.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      className="m-auto w-[min(30rem,calc(100vw-2rem))] rounded bg-panel p-6 text-ink backdrop:bg-black/70"
    >
      <h2 id={titleId} className="mb-5 font-display text-3xl leading-none font-semibold">
        {title}
      </h2>
      {children}
    </dialog>
  )
}

export function ErrorText({ children }: { children: string | null }) {
  return children ? (
    <p role="alert" className="text-danger">
      {children}
    </p>
  ) : null
}
