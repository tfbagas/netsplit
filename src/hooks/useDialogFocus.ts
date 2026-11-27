import { useEffect, useRef, type RefObject } from 'react'

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ')

/**
 * WAI-ARIA APG Dialog Focus Trap & Return Focus + Scroll Lock (html & body).
 * Moves initial focus inside the dialog, loops Tab / Shift+Tab within the panel,
 * and restores focus to the triggering element on close.
 */
export function useDialogFocus(
  open: boolean,
  containerRef: RefObject<HTMLElement | null>,
  options?: { initialFocusRef?: RefObject<HTMLElement | null>; lockScroll?: boolean },
): void {
  const previousFocusRef = useRef<HTMLElement | null>(null)
  const lockScroll = options?.lockScroll ?? true
  const initialFocusRef = options?.initialFocusRef

  useEffect(() => {
    if (!open) return

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null

    const prevBodyOverflow = document.body.style.overflow
    const prevHtmlOverflow = document.documentElement.style.overflow
    if (lockScroll) {
      document.body.style.overflow = 'hidden'
      document.documentElement.style.overflow = 'hidden'
    }

    const rafId = window.requestAnimationFrame(() => {
      const container = containerRef.current
      if (!container) return
      if (initialFocusRef?.current) {
        initialFocusRef.current.focus()
        return
      }
      if (!container.contains(document.activeElement)) {
        const focusables = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR))
        if (focusables.length > 0) {
          focusables[0].focus()
        } else {
          container.focus()
        }
      }
    })

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return
      const container = containerRef.current
      if (!container) return

      const focusables = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        (el) => el.offsetParent !== null || el.getClientRects().length > 0,
      )
      if (focusables.length === 0) {
        e.preventDefault()
        return
      }

      const first = focusables[0]
      const last = focusables[focusables.length - 1]
      const active = document.activeElement as HTMLElement | null

      if (e.shiftKey) {
        if (!active || active === first || !container.contains(active)) {
          e.preventDefault()
          last.focus()
        }
      } else if (!active || active === last || !container.contains(active)) {
        e.preventDefault()
        first.focus()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.cancelAnimationFrame(rafId)
      window.removeEventListener('keydown', handleKeyDown)
      if (lockScroll) {
        document.body.style.overflow = prevBodyOverflow
        document.documentElement.style.overflow = prevHtmlOverflow
      }
      const prev = previousFocusRef.current
      if (prev && prev.isConnected) {
        window.requestAnimationFrame(() => prev.focus())
      }
    }
  }, [open, containerRef, initialFocusRef, lockScroll])
}
