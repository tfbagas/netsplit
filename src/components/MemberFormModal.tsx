import { faCheck, faPlus, faTrash, faXmark } from '@fortawesome/free-solid-svg-icons'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useDialogFocus } from '../hooks/useDialogFocus'
import type { Translations } from '../i18n/translations'
import type { AppLanguage, DeviceItem, Member, MemberStatus } from '../types'
import { sanitizeDueDay } from '../utils/dueDate'
import { deriveNickname, generateId, normalizeWhatsapp } from '../utils/format'

interface MemberFormModalProps {
  initial: Member | null
  defaultDueDay: number
  language: AppLanguage
  t: Translations
  onClose: () => void
  onSave: (member: Member) => Promise<void>
  onDelete?: (memberId: string) => Promise<void>
}

export function MemberFormModal({
  initial,
  defaultDueDay,
  language,
  t,
  onClose,
  onSave,
  onDelete,
}: MemberFormModalProps) {
  const [fullName, setFullName] = useState(initial?.fullName ?? '')
  const [whatsapp, setWhatsapp] = useState(initial?.whatsapp ?? '')
  const [divisionOrRoom, setDivisionOrRoom] = useState(initial?.divisionOrRoom ?? '')
  const [customDueDayInput, setCustomDueDayInput] = useState(
    initial?.customDueDay ? String(initial.customDueDay) : '',
  )
  const [status, setStatus] = useState<MemberStatus>(initial?.status ?? 'active')
  const [devices, setDevices] = useState<DeviceItem[]>(initial?.devices ?? [])
  const [error, setError] = useState('')
  const [savedFeedback, setSavedFeedback] = useState('')
  const [saving, setSaving] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const dialogRef = useRef<HTMLDivElement | null>(null)
  const nameInputRef = useRef<HTMLInputElement | null>(null)

  useDialogFocus(true, dialogRef, { initialFocusRef: nameInputRef })

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving && !deleting) onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [saving, deleting, onClose])

  const statusOptions: {
    id: MemberStatus
    label: string
    subLabel: string
    dotClass: string
    activeTextClass: string
  }[] = [
    {
      id: 'active',
      label: t.members.active,
      subLabel: t.memberForm.statusActiveSub,
      dotClass: 'bg-[#059669] dark:bg-[#10B981]',
      activeTextClass: 'text-[#059669] dark:text-[#10B981]',
    },
    {
      id: 'leave',
      label: t.members.leave,
      subLabel: t.memberForm.statusLeaveSub,
      dotClass: 'bg-[#D97706] dark:bg-[#FBBF24]',
      activeTextClass: 'text-[#D97706] dark:text-[#FBBF24]',
    },
    {
      id: 'graduated',
      label: t.members.graduated,
      subLabel: t.memberForm.statusGraduatedSub,
      dotClass: 'bg-[#475569] dark:bg-[#94A3B8]',
      activeTextClass: 'text-[#07152A] dark:text-white',
    },
  ]

  const addDevice = () => {
    setDevices((prev) => [...prev, { label: '', macAddress: '' }])
  }

  const updateDevice = (index: number, patch: Partial<DeviceItem>) => {
    setDevices((prev) => prev.map((d, i) => (i === index ? { ...d, ...patch } : d)))
  }

  const removeDevice = (index: number) => {
    setDevices((prev) => prev.filter((_, i) => i !== index))
  }

  const resetForNextEntry = () => {
    setFullName('')
    setWhatsapp('')
    setDivisionOrRoom('')
    setCustomDueDayInput('')
    setStatus('active')
    setDevices([])
    setError('')
    window.setTimeout(() => nameInputRef.current?.focus(), 0)
  }

  const submitMember = async (keepOpen: boolean) => {
    if (!fullName.trim()) {
      setError(t.memberForm.errNameRequired)
      nameInputRef.current?.focus()
      return
    }

    const trimmedDue = customDueDayInput.trim()
    let parsedCustomDue: number | null = null
    if (trimmedDue !== '') {
      parsedCustomDue = sanitizeDueDay(trimmedDue)
      if (parsedCustomDue === null) {
        setError(t.memberForm.errDueRange)
        return
      }
    }

    setError('')
    setSavedFeedback('')
    setSaving(true)
    try {
      const cleanedDevices = devices
        .map((d) => ({
          label: d.label.trim(),
          macAddress: d.macAddress?.trim().toUpperCase() || undefined,
        }))
        .filter((d) => d.label !== '' || d.macAddress)

      const member: Member = {
        id: !keepOpen && initial ? initial.id : generateId(),
        fullName: fullName.trim(),
        nickname: deriveNickname(fullName),
        whatsapp: normalizeWhatsapp(whatsapp),
        divisionOrRoom: divisionOrRoom.trim(),
        customDueDay: parsedCustomDue,
        devices: cleanedDevices,
        status,
        updatedAt: Date.now(),
      }
      await onSave(member)

      if (keepOpen) {
        setSavedFeedback(`"${member.fullName}" ${t.memberForm.savedContinuePrefix}`)
        resetForNextEntry()
      } else {
        onClose()
      }
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteClick = async () => {
    if (!initial || !onDelete) return
    if (!confirmDelete) {
      setConfirmDelete(true)
      return
    }
    setDeleting(true)
    try {
      await onDelete(initial.id)
      onClose()
    } finally {
      setDeleting(false)
    }
  }

  const duePlaceholder = `${t.memberForm.customDuePlaceholderPrefix} ${defaultDueDay}`
  const dueHint = `${t.memberForm.customDueHintPrefix} ${defaultDueDay}).`

  return createPortal(
    <div
      className="ns-modal-backdrop fixed inset-0 z-[70] flex items-center justify-center bg-[#07152A]/85 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="member-form-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving && !deleting) onClose()
      }}
    >
      <div
        ref={dialogRef}
        className="ns-card ns-modal-panel flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-[28px] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[#07152A]/[0.07] px-6 py-4 dark:border-[#85CED1]/[0.10]">
          <h3
            id="member-form-title"
            className="font-display text-2xl font-extrabold text-[#07152A] dark:text-white"
          >
            {initial ? t.memberForm.editTitle : t.memberForm.addTitle}
          </h3>
          <button
            type="button"
            onClick={onClose}
            disabled={saving || deleting}
            aria-label={t.memberForm.closeAria}
            className="ns-press inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#EEF6FF] text-[#475569] hover:text-[#07152A] dark:bg-[#0A1A30] dark:text-[#94A3B8] dark:hover:text-white"
          >
            <FontAwesomeIcon icon={faXmark} className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault()
            void submitMember(false)
          }}
          className="flex-1 space-y-4 overflow-y-auto px-6 py-5"
        >
          {error && (
            <p
              role="alert"
              className="rounded-xl border border-[#B23850]/30 bg-[#FDF2F4] px-4 py-2.5 text-xs font-bold text-[#9F2B42] dark:border-[#F4728A]/30 dark:bg-[#2B171D] dark:text-[#FDA4AF]"
            >
              {error}
            </p>
          )}

          {savedFeedback && (
            <p
              role="status"
              className="flex items-center gap-1.5 rounded-xl border border-[#10B981]/30 bg-[#ECFDF5] px-4 py-2.5 text-xs font-bold text-[#047857] dark:border-[#34D399]/30 dark:bg-[#132A22] dark:text-[#34D399]"
            >
              <FontAwesomeIcon icon={faCheck} className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{savedFeedback}</span>
            </p>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label
                htmlFor="member-fullname"
                className="block text-xs font-bold text-[#0F172A] dark:text-white"
              >
                {t.memberForm.fullNameLabel}
              </label>
              <input
                ref={nameInputRef}
                id="member-fullname"
                type="text"
                required
                value={fullName}
                placeholder={t.memberForm.fullNamePlaceholder}
                onChange={(e) => setFullName(e.target.value)}
                className="ns-well mt-1.5 flex h-11 w-full items-center rounded-xl px-4 py-2.5 text-sm leading-normal font-semibold text-[#0F172A] placeholder:text-[#64748B] dark:text-white dark:placeholder:text-[#94A3B8]"
              />
            </div>

            <div>
              <label
                htmlFor="member-wa"
                className="block text-xs font-bold text-[#0F172A] dark:text-white"
              >
                {t.memberForm.waLabel}
              </label>
              <input
                id="member-wa"
                type="tel"
                value={whatsapp}
                placeholder={t.memberForm.waPlaceholder}
                onChange={(e) => setWhatsapp(e.target.value)}
                onBlur={(e) => setWhatsapp(normalizeWhatsapp(e.target.value))}
                className="ns-well mt-1.5 flex h-11 w-full items-center rounded-xl px-4 py-2.5 font-mono-tech text-sm leading-normal text-[#0F172A] placeholder:text-[#64748B] dark:text-white dark:placeholder:text-[#94A3B8]"
              />
            </div>

            <div>
              <label
                htmlFor="member-division"
                className="block text-xs font-bold text-[#0F172A] dark:text-white"
              >
                {t.memberForm.instLabel}
              </label>
              <input
                id="member-division"
                type="text"
                value={divisionOrRoom}
                placeholder={t.memberForm.instPlaceholder}
                onChange={(e) => setDivisionOrRoom(e.target.value)}
                className="ns-well mt-1.5 flex h-11 w-full items-center rounded-xl px-4 py-2.5 text-sm leading-normal font-medium text-[#0F172A] placeholder:text-[#64748B] dark:text-white dark:placeholder:text-[#94A3B8]"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="member-custom-due"
                className="block text-xs font-bold text-[#0F172A] dark:text-white"
              >
                {t.memberForm.customDueLabel}
              </label>
              <input
                id="member-custom-due"
                type="number"
                min={1}
                max={31}
                step={1}
                value={customDueDayInput}
                placeholder={duePlaceholder}
                onChange={(e) => setCustomDueDayInput(e.target.value)}
                className="ns-well mt-1.5 flex h-11 w-full items-center rounded-xl px-4 py-2.5 text-sm leading-normal font-bold tabular-nums text-[#0F172A] placeholder:text-[#64748B] dark:text-white dark:placeholder:text-[#94A3B8]"
              />
              <p className="mt-1 text-[11px] font-medium text-[#475569] dark:text-[#B3B4BD]">
                {dueHint}
              </p>
            </div>

            {/* 3-Button Segmented Control for Membership Status */}
            <div className="sm:col-span-2">
              <span
                id="member-status-label"
                className="block text-xs font-bold text-[#0F172A] dark:text-white"
              >
                {t.memberForm.statusLabel}
              </span>
              <div
                role="group"
                aria-labelledby="member-status-label"
                className="ns-well mt-1.5 grid grid-cols-1 gap-1.5 rounded-2xl p-1.5 sm:grid-cols-3"
              >
                {statusOptions.map((opt) => {
                  const isSelected = status === opt.id
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => setStatus(opt.id)}
                      className={`ns-press flex min-h-11 flex-col items-center justify-center rounded-xl px-3 py-2 text-center transition-all ${
                        isSelected
                          ? 'bg-white shadow-sm ring-1 ring-[#07152A]/10 dark:bg-[#173256] dark:ring-[#00A3D9]/25'
                          : 'hover:bg-white/60 dark:hover:bg-white/5'
                      }`}
                    >
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-extrabold ${
                          isSelected
                            ? opt.activeTextClass
                            : 'text-[#475569] dark:text-[#B3B4BD]'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`h-2 w-2 rounded-full ${
                            isSelected ? opt.dotClass : 'bg-[#CBD5E1] dark:bg-[#475569]'
                          }`}
                        />
                        <span>{opt.label}</span>
                      </span>
                      <span className="mt-0.5 text-[10.5px] font-medium text-[#475569] dark:text-[#94A3B8]">
                        {opt.subLabel}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          </div>

          {/* Flat Hairline Devices Section (Zero Card-ception) */}
          <div className="border-t border-[#0F172A]/[0.08] pt-4 dark:border-white/[0.08]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-extrabold text-[#0F172A] dark:text-white">
                {t.memberForm.devicesTitle}
              </h4>
              <button
                type="button"
                onClick={addDevice}
                className="ns-press inline-flex h-10 shrink-0 items-center justify-center gap-1 rounded-full bg-[#E6ECFB] px-3.5 text-xs font-bold text-[#0B3D91] hover:bg-[#D5E1FA] dark:bg-[#122846] dark:text-[#00A3D9]"
              >
                <FontAwesomeIcon icon={faPlus} className="h-3.5 w-3.5" aria-hidden="true" />
                {t.memberForm.addDeviceBtn}
              </button>
            </div>

            {devices.length === 0 ? (
              <p className="mt-2.5 text-xs font-medium text-[#475569] dark:text-[#94A3B8]">
                {t.memberForm.noDevicesEmpty}
              </p>
            ) : (
              <div className="mt-3 space-y-2.5">
                {devices.map((device, idx) => (
                  <div key={idx} className="grid grid-cols-1 items-center gap-2 sm:grid-cols-12">
                    <div className="sm:col-span-5">
                      <label className="sr-only" htmlFor={`dev-label-${idx}`}>
                        {language === 'en' ? `Device label ${idx + 1}` : `Label perangkat ${idx + 1}`}
                      </label>
                      <input
                        id={`dev-label-${idx}`}
                        type="text"
                        value={device.label}
                        placeholder={t.memberForm.deviceLabelPlaceholder}
                        onChange={(e) => updateDevice(idx, { label: e.target.value })}
                        className="ns-well flex h-11 w-full items-center rounded-xl px-4 py-2.5 text-xs leading-normal font-semibold text-[#0F172A] placeholder:text-[#64748B] dark:text-white dark:placeholder:text-[#94A3B8]"
                      />
                    </div>
                    <div className="sm:col-span-6">
                      <label className="sr-only" htmlFor={`dev-mac-${idx}`}>
                        {language === 'en'
                          ? `MAC Address device ${idx + 1}`
                          : `MAC Address perangkat ${idx + 1}`}
                      </label>
                      <input
                        id={`dev-mac-${idx}`}
                        type="text"
                        value={device.macAddress ?? ''}
                        placeholder={t.memberForm.deviceMacPlaceholder}
                        onChange={(e) => updateDevice(idx, { macAddress: e.target.value })}
                        className="ns-well flex h-11 w-full items-center rounded-xl px-4 py-2.5 font-mono-tech text-xs leading-normal text-[#0B3D91] uppercase placeholder:text-[#64748B] dark:text-[#00A3D9] dark:placeholder:text-[#94A3B8]"
                      />
                    </div>
                    <div className="flex justify-end sm:col-span-1">
                      <button
                        type="button"
                        onClick={() => removeDevice(idx)}
                        aria-label={`${t.memberForm.removeDeviceAria} ${idx + 1}`}
                        className="ns-press inline-flex h-11 w-11 items-center justify-center rounded-full text-[#475569] hover:bg-[#FDF2F4] hover:text-[#B23850] dark:text-[#94A3B8] dark:hover:bg-[#2B171D] dark:hover:text-[#FDA4AF]"
                      >
                        <FontAwesomeIcon icon={faTrash} className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-[#0F172A]/[0.06] pt-4 dark:border-white/[0.08]">
            <div>
              {initial && onDelete && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={saving || deleting}
                    onClick={() => void handleDeleteClick()}
                    className={`ns-press ns-disabled-btn inline-flex h-11 items-center gap-1.5 rounded-full px-4 text-xs font-bold transition-colors ${
                      confirmDelete
                        ? 'bg-[#B23850] text-white hover:bg-[#992B41]'
                        : 'border border-[#B23850]/30 bg-[#FDF2F4] text-[#9F2B42] hover:bg-[#FCE4E9] dark:border-[#F4728A]/30 dark:bg-[#2B171D] dark:text-[#FDA4AF]'
                    }`}
                  >
                    <FontAwesomeIcon icon={faTrash} className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {deleting
                        ? '...'
                        : confirmDelete
                          ? t.memberForm.deleteConfirmBtn
                          : t.memberForm.deleteBtn}
                    </span>
                  </button>
                  {confirmDelete && !deleting && (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="inline-flex h-11 items-center rounded-full px-3 text-xs font-semibold text-[#475569] hover:text-[#0F172A] dark:text-[#B3B4BD] dark:hover:text-white"
                    >
                      {t.header.cancel}
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={onClose}
                disabled={saving || deleting}
                className="ns-press inline-flex h-11 items-center justify-center rounded-full border border-[#07152A]/12 bg-white px-5 text-xs font-bold text-[#07152A] hover:bg-[#EEF6FF] dark:border-[#85CED1]/16 dark:bg-[#0A1A30] dark:text-white"
              >
                {t.memberForm.closeBtn}
              </button>
              {!initial && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void submitMember(true)}
                  className="ns-press ns-disabled-btn inline-flex h-11 items-center justify-center rounded-full bg-[#E6ECFB] px-5 text-xs font-bold text-[#0B3D91] hover:bg-[#D5E1FA] dark:bg-[#122846] dark:text-[#00A3D9]"
                >
                  {saving ? t.memberForm.savingBtn : t.memberForm.saveAndAddBtn}
                </button>
              )}
              <button
                type="submit"
                disabled={saving || deleting}
                className="ns-press ns-disabled-btn inline-flex h-11 items-center justify-center rounded-full bg-[#07152A] px-6 text-xs font-bold text-white hover:bg-[#0B3D91] dark:bg-[#00A3D9] dark:text-[#07152A] dark:hover:bg-[#38BDF8]"
              >
                {saving ? t.memberForm.savingBtn : t.memberForm.saveBtn}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  )
}
