import {
  faBell,
  faCalendarDays,
  faCamera,
  faCheck,
  faCoins,
  faCommentDots,
  faCopy,
  faDatabase,
  faDownload,
  faExpand,
  faFileImport,
  faGlobe,
  faKeyboard,
  faMinus,
  faMoon,
  faPlay,
  faPlus,
  faQrcode,
  faRotateLeft,
  faTrash,
  faTriangleExclamation,
  faUser,
  faXmark,
} from '@fortawesome/free-solid-svg-icons'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  DEFAULT_ADMIN_NAME,
  DEFAULT_DUE_DAY,
  DEFAULT_WA_TEMPLATE,
  exportDatabaseBackup,
  importDatabaseBackup,
} from '../db/database'
import { useDialogFocus } from '../hooks/useDialogFocus'
import type { Translations } from '../i18n/translations'
import type { AppLanguage, AppSettings, BillingPeriod, RoundingStep } from '../types'
import { formatDueDateForPeriod, sanitizeDueDay } from '../utils/dueDate'
import { buildWhatsAppMessage, formatNumberId, getCurrentPeriodId } from '../utils/format'
import { compressImageToDataUrl } from '../utils/imageCompress'
import { saveOrShareFile } from '../utils/nativeBridge'
import { NetSplitLogo } from './NetSplitLogo'
import { SlideToResetPill } from './SlideToResetPill'

interface SettingsViewProps {
  settings: AppSettings
  activePeriod: BillingPeriod | null
  counts: {
    members: number
    periods: number
    payments: number
    cashLedger: number
  }
  theme: 'light' | 'dark'
  language: AppLanguage
  t: Translations
  onToggleTheme: () => void
  onChangeLanguage: (lang: AppLanguage) => void
  onReplayIntro: () => void
  onOpenQrisLightbox: () => void
  onUpdateRoundingStep: (step: RoundingStep) => Promise<void>
  onSaveSettings: (next: Omit<AppSettings, 'id' | 'updatedAt'>) => Promise<void>
  onRestoredBackup: () => Promise<void>
  onDeleteAllMembers: () => Promise<void>
  onFactoryReset: () => Promise<void>
  onModalOpenChange?: (open: boolean) => void
  onNotify?: (msg: string) => void
}

const TEMPLATE_VARS = ['{nama}', '{bulan}', '{nominal}', '{jatuh_tempo}', '{rekening}'] as const

