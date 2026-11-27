import { Sun, X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useDialogFocus } from '../hooks/useDialogFocus'
import type { AppLanguage } from '../types'

interface QrisLightboxModalProps {
  open: boolean
  imageDataUrl: string
  paymentInfo: string
  adminName: string
  language?: AppLanguage
  onClose: () => void
}

export function QrisLightboxModal({
  open,
  imageDataUrl,
  paymentInfo,
  adminName,
  language = 'id',
  onClose,
}: QrisLightboxModalProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null)
  const isVisible = open && Boolean(imageDataUrl)

  useDialogFocus(isVisible, dialogRef)

  useEffect(() => {
    if (!isVisible) return
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [isVisible, onClose])

  if (!isVisible) return null

  const isEn = language === 'en'

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="qris-lightbox-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      className="ns-modal-backdrop fixed inset-0 z-[90] flex items-center justify-center bg-[#0B0D11]/80 p-4 backdrop-blur-md sm:p-8"
    >
      {/* Solid high-contrast white scan surface centered over dark translucent scrim */}
      <div
        ref={dialogRef}
        className="ns-qris-zoom relative flex w-full max-w-md flex-col items-center rounded-[28px] border border-[#141619]/12 bg-white p-6 text-center shadow-2xl"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label={isEn ? 'Close QRIS preview' : 'Tutup pratinjau QRIS'}
          className="ns-press absolute top-4 right-4 inline-flex h-11 w-11 items-center justify-center rounded-full bg-[#EFF1F5] text-[#141619] hover:bg-[#E2E5EC]"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>

        <span className="inline-flex items-center gap-1.5 rounded-md bg-[#EEF2FF] px-2.5 py-1 text-[11px] font-bold text-[#0A21C0]">
          <Sun className="h-3.5 w-3.5" aria-hidden="true" />
          {isEn ? 'QRIS • Ready to Scan' : 'QRIS • Siap Pindai'}
        </span>
        <h2
          id="qris-lightbox-title"
          className="mt-2.5 text-lg font-extrabold tracking-tight text-[#141619]"
        >
          {adminName || (isEn ? 'WiFi Manager' : 'Pengelola WiFi')}
        </h2>
        {paymentInfo && (
          <p className="mt-0.5 text-xs font-medium text-[#475569]">{paymentInfo}</p>
        )}

        {/* Viewfinder corner brackets framing QRIS code */}
        <div className="relative mt-5 w-full overflow-hidden rounded-2xl border border-[#141619]/10 bg-white p-5 shadow-inner">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-3 left-3 h-2.5 w-2.5 rounded-tl-[2px] border-t-2 border-l-2 border-[#0A21C0]/40"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-3 right-3 h-2.5 w-2.5 rounded-tr-[2px] border-t-2 border-r-2 border-[#0A21C0]/40"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-3 left-3 h-2.5 w-2.5 rounded-bl-[2px] border-b-2 border-l-2 border-[#0A21C0]/40"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute right-3 bottom-3 h-2.5 w-2.5 rounded-br-[2px] border-r-2 border-b-2 border-[#0A21C0]/40"
          />

          <img
            src={imageDataUrl}
            alt={isEn ? 'WiFi payment QRIS code' : 'Kode QRIS pembayaran WiFi'}
            width={400}
            height={400}
            className="mx-auto max-h-[60vh] w-auto object-contain"
          />
        </div>

        <button
          type="button"
          onClick={onClose}
          className="ns-press mt-5 inline-flex min-h-11 items-center rounded-full bg-[#141619] px-6 text-xs font-bold text-white hover:bg-[#272B36]"
        >
          {isEn ? 'Close' : 'Tutup'}
        </button>
      </div>
    </div>,
    document.body,
  )
}
