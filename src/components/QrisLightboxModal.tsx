import { faQrcode, faXmark } from '@fortawesome/free-solid-svg-icons'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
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
      className="ns-modal-backdrop fixed inset-0 z-[70] flex items-center justify-center bg-[#07152A]/85 p-4 backdrop-blur-md sm:p-8"
    >
      <div
        ref={dialogRef}
        className="ns-qris-zoom relative flex w-full max-w-md flex-col items-center rounded-[24px] border border-[#07152A]/10 bg-white p-5 text-center shadow-2xl sm:p-6"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label={isEn ? 'Close QRIS preview' : 'Tutup pratinjau QRIS'}
          className="ns-press absolute top-3.5 right-3.5 inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#EEF6FF] text-[#07152A] hover:bg-[#DCEAF9]"
        >
          <FontAwesomeIcon icon={faXmark} className="h-4 w-4" aria-hidden="true" />
        </button>

        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E6ECFB] px-3 py-1 text-[11px] font-semibold text-[#0B3D91]">
          <FontAwesomeIcon icon={faQrcode} className="h-3 w-3" aria-hidden="true" />
          {isEn ? 'QRIS • Ready to Scan' : 'QRIS • Siap Pindai'}
        </span>

        <h2
          id="qris-lightbox-title"
          className="font-display mt-2.5 text-2xl font-extrabold text-[#07152A]"
        >
          {adminName || (isEn ? 'WiFi Manager' : 'Pengelola WiFi')}
        </h2>
        {paymentInfo && (
          <p className="mt-0.5 text-xs font-normal text-[#475569]">{paymentInfo}</p>
        )}

        {/* 4 Viewfinder Corner Brackets */}
        <div className="relative mt-4 w-full overflow-hidden rounded-2xl border border-[#1F6AA6]/14 bg-[#ECF5F7] p-5">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-3 left-3 h-4 w-4 rounded-tl-sm border-t-2 border-l-2 border-[#0B3D91]"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-3 right-3 h-4 w-4 rounded-tr-sm border-t-2 border-r-2 border-[#0B3D91]"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-3 left-3 h-4 w-4 rounded-bl-sm border-b-2 border-l-2 border-[#0B3D91]"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute right-3 bottom-3 h-4 w-4 rounded-br-sm border-r-2 border-b-2 border-[#0B3D91]"
          />

          <img
            src={imageDataUrl}
            alt={isEn ? 'WiFi payment QRIS code' : 'Kode QRIS pembayaran WiFi'}
            width={380}
            height={380}
            className="mx-auto max-h-[58vh] w-auto rounded-lg bg-white object-contain p-2"
          />
        </div>

        <button
          type="button"
          onClick={onClose}
          className="ns-press mt-4 inline-flex min-h-11 items-center rounded-full bg-[#07152A] px-6 text-xs font-semibold text-white hover:bg-[#0B3D91]"
        >
          {isEn ? 'Close' : 'Tutup'}
        </button>
      </div>
    </div>,
    document.body,
  )
}