export function SettingsView({
  settings,
  activePeriod,
  counts,
  theme,
  language,
  t,
  onToggleTheme,
  onChangeLanguage,
  onReplayIntro,
  onOpenQrisLightbox,
  onUpdateRoundingStep,
  onSaveSettings,
  onRestoredBackup,
  onDeleteAllMembers,
  onFactoryReset,
  onModalOpenChange,
  onNotify,
}: SettingsViewProps) {
  const isEn = language === 'en'
  const [adminName, setAdminName] = useState(settings.adminName || DEFAULT_ADMIN_NAME)
  const [profilePhotoDataUrl, setProfilePhotoDataUrl] = useState(
    settings.profilePhotoDataUrl ?? '',
  )
  const [qrisImageDataUrl, setQrisImageDataUrl] = useState(settings.qrisImageDataUrl ?? '')
  const [paymentInfo, setPaymentInfo] = useState(settings.paymentInfo)
  const [editingAccount, setEditingAccount] = useState(false)
  const [copiedAccount, setCopiedAccount] = useState(false)
  const [defaultDueDay, setDefaultDueDay] = useState(settings.defaultDueDay ?? DEFAULT_DUE_DAY)
  const [dueReminderEnabled, setDueReminderEnabled] = useState(
    settings.dueReminderEnabled ?? true,
  )
  const [introEnabled, setIntroEnabled] = useState(settings.introEnabled ?? true)
  const [waTemplate, setWaTemplate] = useState(settings.waTemplate || DEFAULT_WA_TEMPLATE)

  const [photoBusy, setPhotoBusy] = useState(false)
  const [qrisBusy, setQrisBusy] = useState(false)
  const [saving, setSaving] = useState(false)
  const [autoSavedPulse, setAutoSavedPulse] = useState(false)
  const [formError, setFormError] = useState('')

  const [backupMessage, setBackupMessage] = useState('')
  const [backupError, setBackupError] = useState('')
  const [pendingRestoreJson, setPendingRestoreJson] = useState<{
    fileName: string
    parsed: unknown
  } | null>(null)
  const [restoring, setRestoring] = useState(false)

  const [deleteAllModalOpen, setDeleteAllModalOpen] = useState(false)
  const [deleteAllConfirmText, setDeleteAllConfirmText] = useState('')
  const [deletingAll, setDeletingAll] = useState(false)

  const [resetModalOpen, setResetModalOpen] = useState(false)
  const [resetAckChecked, setResetAckChecked] = useState(false)
  const [resetConfirmText, setResetConfirmText] = useState('')
  const [resetting, setResetting] = useState(false)

  const photoInputRef = useRef<HTMLInputElement | null>(null)
  const qrisInputRef = useRef<HTMLInputElement | null>(null)
  const restoreInputRef = useRef<HTMLInputElement | null>(null)
  const templateRef = useRef<HTMLTextAreaElement | null>(null)
  const deleteAllDialogRef = useRef<HTMLDivElement | null>(null)
  const resetDialogRef = useRef<HTMLDivElement | null>(null)

  useDialogFocus(deleteAllModalOpen, deleteAllDialogRef)
  useDialogFocus(resetModalOpen, resetDialogRef)

  useEffect(() => {
    onModalOpenChange?.(resetModalOpen || deleteAllModalOpen)
    return () => onModalOpenChange?.(false)
  }, [resetModalOpen, deleteAllModalOpen, onModalOpenChange])

  useEffect(() => {
    if (!autoSavedPulse) return
    const timer = window.setTimeout(() => setAutoSavedPulse(false), 2400)
    return () => window.clearTimeout(timer)
  }, [autoSavedPulse])

  useEffect(() => {
    if (!copiedAccount) return
    const timer = window.setTimeout(() => setCopiedAccount(false), 2200)
    return () => window.clearTimeout(timer)
  }, [copiedAccount])

  useEffect(() => {
    if (!deleteAllModalOpen) return
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !deletingAll) {
        setDeleteAllModalOpen(false)
        setDeleteAllConfirmText('')
      }
    }
    window.addEventListener('keydown', handleEsc)
    return () => window.removeEventListener('keydown', handleEsc)
  }, [deleteAllModalOpen, deletingAll])

  useEffect(() => {
    if (!resetModalOpen) return
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !resetting) {
        setResetModalOpen(false)
        setResetAckChecked(false)
        setResetConfirmText('')
      }
    }
    window.addEventListener('keydown', handleEsc)
    return () => window.removeEventListener('keydown', handleEsc)
  }, [resetModalOpen, resetting])

  const persistAll = async (overrides?: Partial<Omit<AppSettings, 'id' | 'updatedAt'>>) => {
    setFormError('')
    const parsedDue = sanitizeDueDay(overrides?.defaultDueDay ?? defaultDueDay) ?? DEFAULT_DUE_DAY
    setSaving(true)
    try {
      await onSaveSettings({
        adminName: (overrides?.adminName ?? adminName).trim() || DEFAULT_ADMIN_NAME,
        paymentInfo: (overrides?.paymentInfo ?? paymentInfo).trim(),
        defaultDueDay: parsedDue,
        dueReminderEnabled: overrides?.dueReminderEnabled ?? dueReminderEnabled,
        waTemplate: (overrides?.waTemplate ?? waTemplate).trim() || DEFAULT_WA_TEMPLATE,
        profilePhotoDataUrl: overrides?.profilePhotoDataUrl ?? profilePhotoDataUrl,
        qrisImageDataUrl: overrides?.qrisImageDataUrl ?? qrisImageDataUrl,
        language: overrides?.language ?? language,
        introEnabled: overrides?.introEnabled ?? introEnabled,
      })
      setAutoSavedPulse(true)
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : isEn
            ? 'Failed to save settings.'
            : 'Gagal menyimpan pengaturan.',
      )
    } finally {
      setSaving(false)
    }
  }

  const handleCopyAccount = async () => {
    const text = paymentInfo.trim()
    if (!text) return
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      const ta = document.createElement('textarea')
      ta.value = text
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      document.execCommand('copy')
      document.body.removeChild(ta)
    }
    setCopiedAccount(true)
    onNotify?.(t.toasts.accountCopied)
  }

  const handlePickProfilePhoto = async (file: File | undefined) => {
    if (!file) return
    setPhotoBusy(true)
    setFormError('')
    try {
      const dataUrl = await compressImageToDataUrl(file, {
        maxWidth: 256,
        maxHeight: 256,
        squareCrop: true,
        mimeType: 'image/jpeg',
        quality: 0.86,
      })
      setProfilePhotoDataUrl(dataUrl)
      await persistAll({ profilePhotoDataUrl: dataUrl })
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : isEn
            ? 'Failed to process profile photo.'
            : 'Gagal memproses foto profil.',
      )
    } finally {
      setPhotoBusy(false)
      if (photoInputRef.current) photoInputRef.current.value = ''
    }
  }

  const handleRemoveProfilePhoto = async () => {
    setProfilePhotoDataUrl('')
    await persistAll({ profilePhotoDataUrl: '' })
  }

  const handlePickQrisImage = async (file: File | undefined) => {
    if (!file) return
    setQrisBusy(true)
    setFormError('')
    try {
      const dataUrl = await compressImageToDataUrl(file, {
        maxWidth: 800,
        maxHeight: 800,
        squareCrop: false,
        mimeType: 'image/jpeg',
        quality: 0.9,
      })
      setQrisImageDataUrl(dataUrl)
      await persistAll({ qrisImageDataUrl: dataUrl })
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : isEn
            ? 'Failed to process QRIS image.'
            : 'Gagal memproses gambar QRIS.',
      )
    } finally {
      setQrisBusy(false)
      if (qrisInputRef.current) qrisInputRef.current.value = ''
    }
  }

  const handleRemoveQrisImage = async () => {
    setQrisImageDataUrl('')
    await persistAll({ qrisImageDataUrl: '' })
  }

  const insertVariable = (token: string) => {
    const el = templateRef.current
    if (!el) {
      setWaTemplate((prev) => `${prev} ${token}`)
      return
    }
    const start = el.selectionStart ?? waTemplate.length
    const end = el.selectionEnd ?? waTemplate.length
    const next = `${waTemplate.slice(0, start)}${token}${waTemplate.slice(end)}`
    setWaTemplate(next)
    window.setTimeout(() => {
      el.focus()
      el.setSelectionRange(start + token.length, start + token.length)
    }, 0)
  }

  const handleExportBackup = async () => {
    setBackupError('')
    setBackupMessage('')
    try {
      const payload = await exportDatabaseBackup()
      const jsonString = JSON.stringify(payload, null, 2)
      const dateStr = new Date().toISOString().slice(0, 10)
      const fileName = `netsplit-backup-${dateStr}.json`
      await saveOrShareFile({
        filename: fileName,
        data: jsonString,
        mimeType: 'application/json',
        title: fileName,
        dialogTitle: fileName,
      })
      setBackupMessage(
        isEn ? `Backup downloaded (${fileName}).` : `Backup berhasil diunduh (${fileName}).`,
      )
    } catch (err) {
      setBackupError(
        err instanceof Error
          ? err.message
          : isEn
            ? 'Failed to create backup file.'
            : 'Gagal membuat file backup.',
      )
    }
  }

  const handlePickRestoreFile = async (file: File | undefined) => {
    if (!file) return
    setBackupError('')
    setBackupMessage('')
    try {
      const text = await file.text()
      const parsed: unknown = JSON.parse(text)
      setPendingRestoreJson({ fileName: file.name, parsed })
    } catch {
      setBackupError(
        isEn ? 'Selected file is not valid JSON.' : 'File yang dipilih bukan JSON yang valid.',
      )
      setPendingRestoreJson(null)
    } finally {
      if (restoreInputRef.current) restoreInputRef.current.value = ''
    }
  }

  const confirmRestore = async () => {
    if (!pendingRestoreJson) return
    setRestoring(true)
    setBackupError('')
    setBackupMessage('')
    try {
      const result = await importDatabaseBackup(pendingRestoreJson.parsed)
      await onRestoredBackup()
      setPendingRestoreJson(null)
      setBackupMessage(
        isEn
          ? `Restore complete: ${result.members} members, ${result.billingPeriods} periods, ${result.payments} bills.`
          : `Restore selesai: ${result.members} anggota, ${result.billingPeriods} periode, ${result.payments} tagihan.`,
      )
    } catch (err) {
      setBackupError(
        err instanceof Error
          ? err.message
          : isEn
            ? 'Failed to restore JSON backup.'
            : 'Gagal memulihkan backup JSON.',
      )
    } finally {
      setRestoring(false)
    }
  }

  const deleteMembersKeyword = t.members.deleteKeyword.toUpperCase()
  const factoryResetKeyword = t.settings.resetKeyword.toUpperCase()

  const handleConfirmDeleteAllMembers = async () => {
    if (deleteAllConfirmText.trim().toUpperCase() !== deleteMembersKeyword) return
    setDeletingAll(true)
    try {
      await onDeleteAllMembers()
      setDeleteAllModalOpen(false)
      setDeleteAllConfirmText('')
    } finally {
      setDeletingAll(false)
    }
  }

  const handleConfirmFactoryReset = async () => {
    if (!resetAckChecked || resetConfirmText.trim().toUpperCase() !== factoryResetKeyword) return
    setResetting(true)
    try {
      await onFactoryReset()
      setResetModalOpen(false)
      setResetAckChecked(false)
      setResetConfirmText('')
    } finally {
      setResetting(false)
    }
  }

  const previewDueDate = formatDueDateForPeriod(getCurrentPeriodId(), defaultDueDay, language)
  const previewMessage = buildWhatsAppMessage(
    waTemplate || DEFAULT_WA_TEMPLATE,
    {
      nama: 'Nahda',
      bulan: 'Desember 2026',
      nominal: '8.000',
      jatuhTempo: previewDueDate,
      rekening: paymentInfo.trim() || `(${t.settings.notConfigured})`,
    },
    language,
  )

  const currentRounding: RoundingStep = activePeriod?.roundingStep ?? 1000
  const roundingIndex = currentRounding === 0 ? 0 : currentRounding === 500 ? 1 : 2

  const switchTrackClass = (checked: boolean) =>
    `relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
      checked ? 'bg-[#0B3D91] dark:bg-[#00A3D9]' : 'bg-[#CBD5E1] dark:bg-[#1B3556]'
    }`

  return (
    <div className="space-y-4 pb-28 lg:pb-10">
      {formError && (
        <div
          role="alert"
          className="ns-alert-danger ns-toast-in flex items-center justify-between gap-3 rounded-2xl px-4 py-2.5 text-xs font-medium text-[#B91C1C] dark:text-[#FCA5A5]"
        >
          <span>{formError}</span>
          <button
            type="button"
            onClick={() => setFormError('')}
            aria-label={isEn ? 'Dismiss message' : 'Tutup pesan'}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full hover:bg-black/5 dark:hover:bg-white/10"
          >
            <FontAwesomeIcon icon={faXmark} className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* TOP PROFILE CARD */}
      <section className="ns-card rounded-[22px] p-4 sm:p-5">
        <div className="flex flex-col gap-3.5 md:flex-row md:items-center md:justify-between">
          <div className="flex min-w-0 items-center gap-3.5">
            {profilePhotoDataUrl ? (
              <img
                src={profilePhotoDataUrl}
                alt={adminName || (isEn ? 'Manager' : 'Pengelola')}
                width={56}
                height={56}
                className="h-14 w-14 shrink-0 rounded-2xl border border-[#07152A]/10 object-cover shadow-2xs dark:border-[#85CED1]/18"
              />
            ) : (
              <div
                aria-hidden="true"
                className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#E6ECFB] text-[#0B3D91] dark:bg-[#122846] dark:text-[#00A3D9]"
              >
                <FontAwesomeIcon icon={faUser} className="h-6 w-6" />
              </div>
            )}

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display truncate text-2xl font-extrabold text-[#07152A] dark:text-white">
                  {adminName.trim() || DEFAULT_ADMIN_NAME}
                </h2>
                <span className="rounded-full bg-[#E6ECFB] px-2.5 py-0.5 text-[11px] font-medium text-[#0B3D91] dark:bg-[#122846] dark:text-[#00A3D9]">
                  {isEn ? 'WiFi Manager' : 'Pengelola WiFi'}
                </span>
                {autoSavedPulse && (
                  <span className="ns-toast-in inline-flex items-center gap-1 rounded-full bg-[#059669]/12 px-2.5 py-0.5 text-[11px] font-semibold text-[#059669] dark:bg-[#10B981]/15 dark:text-[#10B981]">
                    <FontAwesomeIcon icon={faCheck} className="h-3 w-3" aria-hidden="true" />
                    {t.settings.autoSaved}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs font-normal text-[#475569] dark:text-[#94A3B8]">
                {t.settings.profileSub}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex min-w-[160px] flex-1 items-center md:flex-none">
              <label htmlFor="settings-greeting-name" className="sr-only">
                {t.settings.greetingNameLabel}
              </label>
              <input
                id="settings-greeting-name"
                type="text"
                value={adminName}
                placeholder="Bagas"
                onChange={(e) => setAdminName(e.target.value)}
                onBlur={() => void persistAll()}
                className="ns-well h-10 w-full rounded-xl px-3 text-xs font-medium text-[#07152A] md:w-40 dark:text-white"
              />
            </div>

            <input
              ref={photoInputRef}
              id="settings-profile-photo-input"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) void handlePickProfilePhoto(f)
              }}
            />
            <label
              htmlFor="settings-profile-photo-input"
              className="ns-press inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-[#07152A] px-3.5 text-xs font-semibold whitespace-nowrap text-white hover:bg-[#0B3D91] dark:bg-[#00A3D9] dark:font-bold dark:text-[#07152A] dark:hover:bg-[#38BDF8]"
            >
              <FontAwesomeIcon icon={faCamera} className="h-3.5 w-3.5" aria-hidden="true" />
              {photoBusy ? '...' : t.settings.changePhoto}
            </label>

            {profilePhotoDataUrl && (
              <button
                type="button"
                disabled={photoBusy}
                onClick={() => void handleRemoveProfilePhoto()}
                className="ns-press inline-flex h-10 items-center rounded-full border border-[#07152A]/12 bg-white px-3.5 text-xs font-medium text-[#475569] hover:text-[#DC2626] dark:border-[#85CED1]/16 dark:bg-[#0A1A30] dark:text-[#94A3B8] dark:hover:text-[#F87171]"
              >
                {t.settings.removePhoto}
              </button>
            )}
          </div>
        </div>
      </section>

      {/* MAIN 2-COLUMN SETTINGS LAYOUT */}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
        {/* LEFT COLUMN (lg:col-span-7): 4 CLEAN GROUPED CARDS WITH LAPIS/RIVIERA/CYAN SOLID ICONS */}
        <div className="space-y-4 lg:col-span-7">
          {/* GROUP 1: APPEARANCE & LANGUAGE */}
          <section className="space-y-1.5">
            <h3 className="font-sans px-1.5 text-[11px] font-medium tracking-[0.06em] text-[#475569] uppercase dark:text-[#94A3B8]">
              {t.settings.appearanceTitle}
            </h3>
            <div className="ns-card divide-y divide-[#07152A]/[0.07] overflow-hidden rounded-[20px] dark:divide-[#85CED1]/[0.10]">
              {/* Language Switch */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-3">
                <div className="flex items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="inline-flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[10px] bg-[#E6ECFB] text-[#0B3D91] dark:bg-[#122846] dark:text-[#00A3D9]"
                  >
                    <FontAwesomeIcon icon={faGlobe} className="h-4 w-4" />
                  </span>
                  <p className="text-sm font-medium text-[#07152A] dark:text-white">
                    {t.settings.appLanguage}
                  </p>
                </div>
                <div className="ns-well relative grid grid-cols-2 rounded-full p-1">
                  <span
                    aria-hidden="true"
                    className="ns-spring-pill pointer-events-none absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-full bg-[#07152A] dark:bg-[#00A3D9]"
                    style={{
                      transform:
                        language === 'en' ? 'translate3d(100%, 0, 0)' : 'translate3d(0, 0, 0)',
                    }}
                  />
                  {(
                    [
                      { code: 'id', label: 'Indonesia' },
                      { code: 'en', label: 'English' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.code}
                      type="button"
                      aria-pressed={language === opt.code}
                      onClick={() => onChangeLanguage(opt.code)}
                      className={`relative z-10 min-h-8 rounded-full px-3 text-xs transition-colors ${
                        language === opt.code
                          ? 'font-semibold text-white dark:font-bold dark:text-[#07152A]'
                          : 'font-normal text-[#475569] hover:text-[#07152A] dark:text-[#94A3B8] dark:hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Dark Mode Toggle */}
              <div className="flex items-center justify-between gap-2.5 px-4 py-2.5">
                <div className="flex items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="inline-flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[10px] bg-[#ECF5F7] text-[#1F6AA6] dark:bg-[#122846] dark:text-[#00A3D9]"
                  >
                    <FontAwesomeIcon icon={faMoon} className="h-4 w-4" />
                  </span>
                  <p className="text-sm font-medium text-[#07152A] dark:text-white">
                    {t.settings.darkModeLabel}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={theme === 'dark'}
                  aria-label={t.settings.darkModeLabel}
                  onClick={onToggleTheme}
                  className="inline-flex min-h-11 items-center py-2"
                >
                  <span aria-hidden="true" className={switchTrackClass(theme === 'dark')}>
                    <span
                      className={`inline-block h-5 w-5 rounded-full bg-white shadow-2xs transition-transform duration-200 ${
                        theme === 'dark' ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </span>
                </button>
              </div>

              {/* Startup Intro Toggle + Replay */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-2.5">
                <div className="flex items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="inline-flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[10px] bg-[#E6ECFB] text-[#0B3D91] dark:bg-[#122846] dark:text-[#00A3D9]"
                  >
                    <FontAwesomeIcon icon={faPlay} className="h-3.5 w-3.5" />
                  </span>
                  <p className="text-sm font-medium text-[#07152A] dark:text-white">
                    {t.settings.introToggleLabel}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onReplayIntro}
                    className="ns-press inline-flex h-8 items-center gap-1.5 rounded-full bg-[#E6ECFB] px-3 text-[11px] font-medium text-[#0B3D91] hover:bg-[#D5E1FA] dark:bg-[#122846] dark:text-[#00A3D9] dark:hover:bg-[#173256]"
                  >
                    <FontAwesomeIcon icon={faPlay} className="h-2.5 w-2.5" aria-hidden="true" />
                    {t.settings.replayIntro}
                  </button>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={introEnabled}
                    aria-label={t.settings.introToggleLabel}
                    onClick={() => {
                      const next = !introEnabled
                      setIntroEnabled(next)
                      void persistAll({ introEnabled: next })
                    }}
                    className="inline-flex min-h-11 items-center py-2"
                  >
                    <span aria-hidden="true" className={switchTrackClass(introEnabled)}>
                      <span
                        className={`inline-block h-5 w-5 rounded-full bg-white shadow-2xs transition-transform duration-200 ${
                          introEnabled ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* GROUP 2: BILLING RULES */}
          <section className="space-y-1.5">
            <h3 className="font-sans px-1.5 text-[11px] font-medium tracking-[0.06em] text-[#475569] uppercase dark:text-[#94A3B8]">
              {isEn ? 'Billing Rules' : 'Aturan Tagihan'}
            </h3>
            <div className="ns-card divide-y divide-[#07152A]/[0.07] overflow-hidden rounded-[20px] dark:divide-[#85CED1]/[0.10]">
              {/* Due Reminder Toggle */}
              <div className="flex items-center justify-between gap-2.5 px-4 py-2.5">
                <div className="flex items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="inline-flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[10px] bg-[#ECF5F7] text-[#1F6AA6] dark:bg-[#122846] dark:text-[#00A3D9]"
                  >
                    <FontAwesomeIcon icon={faBell} className="h-4 w-4" />
                  </span>
                  <p className="text-sm font-medium text-[#07152A] dark:text-white">
                    {t.settings.dueReminderLabel}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={dueReminderEnabled}
                  aria-label={t.settings.dueReminderLabel}
                  onClick={() => {
                    const next = !dueReminderEnabled
                    setDueReminderEnabled(next)
                    void persistAll({ dueReminderEnabled: next })
                  }}
                  className="inline-flex min-h-11 items-center py-2"
                >
                  <span aria-hidden="true" className={switchTrackClass(dueReminderEnabled)}>
                    <span
                      className={`inline-block h-5 w-5 rounded-full bg-white shadow-2xs transition-transform duration-200 ${
                        dueReminderEnabled ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </span>
                </button>
              </div>

              {/* Default Due Day Stepper */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-3">
                <div className="flex items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="inline-flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[10px] bg-[#E6ECFB] text-[#0B3D91] dark:bg-[#122846] dark:text-[#00A3D9]"
                  >
                    <FontAwesomeIcon icon={faCalendarDays} className="h-4 w-4" />
                  </span>
                  <p className="text-sm font-medium text-[#07152A] dark:text-white">
                    {t.settings.defaultDueLabel}
                  </p>
                </div>

                <div className="inline-flex items-center gap-1 rounded-full bg-[#EEF6FF] p-1 dark:bg-[#0A1A30]">
                  <button
                    type="button"
                    aria-label={isEn ? 'Decrease default due day' : 'Kurangi tanggal jatuh tempo'}
                    onClick={() => {
                      const next = Math.max(1, defaultDueDay - 1)
                      setDefaultDueDay(next)
                      void persistAll({ defaultDueDay: next })
                    }}
                    className="ns-press relative inline-flex h-8 w-8 items-center justify-center rounded-full bg-white text-[#0B3D91] shadow-2xs after:absolute after:-inset-1 hover:bg-[#ECF5F7] dark:bg-[#122846] dark:text-[#00A3D9]"
                  >
                    <FontAwesomeIcon icon={faMinus} className="h-3 w-3" aria-hidden="true" />
                  </button>
                  <span className="px-2.5 text-xs font-semibold tabular-nums text-[#0B3D91] dark:text-[#00A3D9]">
                    {t.settings.dueDayPrefix} {defaultDueDay} {t.settings.dueEveryMonth}
                  </span>
                  <button
                    type="button"
                    aria-label={isEn ? 'Increase default due day' : 'Tambah tanggal jatuh tempo'}
                    onClick={() => {
                      const next = Math.min(31, defaultDueDay + 1)
                      setDefaultDueDay(next)
                      void persistAll({ defaultDueDay: next })
                    }}
                    className="ns-press relative inline-flex h-8 w-8 items-center justify-center rounded-full bg-white text-[#0B3D91] shadow-2xs after:absolute after:-inset-1 hover:bg-[#ECF5F7] dark:bg-[#122846] dark:text-[#00A3D9]"
                  >
                    <FontAwesomeIcon icon={faPlus} className="h-3 w-3" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Rounding Step */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-3">
                <div className="flex items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="inline-flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[10px] bg-[#ECF5F7] text-[#1F6AA6] dark:bg-[#122846] dark:text-[#00A3D9]"
                  >
                    <FontAwesomeIcon icon={faCoins} className="h-4 w-4" />
                  </span>
                  <p className="text-sm font-medium text-[#07152A] dark:text-white">
                    {t.settings.roundingLabel}
                  </p>
                </div>
                <div className="ns-well relative grid grid-cols-3 rounded-full p-1">
                  <span
                    aria-hidden="true"
                    className="ns-spring-pill pointer-events-none absolute top-1 bottom-1 left-1 w-[calc((100%-8px)/3)] rounded-full bg-[#07152A] dark:bg-[#00A3D9]"
                    style={{ transform: `translate3d(${roundingIndex * 100}%, 0, 0)` }}
                  />
                  {([0, 500, 1000] as RoundingStep[]).map((step) => (
                    <button
                      key={step}
                      type="button"
                      aria-pressed={currentRounding === step}
                      onClick={() => void onUpdateRoundingStep(step)}
                      className={`relative z-10 min-h-8 rounded-full px-2.5 text-xs tabular-nums transition-colors ${
                        currentRounding === step
                          ? 'font-semibold text-white dark:font-bold dark:text-[#07152A]'
                          : 'font-normal text-[#475569] hover:text-[#07152A] dark:text-[#94A3B8] dark:hover:text-white'
                      }`}
                    >
                      {step === 0 ? (isEn ? 'None' : 'Tanpa') : `Rp ${formatNumberId(step)}`}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* GROUP 3: WHATSAPP REMINDER TEMPLATE */}
          <section className="space-y-1.5">
            <h3 className="font-sans px-1.5 text-[11px] font-medium tracking-[0.06em] text-[#475569] uppercase dark:text-[#94A3B8]">
              {t.settings.waTemplateTitle}
            </h3>
            <div className="ns-card overflow-hidden rounded-[20px] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="inline-flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[10px] bg-[#E6ECFB] text-[#0B3D91] dark:bg-[#122846] dark:text-[#00A3D9]"
                  >
                    <FontAwesomeIcon icon={faCommentDots} className="h-4 w-4" />
                  </span>
                  <p className="text-sm font-medium text-[#07152A] dark:text-white">
                    {t.settings.waTemplateTitle}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setWaTemplate(DEFAULT_WA_TEMPLATE)
                    void persistAll({ waTemplate: DEFAULT_WA_TEMPLATE })
                  }}
                  className="ns-press inline-flex h-8 items-center gap-1.5 rounded-full bg-[#E6ECFB] px-3 text-[11px] font-medium text-[#0B3D91] hover:bg-[#D5E1FA] dark:bg-[#122846] dark:text-[#00A3D9]"
                >
                  <FontAwesomeIcon icon={faRotateLeft} className="h-3 w-3" aria-hidden="true" />
                  {t.settings.resetTemplate}
                </button>
              </div>

              <div className="mt-3 flex flex-wrap gap-1.5">
                {TEMPLATE_VARS.map((token) => (
                  <button
                    key={token}
                    type="button"
                    onClick={() => insertVariable(token)}
                    className="ns-press font-mono-tech inline-flex min-h-7 items-center rounded-lg bg-[#E6ECFB] px-2.5 py-0.5 text-[11px] text-[#0B3D91] hover:bg-[#D5E1FA] dark:bg-[#122846] dark:text-[#00A3D9]"
                  >
                    {token}
                  </button>
                ))}
              </div>

              <label htmlFor="settings-wa-template" className="sr-only">
                {t.settings.waTemplateTitle}
              </label>
              <textarea
                ref={templateRef}
                id="settings-wa-template"
                rows={3}
                value={waTemplate}
                onChange={(e) => setWaTemplate(e.target.value)}
                onBlur={() => void persistAll()}
                className="ns-well mt-2.5 w-full rounded-xl p-3 text-xs leading-relaxed font-normal text-[#07152A] dark:text-white"
              />

              <div className="ns-card-riviera mt-2.5 rounded-xl p-3">
                <p className="text-[10px] font-semibold tracking-[0.06em] text-[#059669] uppercase dark:text-[#10B981]">
                  {t.settings.waPreviewLabel}
                </p>
                <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed font-normal text-[#07152A] dark:text-[#E2E8F0]">
                  {previewMessage}
                </p>
              </div>
            </div>
          </section>

          {/* GROUP 4: DATA, RESET & ABOUT */}
          <section className="space-y-1.5">
            <h3 className="font-sans px-1.5 text-[11px] font-medium tracking-[0.06em] text-[#475569] uppercase dark:text-[#94A3B8]">
              {t.settings.backupTitle}
            </h3>
            <div className="ns-card divide-y divide-[#07152A]/[0.07] overflow-hidden rounded-[20px] dark:divide-[#85CED1]/[0.10]">
              {/* Local Backup & Restore */}
              <div className="p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <span
                      aria-hidden="true"
                      className="inline-flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[10px] bg-[#ECF5F7] text-[#1F6AA6] dark:bg-[#122846] dark:text-[#00A3D9]"
                    >
                      <FontAwesomeIcon icon={faDatabase} className="h-4 w-4" />
                    </span>
                    <p className="text-sm font-medium text-[#07152A] dark:text-white">
                      {isEn ? 'Local Backup & Restore' : 'Backup & Pulihkan Data'}
                    </p>
                  </div>
                  <p className="text-[11px] font-normal tabular-nums text-[#475569] dark:text-[#94A3B8]">
                    {counts.members} {t.settings.countMembers} • {counts.periods}{' '}
                    {t.settings.countPeriods} • {counts.payments} {t.settings.countBills}
                  </p>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => void handleExportBackup()}
                    className="ns-press inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-[#07152A] px-4 text-xs font-semibold text-white hover:bg-[#0B3D91] dark:bg-[#00A3D9] dark:font-bold dark:text-[#07152A] dark:hover:bg-[#38BDF8]"
                  >
                    <FontAwesomeIcon icon={faDownload} className="h-3.5 w-3.5" aria-hidden="true" />
                    {t.settings.backupBtn}
                  </button>

                  <input
                    ref={restoreInputRef}
                    id="restore-json-input"
                    type="file"
                    accept=".json,application/json"
                    className="sr-only"
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      if (f) void handlePickRestoreFile(f)
                    }}
                  />
                  <label
                    htmlFor="restore-json-input"
                    className="ns-press ns-well inline-flex h-10 items-center justify-center gap-1.5 rounded-full px-4 text-xs font-medium text-[#07152A] hover:bg-[#DCEAF9] dark:text-white dark:hover:bg-[#122846]"
                  >
                    <FontAwesomeIcon icon={faFileImport} className="h-3.5 w-3.5" aria-hidden="true" />
                    {t.settings.restoreBtn}
                  </label>
                </div>

                {pendingRestoreJson && (
                  <div className="ns-alert-amber ns-modal-panel mt-3 rounded-2xl p-3.5">
                    <p className="text-xs font-semibold text-[#B45309] dark:text-[#FBBF24]">
                      {isEn
                        ? `Restore backup from "${pendingRestoreJson.fileName}"?`
                        : `Pulihkan backup dari "${pendingRestoreJson.fileName}"?`}
                    </p>
                    <p className="mt-0.5 text-[11px] font-normal text-[#92400E] dark:text-[#FDE68A]">
                      {isEn
                        ? 'All current data will be replaced with this backup file.'
                        : 'Seluruh data saat ini akan diganti dengan isi file backup ini.'}
                    </p>
                    <div className="mt-2.5 flex gap-2">
                      <button
                        type="button"
                        disabled={restoring}
                        onClick={() => void confirmRestore()}
                        className="ns-press ns-disabled-btn inline-flex h-9 items-center rounded-full bg-[#07152A] px-4 text-xs font-semibold text-white hover:bg-[#0B3D91] dark:bg-[#00A3D9] dark:font-bold dark:text-[#07152A]"
                      >
                        {restoring ? '...' : isEn ? 'Yes, Restore' : 'Ya, Pulihkan'}
                      </button>
                      <button
                        type="button"
                        disabled={restoring}
                        onClick={() => setPendingRestoreJson(null)}
                        className="ns-press inline-flex h-9 items-center rounded-full border border-[#07152A]/15 bg-white px-3.5 text-xs font-medium text-[#07152A] dark:border-[#85CED1]/18 dark:bg-[#0E2038] dark:text-white"
                      >
                        {t.header.cancel}
                      </button>
                    </div>
                  </div>
                )}

                {backupMessage && (
                  <p
                    role="status"
                    className="mt-2.5 text-xs font-medium text-[#059669] dark:text-[#10B981]"
                  >
                    {backupMessage}
                  </p>
                )}
                {backupError && (
                  <p
                    role="alert"
                    className="mt-2.5 text-xs font-medium text-[#B91C1C] dark:text-[#FCA5A5]"
                  >
                    {backupError}
                  </p>
                )}
              </div>

              {/* Danger / Reset Zone */}
              <div className="p-4">
                <div className="flex items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="inline-flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[10px] bg-[#DC2626]/10 text-[#DC2626] dark:bg-[#F87171]/15 dark:text-[#F87171]"
                  >
                    <FontAwesomeIcon icon={faTriangleExclamation} className="h-4 w-4" />
                  </span>
                  <div>
                    <h4 className="font-display text-lg font-extrabold text-[#B91C1C] dark:text-[#FCA5A5]">
                      {t.settings.dangerTitle}
                    </h4>
                    <p className="text-xs font-normal text-[#475569] dark:text-[#94A3B8]">
                      {t.settings.dangerSub}
                    </p>
                  </div>
                </div>

                <div className="mt-3 space-y-2">
                  <SlideToResetPill
                    disabled={counts.members === 0}
                    label={t.settings.slideDeleteMembers}
                    onTriggered={() => {
                      setDeleteAllConfirmText('')
                      setDeleteAllModalOpen(true)
                    }}
                  />
                  <SlideToResetPill
                    label={t.settings.slideResetApp}
                    onTriggered={() => {
                      setResetAckChecked(false)
                      setResetConfirmText('')
                      setResetModalOpen(true)
                    }}
                  />
                </div>
              </div>

              {/* About NetSplit + CC BY 4.0 Attribution + Keyboard Shortcuts */}
              <div className="p-4">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex items-center gap-3">
                    <div className="ns-hero-gradient flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[10px] text-white shadow-2xs">
                      <NetSplitLogo className="h-4 w-4" strokeWidth={2.4} />
                    </div>
                    <div className="min-w-0">
                      <h4 className="font-display text-lg font-extrabold text-[#07152A] dark:text-white">
                        NetSplit v1.0
                      </h4>
                      <p className="text-xs font-normal text-[#475569] dark:text-[#94A3B8]">
                        {t.settings.aboutSub}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-semibold text-[#07152A] dark:text-white">
                      Bagaskoro
                    </span>
                    <span className="font-mono-tech inline-flex items-center rounded-md bg-[#E6ECFB] px-2 py-0.5 text-[11px] text-[#0B3D91] dark:bg-[#122846] dark:text-[#00A3D9]">
                      @tfbagas
                    </span>
                  </div>
                </div>

                <div className="mt-3 hidden items-center justify-between gap-2 border-t border-[#07152A]/[0.07] pt-3 lg:flex dark:border-[#85CED1]/[0.10]">
                  <p className="flex items-center gap-1.5 text-[10.5px] font-medium tracking-[0.06em] text-[#475569] uppercase dark:text-[#94A3B8]">
                    <FontAwesomeIcon icon={faKeyboard} className="h-3.5 w-3.5" aria-hidden="true" />
                    {t.settings.shortcutsTitle}
                  </p>
                  <div className="flex flex-wrap gap-1.5 text-[11px] font-normal text-[#475569] dark:text-[#CBD5E1]">
                    <span className="ns-well inline-flex items-center gap-1 rounded-md px-2 py-0.5">
                      <kbd className="font-mono-tech text-[#07152A] dark:text-white">/</kbd>
                      <span>{t.settings.shortcutSearch}</span>
                    </span>
                    <span className="ns-well inline-flex items-center gap-1 rounded-md px-2 py-0.5">
                      <kbd className="font-mono-tech text-[#07152A] dark:text-white">[ ]</kbd>
                      <span>{t.settings.shortcutMonth}</span>
                    </span>
                    <span className="ns-well inline-flex items-center gap-1 rounded-md px-2 py-0.5">
                      <kbd className="font-mono-tech text-[#07152A] dark:text-white">1-4</kbd>
                      <span>{t.settings.shortcutTabs}</span>
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </div>

        {/* RIGHT COLUMN (lg:col-span-5): STACKED FOLDER QRIS CARD WITH 4 VIEWFINDER BRACKETS */}
        <div className="space-y-1.5 lg:col-span-5">
          <h3 className="font-sans px-1.5 text-[11px] font-medium tracking-[0.06em] text-[#475569] uppercase dark:text-[#94A3B8]">
            {t.settings.paymentCardTitle}
          </h3>

          <div className="group/folder relative pt-3.5">
            {/* Folder Stack Back Tab 1 (Lapis) */}
            <div
              aria-hidden="true"
              className="ns-folder-tab-1 pointer-events-none absolute inset-x-7 top-0 h-6 rounded-t-[18px] border border-[#0B3D91]/15 bg-[#E6ECFB] dark:border-[#00A3D9]/20 dark:bg-[#122846]"
            />
            {/* Folder Stack Back Tab 2 (Riviera) */}
            <div
              aria-hidden="true"
              className="ns-folder-tab-2 pointer-events-none absolute inset-x-3.5 top-1.5 h-6 rounded-t-[18px] border border-[#1F6AA6]/15 bg-[#ECF5F7] dark:border-[#85CED1]/18 dark:bg-[#0E2038]"
            />

            {/* Main Front Folder Card */}
            <section className="ns-card relative z-10 overflow-hidden rounded-[22px] p-4 sm:p-5">
              {/* Dark Capture Scanner Frame with 4 Viewfinder Corner Brackets */}
              <div className="relative flex flex-col items-center justify-center rounded-[18px] bg-[#07152A] px-4 py-6 text-center text-white">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 rounded-tl-sm border-t-2 border-l-2 border-[#00A3D9]"
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-3.5 right-3.5 h-4 w-4 rounded-tr-sm border-t-2 border-r-2 border-[#00A3D9]"
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute bottom-3.5 left-3.5 h-4 w-4 rounded-bl-sm border-b-2 border-l-2 border-[#00A3D9]"
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute right-3.5 bottom-3.5 h-4 w-4 rounded-br-sm border-r-2 border-b-2 border-[#00A3D9]"
                />

                <span className="inline-flex items-center rounded-full bg-white/10 px-3 py-0.5 text-[10.5px] font-medium tracking-[0.06em] text-[#85CED1] uppercase">
                  QRIS • NetSplit
                </span>

                <div className="mt-3.5 flex w-full max-w-[200px] flex-col items-center rounded-2xl bg-white p-3.5 text-[#07152A] shadow-lg">
                  {qrisImageDataUrl ? (
                    <>
                      <img
                        src={qrisImageDataUrl}
                        alt={
                          isEn ? 'WiFi payment QRIS preview' : 'Pratinjau QRIS pembayaran WiFi'
                        }
                        width={160}
                        height={160}
                        className="h-38 w-38 rounded-lg object-contain"
                      />
                      <button
                        type="button"
                        onClick={onOpenQrisLightbox}
                        className="ns-press mt-2.5 inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-full bg-[#07152A] px-3 text-xs font-semibold text-white hover:bg-[#0B3D91]"
                      >
                        <FontAwesomeIcon icon={faExpand} className="h-3 w-3" aria-hidden="true" />
                        {t.settings.enlargeQris}
                      </button>
                    </>
                  ) : (
                    <div className="flex flex-col items-center py-5 text-center">
                      <FontAwesomeIcon
                        icon={faQrcode}
                        className="h-10 w-10 text-[#475569]"
                        aria-hidden="true"
                      />
                      <p className="mt-2 text-xs font-medium text-[#475569]">
                        {t.settings.noQrisHint}
                      </p>
                    </div>
                  )}
                </div>

                {/* Upload / Remove QRIS Actions */}
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  <input
                    ref={qrisInputRef}
                    id="settings-qris-input"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="sr-only"
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      if (f) void handlePickQrisImage(f)
                    }}
                  />
                  <label
                    htmlFor="settings-qris-input"
                    className="ns-press inline-flex h-9 items-center gap-1.5 rounded-full bg-[#00A3D9] px-4 text-xs font-bold text-[#07152A] hover:bg-[#38BDF8]"
                  >
                    <FontAwesomeIcon icon={faFileImport} className="h-3.5 w-3.5" aria-hidden="true" />
                    {qrisBusy ? '...' : t.settings.uploadQris}
                  </label>
                  {qrisImageDataUrl && (
                    <button
                      type="button"
                      disabled={qrisBusy}
                      onClick={() => void handleRemoveQrisImage()}
                      aria-label={t.settings.removeQris}
                      title={t.settings.removeQris}
                      className="ns-press relative inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/20 text-white/90 after:absolute after:-inset-1 hover:bg-white/15"
                    >
                      <FontAwesomeIcon icon={faTrash} className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>

              {/* Bank Account / E-Wallet Info Strip */}
              <div className="ns-card-riviera mt-3.5 rounded-2xl p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[10.5px] font-medium tracking-[0.05em] text-[#1F6AA6] uppercase dark:text-[#00A3D9]">
                    {t.settings.paymentCardOverline}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      if (editingAccount) void persistAll()
                      setEditingAccount((v) => !v)
                    }}
                    className="ns-press inline-flex h-7 items-center rounded-full bg-white px-2.5 text-[11px] font-semibold text-[#0B3D91] shadow-2xs hover:bg-[#EEF6FF] dark:bg-[#0E2038] dark:text-[#00A3D9]"
                  >
                    {editingAccount ? t.settings.doneEditAccount : t.settings.editAccount}
                  </button>
                </div>

                {editingAccount ? (
                  <div className="ns-modal-panel mt-2 flex gap-2">
                    <label htmlFor="settings-payment-account" className="sr-only">
                      {t.settings.paymentCardTitle}
                    </label>
                    <input
                      id="settings-payment-account"
                      type="text"
                      value={paymentInfo}
                      placeholder={
                        isEn
                          ? 'e.g. BCA 4090 5128 80 a.n. Bagaskoro'
                          : 'Contoh: BCA 4090 5128 80 a.n. Bagaskoro'
                      }
                      onChange={(e) => setPaymentInfo(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          void persistAll()
                          setEditingAccount(false)
                        }
                      }}
                      className="h-10 flex-1 rounded-xl border border-[#07152A]/10 bg-white px-3 text-xs font-medium text-[#07152A] dark:border-[#85CED1]/15 dark:bg-[#0A1A30] dark:text-white"
                    />
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => {
                        void persistAll()
                        setEditingAccount(false)
                      }}
                      className="ns-press ns-disabled-btn inline-flex h-10 items-center rounded-full bg-[#07152A] px-4 text-xs font-semibold text-white hover:bg-[#0B3D91] dark:bg-[#00A3D9] dark:font-bold dark:text-[#07152A]"
                    >
                      OK
                    </button>
                  </div>
                ) : (
                  <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-mono-tech break-words text-sm text-[#07152A] dark:text-white">
                        {paymentInfo.trim() || t.settings.notConfigured}
                      </p>
                      <p className="mt-0.5 text-[11px] font-normal text-[#475569] dark:text-[#94A3B8]">
                        {t.settings.accountHolderPrefix} {adminName || DEFAULT_ADMIN_NAME}
                      </p>
                    </div>
                    {paymentInfo.trim() && (
                      <button
                        type="button"
                        onClick={() => void handleCopyAccount()}
                        className="ns-press inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-[#07152A] px-3 text-xs font-semibold text-white hover:bg-[#0B3D91] dark:bg-[#00A3D9] dark:font-bold dark:text-[#07152A] dark:hover:bg-[#38BDF8]"
                      >
                        <FontAwesomeIcon
                          icon={copiedAccount ? faCheck : faCopy}
                          className={`h-3 w-3 ${
                            copiedAccount ? 'text-[#10B981] dark:text-[#07152A]' : ''
                          }`}
                          aria-hidden="true"
                        />
                        {copiedAccount ? t.settings.copiedAccount : t.settings.copyAccount}
                      </button>
                    )}
                  </div>
                )}
              </div>
            </section>
          </div>
        </div>
      </div>

      {/* Portaled Delete All Members Modal (z-[70]) */}
      {deleteAllModalOpen &&
        createPortal(
          <div
            className="ns-modal-backdrop fixed inset-0 z-[70] flex items-center justify-center bg-[#07152A]/85 p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-all-members-title"
            onClick={(e) => {
              if (e.target === e.currentTarget && !deletingAll) {
                setDeleteAllModalOpen(false)
                setDeleteAllConfirmText('')
              }
            }}
          >
            <div
              ref={deleteAllDialogRef}
              className="ns-card ns-modal-panel w-full max-w-md rounded-[24px] p-5 shadow-2xl sm:p-6"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5 text-[#B91C1C] dark:text-[#FCA5A5]">
                  <FontAwesomeIcon
                    icon={faTriangleExclamation}
                    className="h-5 w-5 shrink-0"
                    aria-hidden="true"
                  />
                  <h3 id="delete-all-members-title" className="font-display text-2xl font-extrabold">
                    {t.members.deleteAllModalTitle}
                  </h3>
                </div>
                <button
                  type="button"
                  disabled={deletingAll}
                  onClick={() => {
                    setDeleteAllModalOpen(false)
                    setDeleteAllConfirmText('')
                  }}
                  aria-label={isEn ? 'Close dialog' : 'Tutup dialog'}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#EEF6FF] text-[#475569] hover:text-[#07152A] dark:bg-[#0A1A30] dark:text-[#94A3B8]"
                >
                  <FontAwesomeIcon icon={faXmark} className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <p className="mt-2.5 text-sm leading-relaxed font-normal text-[#475569] dark:text-[#CBD5E1]">
                {t.members.deleteAllModalDesc} ({counts.members})
              </p>

              <div className="mt-4">
                <label
                  htmlFor="confirm-delete-all-input"
                  className="block text-xs font-medium text-[#07152A] dark:text-white"
                >
                  {t.members.typeDeletePrompt}
                </label>
                <input
                  id="confirm-delete-all-input"
                  type="text"
                  value={deleteAllConfirmText}
                  placeholder={deleteMembersKeyword}
                  onChange={(e) => setDeleteAllConfirmText(e.target.value)}
                  className="ns-well mt-1.5 h-11 w-full rounded-xl px-3.5 text-sm font-semibold uppercase text-[#07152A] dark:text-white"
                />
              </div>

              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  disabled={deletingAll}
                  onClick={() => {
                    setDeleteAllModalOpen(false)
                    setDeleteAllConfirmText('')
                  }}
                  className="ns-press inline-flex h-11 items-center rounded-full border border-[#07152A]/12 bg-white px-5 text-xs font-medium text-[#07152A] hover:bg-[#EEF6FF] dark:border-[#85CED1]/16 dark:bg-[#0A1A30] dark:text-white"
                >
                  {t.header.cancel}
                </button>
                <button
                  type="button"
                  disabled={
                    deletingAll || deleteAllConfirmText.trim().toUpperCase() !== deleteMembersKeyword
                  }
                  onClick={() => void handleConfirmDeleteAllMembers()}
                  className="ns-press ns-disabled-btn inline-flex h-11 items-center gap-1.5 rounded-full bg-[#DC2626] px-5 text-xs font-semibold text-white hover:bg-[#B91C1C]"
                >
                  <FontAwesomeIcon icon={faTrash} className="h-3.5 w-3.5" aria-hidden="true" />
                  {deletingAll ? '...' : t.members.confirmDeleteAll}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}

      {/* Portaled Factory Reset Modal (z-[70]) */}
      {resetModalOpen &&
        createPortal(
          <div
            className="ns-modal-backdrop fixed inset-0 z-[70] flex items-center justify-center bg-[#07152A]/85 p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="factory-reset-title"
            onClick={(e) => {
              if (e.target === e.currentTarget && !resetting) {
                setResetModalOpen(false)
                setResetAckChecked(false)
                setResetConfirmText('')
              }
            }}
          >
            <div
              ref={resetDialogRef}
              className="ns-card ns-modal-panel w-full max-w-lg rounded-[24px] p-5 shadow-2xl sm:p-6"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5 text-[#B91C1C] dark:text-[#FCA5A5]">
                  <FontAwesomeIcon
                    icon={faTriangleExclamation}
                    className="h-5 w-5 shrink-0"
                    aria-hidden="true"
                  />
                  <h3 id="factory-reset-title" className="font-display text-2xl font-extrabold">
                    {t.settings.resetModalTitle}
                  </h3>
                </div>
                <button
                  type="button"
                  disabled={resetting}
                  onClick={() => {
                    setResetModalOpen(false)
                    setResetAckChecked(false)
                    setResetConfirmText('')
                  }}
                  aria-label={isEn ? 'Close reset dialog' : 'Tutup dialog reset total'}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#EEF6FF] text-[#475569] dark:bg-[#0A1A30] dark:text-[#94A3B8]"
                >
                  <FontAwesomeIcon icon={faXmark} className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <div className="ns-alert-danger mt-3 rounded-2xl p-3.5 text-xs leading-relaxed font-normal text-[#B91C1C] dark:text-[#FCA5A5]">
                <strong className="font-semibold">
                  {counts.members} {t.settings.countMembers}
                </strong>
                ,{' '}
                <strong className="font-semibold">
                  {counts.periods} {t.settings.countPeriods}
                </strong>
                ,{' '}
                <strong className="font-semibold">
                  {counts.payments} {t.settings.countBills}
                </strong>
                ,{' '}
                <strong className="font-semibold">
                  {counts.cashLedger} {t.settings.countCash}
                </strong>{' '}
                {isEn ? 'will be permanently deleted.' : 'akan dihapus permanen.'}
              </div>

              <div className="ns-well mt-3.5 flex flex-wrap items-center justify-between gap-2 rounded-2xl p-3">
                <span className="text-xs font-normal text-[#475569] dark:text-[#CBD5E1]">
                  {t.settings.resetBackupHint}
                </span>
                <button
                  type="button"
                  onClick={() => void handleExportBackup()}
                  className="ns-press inline-flex h-9 items-center gap-1.5 rounded-full bg-[#E6ECFB] px-3.5 text-xs font-semibold text-[#0B3D91] dark:bg-[#122846] dark:text-[#00A3D9]"
                >
                  <FontAwesomeIcon icon={faDownload} className="h-3.5 w-3.5" aria-hidden="true" />
                  {t.settings.backupBtn}
                </button>
              </div>

              <div className="mt-3.5 space-y-3">
                <label className="flex min-h-11 items-start gap-2.5 text-xs font-normal text-[#07152A] dark:text-white">
                  <input
                    type="checkbox"
                    checked={resetAckChecked}
                    onChange={(e) => setResetAckChecked(e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 accent-[#DC2626]"
                  />
                  <span>{t.settings.resetAckLabel}</span>
                </label>

                <div>
                  <label
                    htmlFor="factory-reset-confirm-input"
                    className="block text-xs font-medium text-[#07152A] dark:text-white"
                  >
                    {t.settings.resetPromptPrefix}{' '}
                    <strong className="font-semibold">{factoryResetKeyword}</strong>{' '}
                    {t.settings.resetPromptSuffix}
                  </label>
                  <input
                    id="factory-reset-confirm-input"
                    type="text"
                    value={resetConfirmText}
                    placeholder={factoryResetKeyword}
                    onChange={(e) => setResetConfirmText(e.target.value)}
                    className="ns-well mt-1.5 h-11 w-full rounded-xl px-3.5 text-sm font-semibold uppercase text-[#07152A] dark:text-white"
                  />
                </div>
              </div>

              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  disabled={resetting}
                  onClick={() => {
                    setResetModalOpen(false)
                    setResetAckChecked(false)
                    setResetConfirmText('')
                  }}
                  className="ns-press inline-flex h-11 items-center rounded-full border border-[#07152A]/12 bg-white px-5 text-xs font-medium text-[#07152A] dark:border-[#85CED1]/16 dark:bg-[#0A1A30] dark:text-white"
                >
                  {t.header.cancel}
                </button>
                <button
                  type="button"
                  disabled={
                    resetting ||
                    !resetAckChecked ||
                    resetConfirmText.trim().toUpperCase() !== factoryResetKeyword
                  }
                  onClick={() => void handleConfirmFactoryReset()}
                  className="ns-press ns-disabled-btn inline-flex h-11 items-center gap-1.5 rounded-full bg-[#DC2626] px-5 text-xs font-semibold text-white hover:bg-[#B91C1C]"
                >
                  <FontAwesomeIcon icon={faTrash} className="h-3.5 w-3.5" aria-hidden="true" />
                  {resetting ? t.settings.resettingBtn : t.settings.resetNowBtn}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}
