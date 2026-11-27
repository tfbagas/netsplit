import {
  AlertTriangle,
  Camera,
  Check,
  Copy,
  Download,
  Keyboard,
  Maximize2,
  Minus,
  Play,
  Plus,
  QrCode,
  RotateCcw,
  Trash2,
  Upload,
  User,
  X,
} from 'lucide-react'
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

  // Delete All Members confirmation modal
  const [deleteAllModalOpen, setDeleteAllModalOpen] = useState(false)
  const [deleteAllConfirmText, setDeleteAllConfirmText] = useState('')
  const [deletingAll, setDeletingAll] = useState(false)

  // Factory Reset confirmation modal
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
        isEn
          ? `Backup downloaded (${fileName}).`
          : `Backup berhasil diunduh (${fileName}).`,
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
      bulan: 'November 2026',
      nominal: '25.000',
      jatuhTempo: previewDueDate,
      rekening: paymentInfo.trim() || `(${t.settings.notConfigured})`,
    },
    language,
  )

  const currentRounding: RoundingStep = activePeriod?.roundingStep ?? 1000
  const roundingIndex = currentRounding === 0 ? 0 : currentRounding === 500 ? 1 : 2

  const switchTrackClass = (checked: boolean) =>
    `relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
      checked
        ? 'bg-[#0A21C0] dark:bg-[#2563EB] dark:ring-1 dark:ring-inset dark:ring-white/15'
        : 'bg-[#CBD5E1] dark:bg-[#334155]'
    }`

  return (
    <div className="space-y-4">
      {formError && (
        <div
          role="alert"
          className="ns-toast-in flex items-center justify-between gap-3 rounded-2xl border border-[#B23850]/30 bg-[#FDF2F4] px-4 py-3 text-xs font-bold text-[#9F2B42] dark:border-[#F4728A]/30 dark:bg-[#2B171D] dark:text-[#FDA4AF]"
        >
          <span>{formError}</span>
          <button
            type="button"
            onClick={() => setFormError('')}
            aria-label={isEn ? 'Dismiss message' : 'Tutup pesan'}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full hover:bg-black/5 dark:hover:bg-white/10"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* 4-CONTAINER CONSOLIDATED SETTINGS BENTO (2 Left, 2 Right) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* LEFT COLUMN */}
        <div className="space-y-5 lg:col-span-6">
          {/* CONTAINER 1: PROFIL & TAMPILAN */}
          <section className="ns-card rounded-[24px] p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 sm:flex-nowrap">
              <div className="flex min-w-0 items-center gap-3.5">
                {profilePhotoDataUrl ? (
                  <img
                    src={profilePhotoDataUrl}
                    alt={adminName || (isEn ? 'Manager' : 'Pengelola')}
                    width={56}
                    height={56}
                    className="h-14 w-14 shrink-0 rounded-full border border-[#141619]/10 object-cover dark:border-white/15"
                  />
                ) : (
                  <div
                    aria-hidden="true"
                    className="ns-well flex h-14 w-14 shrink-0 items-center justify-center rounded-full border border-dashed border-[#141619]/20 text-[#475569] dark:border-white/20 dark:text-[#B3B4BD]"
                  >
                    <User className="h-5 w-5" />
                  </div>
                )}

                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-extrabold text-[#141619] dark:text-white">
                      {t.settings.profileTitle}
                    </h2>
                    {autoSavedPulse && (
                      <span className="ns-toast-in inline-flex items-center gap-1 rounded-md bg-[#ECFDF5] px-2 py-0.5 text-[10.5px] font-bold text-[#047857] dark:bg-[#132A22] dark:text-[#34D399]">
                        <Check className="h-3 w-3" aria-hidden="true" />
                        {t.settings.autoSaved}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs font-medium text-[#475569] dark:text-[#B3B4BD]">
                    {t.settings.profileSub}
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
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
                  className="ns-press inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full bg-[#141619] px-4 text-xs font-bold whitespace-nowrap text-white hover:bg-[#232730] sm:min-h-10 dark:bg-white dark:text-[#141619]"
                >
                  <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                  {photoBusy ? '...' : t.settings.changePhoto}
                </label>

                {profilePhotoDataUrl && (
                  <button
                    type="button"
                    disabled={photoBusy}
                    onClick={() => void handleRemoveProfilePhoto()}
                    className="ns-press inline-flex min-h-11 items-center rounded-full border border-[#141619]/12 bg-white px-3.5 text-xs font-bold text-[#475569] hover:text-[#B23850] sm:min-h-10 dark:border-white/15 dark:bg-[#141619] dark:text-[#B3B4BD]"
                  >
                    {t.settings.removePhoto}
                  </button>
                )}
              </div>
            </div>

            <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
              <label
                htmlFor="settings-greeting-name"
                className="shrink-0 text-xs font-bold text-[#475569] sm:w-28 dark:text-[#B3B4BD]"
              >
                {t.settings.greetingNameLabel}
              </label>
              <input
                id="settings-greeting-name"
                type="text"
                value={adminName}
                placeholder="Bagas"
                onChange={(e) => setAdminName(e.target.value)}
                onBlur={() => void persistAll()}
                className="ns-well min-h-11 flex-1 rounded-xl px-3.5 text-sm font-bold text-[#141619] dark:text-white"
              />
            </div>

            {/* Hairline Divider: Appearance & Language */}
            <div className="mt-5 space-y-3.5 border-t border-[#141619]/[0.07] pt-5 dark:border-white/[0.08]">
              <h3 className="text-[11px] font-bold tracking-[0.06em] text-[#475569] uppercase dark:text-[#94A3B8]">
                {t.settings.appearanceTitle}
              </h3>

              {/* Language Switch */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs font-bold text-[#141619] dark:text-white">
                  {t.settings.appLanguage}
                </p>
                <div className="ns-well relative grid grid-cols-2 rounded-full p-1">
                  <span
                    aria-hidden="true"
                    className="ns-spring-pill pointer-events-none absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-full bg-[#141619] dark:bg-white"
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
                      className={`relative z-10 min-h-9 rounded-full px-3.5 text-xs font-bold transition-colors sm:min-h-8 ${
                        language === opt.code
                          ? 'text-white dark:text-[#141619]'
                          : 'text-[#475569] hover:text-[#141619] dark:text-[#B3B4BD] dark:hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Dark Mode Toggle */}
              <div className="flex items-center justify-between gap-3 border-t border-[#141619]/[0.06] pt-3 dark:border-white/[0.07]">
                <p className="text-xs font-bold text-[#141619] dark:text-white">
                  {t.settings.darkModeLabel}
                </p>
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
                      className={`inline-block h-5 w-5 rounded-full bg-white shadow-xs transition-transform duration-200 ${
                        theme === 'dark' ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </span>
                </button>
              </div>

              {/* Startup Intro Toggle + Replay Button */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#141619]/[0.06] pt-3 dark:border-white/[0.07]">
                <p className="text-xs font-bold text-[#141619] dark:text-white">
                  {t.settings.introToggleLabel}
                </p>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={onReplayIntro}
                    className="ns-press inline-flex min-h-10 items-center gap-1.5 rounded-full bg-[#EEF2FF] px-3.5 text-[11.5px] font-bold text-[#0A21C0] hover:bg-[#E0E7FF] sm:min-h-9 dark:bg-[#1E2952] dark:text-[#93C5FD]"
                  >
                    <Play className="h-3 w-3" aria-hidden="true" />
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
                        className={`inline-block h-5 w-5 rounded-full bg-white shadow-xs transition-transform duration-200 ${
                          introEnabled ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* CONTAINER 2: ATURAN TAGIHAN & TEMPLATE WHATSAPP */}
          <section className="ns-card rounded-[24px] p-5 sm:p-6">
            <h2 className="text-base font-extrabold text-[#141619] dark:text-white">
              {t.settings.billingRulesTitle}
            </h2>

            <div className="mt-4 space-y-3.5">
              {/* Toggle Due Reminder */}
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs font-bold text-[#141619] dark:text-white">
                  {t.settings.dueReminderLabel}
                </p>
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
                      className={`inline-block h-5 w-5 rounded-full bg-white shadow-xs transition-transform duration-200 ${
                        dueReminderEnabled ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </span>
                </button>
              </div>

              {/* Stepper Default Due Day */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#141619]/[0.06] pt-3 dark:border-white/[0.07]">
                <p className="text-xs font-bold text-[#141619] dark:text-white">
                  {t.settings.defaultDueLabel}
                </p>

                <div className="inline-flex items-center gap-1 rounded-full bg-[#EEF2FF] p-1 dark:bg-[#1E2952]">
                  <button
                    type="button"
                    aria-label={isEn ? 'Decrease default due day' : 'Kurangi tanggal jatuh tempo'}
                    onClick={() => {
                      const next = Math.max(1, defaultDueDay - 1)
                      setDefaultDueDay(next)
                      void persistAll({ defaultDueDay: next })
                    }}
                    className="ns-press inline-flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#0A21C0] shadow-2xs hover:bg-[#F4F5F7] sm:h-8 sm:w-8 dark:bg-[#141619] dark:text-[#93C5FD]"
                  >
                    <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <span className="px-3 text-xs font-extrabold tabular-nums text-[#0A21C0] dark:text-[#93C5FD]">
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
                    className="ns-press inline-flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#0A21C0] shadow-2xs hover:bg-[#F4F5F7] sm:h-8 sm:w-8 dark:bg-[#141619] dark:text-[#93C5FD]"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Rounding Step */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#141619]/[0.06] pt-3 dark:border-white/[0.07]">
                <p className="text-xs font-bold text-[#141619] dark:text-white">
                  {t.settings.roundingLabel}
                </p>
                <div className="ns-well relative grid grid-cols-3 rounded-full p-1">
                  <span
                    aria-hidden="true"
                    className="ns-spring-pill pointer-events-none absolute top-1 bottom-1 left-1 w-[calc((100%-8px)/3)] rounded-full bg-[#141619] dark:bg-white"
                    style={{ transform: `translate3d(${roundingIndex * 100}%, 0, 0)` }}
                  />
                  {([0, 500, 1000] as RoundingStep[]).map((step) => (
                    <button
                      key={step}
                      type="button"
                      aria-pressed={currentRounding === step}
                      onClick={() => void onUpdateRoundingStep(step)}
                      className={`relative z-10 min-h-9 rounded-full px-3 text-xs font-bold tabular-nums transition-colors sm:min-h-8 ${
                        currentRounding === step
                          ? 'text-white dark:text-[#141619]'
                          : 'text-[#475569] hover:text-[#141619] dark:text-[#B3B4BD] dark:hover:text-white'
                      }`}
                    >
                      {step === 0
                        ? isEn
                          ? 'None'
                          : 'Tanpa'
                        : `Rp ${formatNumberId(step)}`}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Hairline Divider: Template Pesan WhatsApp */}
            <div className="mt-5 border-t border-[#141619]/[0.07] pt-5 dark:border-white/[0.08]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-extrabold text-[#141619] dark:text-white">
                  {t.settings.waTemplateTitle}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setWaTemplate(DEFAULT_WA_TEMPLATE)
                    void persistAll({ waTemplate: DEFAULT_WA_TEMPLATE })
                  }}
                  className="ns-press inline-flex min-h-9 items-center gap-1 rounded-full px-2.5 text-[11px] font-bold text-[#0A21C0] hover:bg-[#EEF2FF] dark:text-[#60A5FA] dark:hover:bg-[#1E2952]"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  {t.settings.resetTemplate}
                </button>
              </div>

              <div className="mt-3 flex flex-wrap gap-1.5">
                {TEMPLATE_VARS.map((token) => (
                  <button
                    key={token}
                    type="button"
                    onClick={() => insertVariable(token)}
                    className="ns-press font-mono-tech inline-flex min-h-8 items-center rounded-md bg-[#EEF2FF] px-2.5 py-1 text-[11px] text-[#0A21C0] hover:bg-[#E0E7FF] dark:bg-[#1E2952] dark:text-[#93C5FD]"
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
                className="ns-well mt-3 w-full rounded-xl p-3.5 text-xs leading-relaxed font-medium text-[#141619] dark:text-white"
              />

              <div className="mt-3 rounded-xl border border-[#10B981]/25 bg-[#ECFDF5] p-3.5 dark:border-[#34D399]/25 dark:bg-[#132A22]">
                <p className="text-[10px] font-extrabold tracking-[0.06em] text-[#047857] uppercase dark:text-[#34D399]">
                  {t.settings.waPreviewLabel}
                </p>
                <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed font-medium text-[#065F46] dark:text-[#A7F3D0]">
                  {previewMessage}
                </p>
              </div>
            </div>
          </section>
        </div>

        {/* RIGHT COLUMN */}
        <div className="space-y-5 lg:col-span-6">
          {/* CONTAINER 3: REKENING & QRIS (STACKED FOLDER WITH HOVER LIFT + VIEWFINDER BRACKETS) */}
          <section className="ns-card rounded-[24px] p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-extrabold text-[#141619] dark:text-white">
                {t.settings.paymentCardTitle}
              </h2>
              <button
                type="button"
                onClick={() => {
                  if (editingAccount) {
                    void persistAll()
                  }
                  setEditingAccount((v) => !v)
                }}
                className="ns-press inline-flex min-h-9 items-center rounded-full px-3 text-xs font-bold text-[#0A21C0] hover:bg-[#EEF2FF] dark:text-[#60A5FA] dark:hover:bg-[#1E2952]"
              >
                {editingAccount ? t.settings.doneEditAccount : t.settings.editAccount}
              </button>
            </div>

            {editingAccount && (
              <div className="ns-modal-panel mt-3 flex gap-2">
                <label htmlFor="settings-payment-account" className="sr-only">
                  {t.settings.paymentCardTitle}
                </label>
                <input
                  id="settings-payment-account"
                  type="text"
                  value={paymentInfo}
                  placeholder={
                    isEn
                      ? 'e.g. BCA 4090 5128 80 a.n. Bagaskoro / DANA 0857...'
                      : 'Contoh: BCA 4090 5128 80 a.n. Bagaskoro / DANA 0857...'
                  }
                  onChange={(e) => setPaymentInfo(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      void persistAll()
                      setEditingAccount(false)
                    }
                  }}
                  className="ns-well min-h-11 flex-1 rounded-xl px-3.5 text-xs font-semibold text-[#141619] dark:text-white"
                />
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    void persistAll()
                    setEditingAccount(false)
                  }}
                  className="ns-press ns-disabled-btn inline-flex min-h-11 items-center rounded-full bg-[#141619] px-4 text-xs font-bold text-white dark:bg-white dark:text-[#141619]"
                >
                  OK
                </button>
              </div>
            )}

            {/* Stacked Folder Visual with subtle mechanical hover lift */}
            <div className="group/folder mt-4">
              <div className="ns-folder-tab-1 mx-4 rounded-t-2xl border border-[#10B981]/20 bg-[#ECFDF5] px-4 py-2 text-[11px] font-bold text-[#047857] dark:border-[#34D399]/20 dark:bg-[#132A22] dark:text-[#34D399]">
                E-WALLET / QRIS • {adminName || (isEn ? 'Manager' : 'Pengelola')}
              </div>
              <div className="ns-folder-tab-2 mx-2 -mt-1 rounded-t-2xl border border-[#0A21C0]/15 bg-[#EEF2FF] px-4 py-2 text-[11px] font-bold text-[#0A21C0] dark:border-[#60A5FA]/20 dark:bg-[#1E2952] dark:text-[#93C5FD]">
                {paymentInfo.trim() || t.settings.accountEmptyTab}
              </div>

              {/* Front Cobalt-Navy Folder Card */}
              <div className="ns-hero-gradient relative -mt-1 flex flex-col justify-between gap-4 rounded-[22px] p-5 text-white shadow-lg sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-bold tracking-[0.08em] text-white/75 uppercase">
                    {t.settings.paymentCardOverline}
                  </p>
                  <p className="font-mono-tech mt-2 break-words text-lg leading-snug text-white sm:text-xl">
                    {paymentInfo.trim() || t.settings.notConfigured}
                  </p>
                  <p className="mt-1 text-xs font-medium text-white/80">
                    {t.settings.accountHolderPrefix} {adminName || DEFAULT_ADMIN_NAME}
                  </p>

                  {/* Single Clean Action Row */}
                  <div className="mt-5 flex flex-wrap items-center gap-2">
                    {paymentInfo.trim() && (
                      <button
                        type="button"
                        onClick={() => void handleCopyAccount()}
                        className="ns-press inline-flex min-h-10 items-center gap-1.5 rounded-full bg-white px-3.5 text-[11.5px] font-bold text-[#141619] hover:bg-[#EEF2FF]"
                      >
                        {copiedAccount ? (
                          <Check className="h-3.5 w-3.5 text-[#047857]" aria-hidden="true" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        {copiedAccount ? t.settings.copiedAccount : t.settings.copyAccount}
                      </button>
                    )}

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
                      className="ns-press inline-flex min-h-10 items-center gap-1.5 rounded-full border border-white/25 bg-white/15 px-3.5 text-[11.5px] font-bold text-white hover:bg-white/25"
                    >
                      <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                      {qrisBusy ? '...' : t.settings.uploadQris}
                    </label>
                    {qrisImageDataUrl && (
                      <button
                        type="button"
                        disabled={qrisBusy}
                        onClick={() => void handleRemoveQrisImage()}
                        aria-label={t.settings.removeQris}
                        title={t.settings.removeQris}
                        className="ns-press inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/25 text-white/90 hover:bg-white/15 hover:text-white"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Inner White QRIS Preview Card with 10x10px Viewfinder Corner Brackets */}
                <div className="relative flex w-full shrink-0 flex-col items-center rounded-2xl bg-white p-3 text-[#141619] shadow-md sm:w-36">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute top-2 left-2 h-2.5 w-2.5 rounded-tl-[2px] border-t-2 border-l-2 border-[#0A21C0]/40"
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute top-2 right-2 h-2.5 w-2.5 rounded-tr-[2px] border-t-2 border-r-2 border-[#0A21C0]/40"
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute bottom-2 left-2 h-2.5 w-2.5 rounded-bl-[2px] border-b-2 border-l-2 border-[#0A21C0]/40"
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute right-2 bottom-2 h-2.5 w-2.5 rounded-br-[2px] border-r-2 border-b-2 border-[#0A21C0]/40"
                  />

                  <span className="text-[9.5px] font-extrabold tracking-wide text-[#475569] uppercase">
                    QRIS • NetSplit
                  </span>
                  {qrisImageDataUrl ? (
                    <>
                      <img
                        src={qrisImageDataUrl}
                        alt={isEn ? 'WiFi payment QRIS preview' : 'Pratinjau QRIS pembayaran WiFi'}
                        width={96}
                        height={96}
                        className="mt-2 h-24 w-24 rounded-lg object-contain"
                      />
                      <button
                        type="button"
                        onClick={onOpenQrisLightbox}
                        className="ns-press mt-2.5 inline-flex min-h-9 w-full items-center justify-center gap-1 rounded-full bg-[#141619] px-3 text-[11px] font-bold text-white hover:bg-[#232730]"
                      >
                        <Maximize2 className="h-3 w-3" aria-hidden="true" />
                        {t.settings.enlargeQris}
                      </button>
                    </>
                  ) : (
                    <div className="flex flex-col items-center py-4 text-center">
                      <QrCode className="h-10 w-10 text-[#64748B]" aria-hidden="true" />
                      <p className="mt-1.5 text-[10px] font-semibold text-[#475569]">
                        {t.settings.noQrisHint}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* CONTAINER 4: DATA, RESET ZONE & TENTANG */}
          <section className="ns-card rounded-[24px] p-5 sm:p-6">
            {/* Backup & Restore */}
            <div>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-base font-extrabold text-[#141619] dark:text-white">
                  {t.settings.backupTitle}
                </h2>
                <p className="text-[11.5px] font-semibold tabular-nums text-[#475569] dark:text-[#B3B4BD]">
                  {counts.members} {t.settings.countMembers} • {counts.periods}{' '}
                  {t.settings.countPeriods} • {counts.payments} {t.settings.countBills} •{' '}
                  {counts.cashLedger} {t.settings.countCash}
                </p>
              </div>

              <div className="mt-3.5 grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => void handleExportBackup()}
                  className="ns-press inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-[#141619] px-4 text-xs font-bold text-white hover:bg-[#232730] dark:bg-white dark:text-[#141619]"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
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
                  className="ns-press ns-well inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-4 text-xs font-bold text-[#141619] hover:bg-[#E2E5EC] dark:text-white dark:hover:bg-[#272B36]"
                >
                  <Upload className="h-4 w-4" aria-hidden="true" />
                  {t.settings.restoreBtn}
                </label>
              </div>

              {pendingRestoreJson && (
                <div className="ns-modal-panel mt-3.5 rounded-2xl border border-[#F59E0B]/35 bg-[#FFFBEB] p-4 dark:border-[#FBBF24]/30 dark:bg-[#262013]">
                  <p className="text-xs font-extrabold text-[#92400E] dark:text-[#FCD34D]">
                    {isEn
                      ? `Restore backup from "${pendingRestoreJson.fileName}"?`
                      : `Pulihkan backup dari "${pendingRestoreJson.fileName}"?`}
                  </p>
                  <p className="mt-1 text-[11px] font-medium text-[#92400E]/90 dark:text-[#FDE68A]">
                    {isEn
                      ? 'All current data will be replaced with the contents of this backup file.'
                      : 'Seluruh data saat ini akan diganti dengan isi file backup tersebut.'}
                  </p>
                  <div className="mt-3 flex gap-2">
                    <button
                      type="button"
                      disabled={restoring}
                      onClick={() => void confirmRestore()}
                      className="ns-press ns-disabled-btn inline-flex min-h-10 items-center rounded-full bg-[#141619] px-4 text-xs font-bold text-white"
                    >
                      {restoring ? '...' : isEn ? 'Yes, Restore' : 'Ya, Pulihkan'}
                    </button>
                    <button
                      type="button"
                      disabled={restoring}
                      onClick={() => setPendingRestoreJson(null)}
                      className="ns-press inline-flex min-h-10 items-center rounded-full border border-[#141619]/15 bg-white px-4 text-xs font-bold text-[#141619]"
                    >
                      {t.header.cancel}
                    </button>
                  </div>
                </div>
              )}

              {backupMessage && (
                <p
                  role="status"
                  className="mt-3 text-xs font-bold text-[#047857] dark:text-[#34D399]"
                >
                  {backupMessage}
                </p>
              )}
              {backupError && (
                <p role="alert" className="mt-3 text-xs font-bold text-[#B23850] dark:text-[#FDA4AF]">
                  {backupError}
                </p>
              )}
            </div>

            {/* Hairline Divider: Danger / Reset Zone (Both Destructive Sliders Safely Contained Here) */}
            <div className="mt-5 border-t border-[#141619]/[0.07] pt-5 dark:border-white/[0.08]">
              <div className="rounded-2xl border border-[#B23850]/20 bg-[#FDF2F4]/65 p-4 dark:border-[#F4728A]/20 dark:bg-[#2B171D]/45">
                <h3 className="text-sm font-extrabold text-[#9F2B42] dark:text-[#FDA4AF]">
                  {t.settings.dangerTitle}
                </h3>
                <p className="mt-0.5 text-xs font-medium text-[#9F2B42]/85 dark:text-[#FECDD3]/85">
                  {t.settings.dangerSub}
                </p>

                <div className="mt-3.5 space-y-2.5">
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
            </div>

            {/* Hairline Divider: About NetSplit & Desktop Keyboard Shortcuts */}
            <div className="mt-5 border-t border-[#141619]/[0.07] pt-5 dark:border-white/[0.08]">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="ns-hero-gradient flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white shadow-sm">
                    <NetSplitLogo className="h-5 w-5" strokeWidth={2.3} />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-extrabold text-[#141619] dark:text-white">
                      NetSplit v1.0
                    </h3>
                    <p className="text-xs font-medium text-[#475569] dark:text-[#B3B4BD]">
                      {t.settings.aboutSub}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-[#141619] dark:text-white">
                    Bagaskoro
                  </span>
                  <span className="font-mono-tech inline-flex items-center rounded-md bg-[#EEF2FF] px-2.5 py-0.5 text-[11px] text-[#0A21C0] dark:bg-[#1E2952] dark:text-[#93C5FD]">
                    @tfbagas
                  </span>
                </div>
              </div>

              <div className="mt-3.5 flex flex-wrap gap-1.5">
                <span className="ns-well rounded-md px-2.5 py-1 text-[11px] font-bold text-[#475569] dark:text-[#CBD5E1]">
                  Offline-First
                </span>
                <span className="rounded-md bg-[#EEF2FF] px-2.5 py-1 text-[11px] font-bold text-[#0A21C0] dark:bg-[#1E2952] dark:text-[#93C5FD]">
                  Windows .exe & Android .apk
                </span>
              </div>

              {/* Desktop Keyboard Shortcuts Reference */}
              <div className="mt-4 hidden border-t border-[#141619]/[0.06] pt-3.5 lg:block dark:border-white/[0.07]">
                <p className="flex items-center gap-1.5 text-[10px] font-bold tracking-[0.06em] text-[#475569] uppercase dark:text-[#B3B4BD]">
                  <Keyboard className="h-3.5 w-3.5" aria-hidden="true" />
                  {t.settings.shortcutsTitle}
                </p>
                <div className="mt-2 flex flex-wrap gap-2 text-[11px] font-semibold text-[#475569] dark:text-[#CBD5E1]">
                  <span className="ns-well inline-flex items-center gap-1.5 rounded-md px-2.5 py-1">
                    <kbd className="font-mono-tech text-[#141619] dark:text-white">/</kbd>
                    <span>{t.settings.shortcutSearch}</span>
                  </span>
                  <span className="ns-well inline-flex items-center gap-1.5 rounded-md px-2.5 py-1">
                    <kbd className="font-mono-tech text-[#141619] dark:text-white">[ ]</kbd>
                    <span>{t.settings.shortcutMonth}</span>
                  </span>
                  <span className="ns-well inline-flex items-center gap-1.5 rounded-md px-2.5 py-1">
                    <kbd className="font-mono-tech text-[#141619] dark:text-white">1-4</kbd>
                    <span>{t.settings.shortcutTabs}</span>
                  </span>
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>

      {/* Portaled Delete All Members Modal (z-[70]) */}
      {deleteAllModalOpen &&
        createPortal(
          <div
            className="ns-modal-backdrop fixed inset-0 z-[70] flex items-center justify-center bg-[#141619]/70 p-4 backdrop-blur-xs"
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
              className="ns-card ns-modal-panel w-full max-w-md rounded-[26px] p-6 shadow-2xl"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5 text-[#B23850] dark:text-[#FDA4AF]">
                  <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
                  <h3 id="delete-all-members-title" className="text-base font-extrabold">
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
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#EFF1F5] text-[#475569] hover:text-[#141619] dark:bg-[#151821] dark:text-[#B3B4BD]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <p className="mt-2.5 text-sm leading-relaxed text-[#475569] dark:text-[#CBD5E1]">
                {t.members.deleteAllModalDesc} ({counts.members})
              </p>

              <div className="mt-4">
                <label
                  htmlFor="confirm-delete-all-input"
                  className="block text-xs font-bold text-[#141619] dark:text-white"
                >
                  {t.members.typeDeletePrompt}
                </label>
                <input
                  id="confirm-delete-all-input"
                  type="text"
                  value={deleteAllConfirmText}
                  placeholder={deleteMembersKeyword}
                  onChange={(e) => setDeleteAllConfirmText(e.target.value)}
                  className="ns-well mt-1.5 min-h-11 w-full rounded-xl px-3.5 text-sm font-bold uppercase text-[#141619] dark:text-white"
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
                  className="ns-press inline-flex min-h-11 items-center rounded-full border border-[#141619]/12 bg-white px-5 text-xs font-bold text-[#141619] hover:bg-[#F4F5F7] dark:border-white/15 dark:bg-[#141619] dark:text-white"
                >
                  {t.header.cancel}
                </button>
                <button
                  type="button"
                  disabled={
                    deletingAll || deleteAllConfirmText.trim().toUpperCase() !== deleteMembersKeyword
                  }
                  onClick={() => void handleConfirmDeleteAllMembers()}
                  className="ns-press ns-disabled-btn inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[#B23850] px-5 text-xs font-bold text-white hover:bg-[#992B41]"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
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
            className="ns-modal-backdrop fixed inset-0 z-[70] flex items-center justify-center bg-[#141619]/70 p-4 backdrop-blur-xs"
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
              className="ns-card ns-modal-panel w-full max-w-lg rounded-[26px] p-6 shadow-2xl"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5 text-[#B23850] dark:text-[#FDA4AF]">
                  <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
                  <h3 id="factory-reset-title" className="text-base font-extrabold">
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
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#EFF1F5] text-[#475569] dark:bg-[#151821] dark:text-[#B3B4BD]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <div className="mt-3 rounded-2xl border border-[#B23850]/25 bg-[#FDF2F4] p-3.5 text-xs leading-relaxed font-medium text-[#9F2B42] dark:border-[#F4728A]/25 dark:bg-[#2B171D] dark:text-[#FDA4AF]">
                <strong>
                  {counts.members} {t.settings.countMembers}
                </strong>
                ,{' '}
                <strong>
                  {counts.periods} {t.settings.countPeriods}
                </strong>
                ,{' '}
                <strong>
                  {counts.payments} {t.settings.countBills}
                </strong>
                ,{' '}
                <strong>
                  {counts.cashLedger} {t.settings.countCash}
                </strong>{' '}
                {isEn ? 'will be permanently deleted.' : 'akan dihapus permanen.'}
              </div>

              <div className="ns-well mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl p-3.5">
                <span className="text-xs font-medium text-[#475569] dark:text-[#CBD5E1]">
                  {t.settings.resetBackupHint}
                </span>
                <button
                  type="button"
                  onClick={() => void handleExportBackup()}
                  className="ns-press inline-flex min-h-10 items-center gap-1.5 rounded-full bg-[#EEF2FF] px-3.5 text-xs font-bold text-[#0A21C0] dark:bg-[#1E2952] dark:text-[#93C5FD]"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  {t.settings.backupBtn}
                </button>
              </div>

              <div className="mt-4 space-y-3">
                <label className="flex min-h-11 items-start gap-2.5 text-xs font-medium text-[#141619] dark:text-white">
                  <input
                    type="checkbox"
                    checked={resetAckChecked}
                    onChange={(e) => setResetAckChecked(e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 accent-[#B23850]"
                  />
                  <span>{t.settings.resetAckLabel}</span>
                </label>

                <div>
                  <label
                    htmlFor="factory-reset-confirm-input"
                    className="block text-xs font-bold text-[#141619] dark:text-white"
                  >
                    {t.settings.resetPromptPrefix} <strong>{factoryResetKeyword}</strong>{' '}
                    {t.settings.resetPromptSuffix}
                  </label>
                  <input
                    id="factory-reset-confirm-input"
                    type="text"
                    value={resetConfirmText}
                    placeholder={factoryResetKeyword}
                    onChange={(e) => setResetConfirmText(e.target.value)}
                    className="ns-well mt-1.5 min-h-11 w-full rounded-xl px-3.5 text-sm font-bold uppercase text-[#141619] dark:text-white"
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
                  className="ns-press inline-flex min-h-11 items-center rounded-full border border-[#141619]/12 bg-white px-5 text-xs font-bold text-[#141619] dark:border-white/15 dark:bg-[#141619] dark:text-white"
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
                  className="ns-press ns-disabled-btn inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[#B23850] px-5 text-xs font-bold text-white hover:bg-[#992B41]"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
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
