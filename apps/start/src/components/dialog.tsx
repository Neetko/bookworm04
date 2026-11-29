import { X } from "lucide-react"
import { useEffect, useId, useRef, type ReactNode } from "react"
import styles from "./dialog.module.css"

type DialogProps = {
  open: boolean
  onDismiss: () => void
  title: string
  description?: string
  pending?: boolean
  wide?: boolean
  alert?: boolean
  children: ReactNode
}

export function Dialog({ open, onDismiss, title, description, pending, wide, alert, children }: DialogProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const pressStartedOutside = useRef(false)
  const titleId = useId()
  const descriptionId = useId()

  useEffect(() => {
    const element = dialog.current
    if (!element) return
    if (open && !element.open) element.showModal()
    if (!open && element.open) element.close()
  }, [open])

  return <dialog
    ref={dialog}
    className={`${styles.dialog}${wide ? ` ${styles.wide}` : ""}`}
    role={alert ? "alertdialog" : undefined}
    aria-labelledby={titleId}
    aria-describedby={description ? descriptionId : undefined}
    onCancel={(event) => {
      event.preventDefault()
      if (!pending) onDismiss()
    }}
    onPointerDown={(event) => { pressStartedOutside.current = event.target === event.currentTarget }}
    onClick={(event) => {
      if (!pending && !alert && pressStartedOutside.current && event.target === event.currentTarget) onDismiss()
      pressStartedOutside.current = false
    }}
  >
    {open && <div className={styles.surface}>
      <header className={styles.header}>
        <h2 id={titleId}>{title}</h2>
        {description && <p id={descriptionId}>{description}</p>}
      </header>
      {!alert && <button type="button" className={styles.close} onClick={onDismiss} disabled={pending} aria-label="Close"><X size={16} aria-hidden="true" /></button>}
      {children}
    </div>}
  </dialog>
}
