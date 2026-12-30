import { type FormEvent, type ReactNode, useCallback, useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from './Icon'
import { Button, cx } from './ui'

export type ModalSize = 'sm' | 'md' | 'lg' | 'xl'

const sizes: Record<ModalSize, string> = {
  sm: 'max-w-md',
  md: 'max-w-2xl',
  lg: 'max-w-4xl',
  xl: 'max-w-6xl',
}

/**
 * Modal renders in a portal so a dialog opened from inside a scrolling table
 * is never clipped by its container.
 */
export function Modal({
  open,
  title,
  description,
  size = 'md',
  onClose,
  children,
  footer,
  tone = 'neutral',
  dismissible = true,
}: {
  open: boolean
  title: string
  description?: ReactNode
  size?: ModalSize
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  tone?: 'neutral' | 'danger'
  /** Setel false bila isinya tidak boleh hilang karena salah tekan. */
  dismissible?: boolean
}) {
  const titleId = useId()
  const panel = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  useEffect(() => { closeRef.current = onClose }, [onClose])

  useEffect(() => {
    if (!open) return
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); closeRef.current(); return }
      if (event.key !== 'Tab') return
      const controls = Array.from(panel.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled):not([type=hidden]), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex="0"]') ?? [])
      const first = controls[0]
      const last = controls[controls.length - 1]
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
    }
    window.addEventListener('keydown', onKeyDown)
    const focusTarget = panel.current?.querySelector<HTMLElement>('.modal-body :is(input:not([type=hidden]):not(:disabled), select:not(:disabled), textarea:not(:disabled))')
      ?? panel.current?.querySelector<HTMLElement>('.modal-foot button:not(:disabled), button')
    focusTarget?.focus()
    return () => { document.body.style.overflow = previous; window.removeEventListener('keydown', onKeyDown); if (previousFocus?.isConnected) previousFocus.focus() }
  }, [open])

  if (!open) return null

  return createPortal(
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <div className={cx('modal-panel', sizes[size])} role="dialog" aria-modal="true" aria-labelledby={titleId} ref={panel}>
        <header className={cx('modal-head', tone === 'danger' && 'modal-head-danger')}>
          <div>
            <h2 id={titleId}>{title}</h2>
            {description && <p className="modal-description">{description}</p>}
          </div>
          {dismissible && <button type="button" className="modal-close" onClick={onClose} aria-label="Tutup"><Icon name="close" className="size-4" /></button>}
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-foot">{footer}</footer>}
      </div>
    </div>,
    document.body,
  )
}

/**
 * FormModal wires the dialog to a native form so browser validation, Enter to
 * submit, and the busy state all behave the way an ordinary page form does.
 */
export function FormModal({
  open,
  title,
  description,
  size = 'md',
  submitLabel = 'Simpan',
  busy = false,
  error,
  onClose,
  onSubmit,
  children,
  formKey,
}: {
  open: boolean
  title: string
  description?: ReactNode
  size?: ModalSize
  submitLabel?: string
  busy?: boolean
  error?: string | null
  onClose: () => void
  onSubmit: (values: FormData, form: HTMLFormElement) => void | Promise<void>
  children: ReactNode
  /** Remounts the form so defaultValue inputs pick up a newly selected record. */
  formKey?: string
}) {
  const formId = useId()

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    await onSubmit(new FormData(form), form)
  }

  return (
    <Modal
      open={open}
      title={title}
      description={description}
      size={size}
      onClose={busy ? () => undefined : onClose}
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>Batal</Button>
          <Button type="submit" form={formId} disabled={busy}>{busy ? 'Menyimpan…' : submitLabel}</Button>
        </>
      }
    >
      {error && <p className="modal-error" role="alert">{error}</p>}
      <form id={formId} key={formKey} className="modal-form" onSubmit={(event) => void submit(event)}>{children}</form>
    </Modal>
  )
}

/**
 * ConfirmDialog covers deactivate, reactivate, and other reversible actions.
 * Pass confirmationWord to require the user to retype an identifier first,
 * which is what permanent deletes use.
 */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Lanjutkan',
  tone = 'neutral',
  busy = false,
  error,
  confirmationWord,
  confirmationHint,
  onConfirm,
  onClose,
}: {
  open: boolean
  title: string
  description: ReactNode
  confirmLabel?: string
  tone?: 'neutral' | 'danger'
  busy?: boolean
  error?: string | null
  confirmationWord?: string
  confirmationHint?: ReactNode
  onConfirm: () => void
  onClose: () => void
}) {
  const [typed, setTyped] = useState('')
  useEffect(() => { if (open) setTyped('') }, [open])
  const blocked = Boolean(confirmationWord) && typed.trim() !== confirmationWord

  return (
    <Modal
      open={open}
      title={title}
      size="sm"
      tone={tone}
      onClose={busy ? () => undefined : onClose}
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>Batal</Button>
          <Button
            type="button"
            variant={tone === 'danger' ? 'danger' : 'primary'}
            disabled={busy || blocked}
            onClick={onConfirm}
          >
            {busy ? 'Memproses…' : confirmLabel}
          </Button>
        </>
      }
    >
      {error && <p className="modal-error" role="alert">{error}</p>}
      <div className={cx('confirm-body', tone === 'danger' && 'confirm-body-danger')}>
        <span><Icon name={tone === 'danger' ? 'warning' : 'power'} className="size-5" /></span>
        <div>{description}</div>
      </div>
      {confirmationWord && (
        <label className="mt-4">
          <span>{confirmationHint ?? <>Ketik <strong>{confirmationWord}</strong> untuk konfirmasi</>}</span>
          <input value={typed} onChange={(event) => setTyped(event.target.value)} placeholder={confirmationWord} autoComplete="off" />
        </label>
      )}
    </Modal>
  )
}

/**
 * useConfirm holds the record a confirm dialog is acting on plus the busy and
 * error state of the action, so pages do not repeat four useState calls each.
 */
export function useConfirm<T>() {
  const [target, setTarget] = useState<T | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const current = useRef<T | null>(null)

  const close = useCallback(() => { current.current = null; setTarget(null); setError(null) }, [])
  const open = useCallback((value: T) => { current.current = value; setTarget(value); setError(null) }, [])

  /**
   * run executes the action against the record the dialog is showing, so
   * callers never have to null-check it or repeat the busy and error wiring.
   */
  const run = useCallback((action: (target: T) => Promise<unknown>) => {
    const record = current.current
    if (record === null) return
    setBusy(true)
    setError(null)
    void action(record)
      .then(() => { current.current = null; setTarget(null) })
      .catch((failure) => setError(messageOf(failure)))
      .finally(() => setBusy(false))
  }, [])

  return { target, busy, error, open, close, run, setError }
}

/** messageOf pulls the human readable reason out of an API error envelope. */
export function messageOf(error: unknown, fallback = 'Permintaan gagal diproses.'): string {
  const response = (error as { response?: { data?: { error?: { details?: string }; message?: string } } }).response
  // Server menaruh kalimat untuk pengguna di `message`; `details` berisi galat
  // teknis (SQL, nama kolom) yang hanya dipakai bila message kosong.
  return response?.data?.message || response?.data?.error?.details || fallback
}
