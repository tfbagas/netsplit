import {
  faFileImport,
  faLaptop,
  faMagnifyingGlass,
  faPaperPlane,
  faPen,
  faPlus,
  faUserCheck,
  faUserPlus,
  faUsers,
  faXmark,
} from '@fortawesome/free-solid-svg-icons'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { useEffect, useMemo, useState } from 'react'
import type { Translations } from '../i18n/translations'
import type {
  AppLanguage,
  AppSettings,
  BillingPeriod,
  Member,
  MemberStatus,
  Payment,
} from '../types'
import { formatDueDateForPeriod, getEffectiveDueDay, sanitizeDueDay } from '../utils/dueDate'
import {
  buildWhatsAppUrl,
  formatNumberId,
  formatPeriodLabel,
  normalizeWhatsapp,
} from '../utils/format'
import { handleExternalLinkClick } from '../utils/nativeBridge'
import { MemberFormModal } from './MemberFormModal'

interface MembersViewProps {
  members: Member[]
  membersSummary?: string
  activePeriod: BillingPeriod | null
  activePayments: Payment[]
  settings: AppSettings
  language: AppLanguage
  t: Translations
  onSaveMember: (member: Member) => Promise<void>
  onQuickUpdateMember: (
    memberId: string,
    patch: Partial<Pick<Member, 'whatsapp' | 'customDueDay'>>,
  ) => Promise<void>
  onDeleteMember: (memberId: string) => Promise<void>
  onOpenImport: () => void
  onModalOpenChange?: (open: boolean) => void
}

function formatWaDisplay(wa: string): string {
  const digits = wa.replace(/\D/g, '')
  if (!digits) return ''
  const local = digits.startsWith('62') ? `0${digits.slice(2)}` : digits
  if (local.length >= 10) {
    return `${local.slice(0, 4)}-${local.slice(4, 8)}-${local.slice(8)}`
  }
  return local
}

export function MembersView({
  members,
  membersSummary,
  activePeriod,
  activePayments,
  settings,
  language,
  t,
  onSaveMember,
  onQuickUpdateMember,
  onDeleteMember,
  onOpenImport,
  onModalOpenChange,
}: MembersViewProps) {
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | MemberStatus>('all')
  const [editingMember, setEditingMember] = useState<Member | null>(null)
  const [isFormOpen, setIsFormOpen] = useState(false)

  const [editingDueId, setEditingDueId] = useState<string | null>(null)
  const [quickDueInput, setQuickDueInput] = useState('')
  const [editingWaId, setEditingWaId] = useState<string | null>(null)
  const [quickWaInput, setQuickWaInput] = useState('')

  useEffect(() => {
    onModalOpenChange?.(isFormOpen)
    return () => onModalOpenChange?.(false)
  }, [isFormOpen, onModalOpenChange])

  const paymentByMember = useMemo(
    () => new Map(activePayments.map((p) => [p.memberId, p])),
    [activePayments],
  )

  const counts = useMemo(
    () => ({
      all: members.length,
      active: members.filter((m) => m.status === 'active').length,
      leave: members.filter((m) => m.status === 'leave').length,
      graduated: members.filter((m) => m.status === 'graduated').length,
      devices: members.reduce((sum, m) => sum + m.devices.length, 0),
    }),
    [members],
  )

  const filteredMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return members
      .filter((m) => {
        if (statusFilter !== 'all' && m.status !== statusFilter) return false
        if (!q) return true
        const matchesBasic =
          m.fullName.toLowerCase().includes(q) ||
          m.nickname.toLowerCase().includes(q) ||
          m.divisionOrRoom.toLowerCase().includes(q) ||
          m.whatsapp.toLowerCase().includes(q)
        const matchesDevice = m.devices.some(
          (d) =>
            d.label.toLowerCase().includes(q) ||
            (d.macAddress ?? '').toLowerCase().includes(q),
        )
        return matchesBasic || matchesDevice
      })
      .sort((a, b) => a.fullName.localeCompare(b.fullName, 'id'))
  }, [members, searchQuery, statusFilter])

  const openAddModal = () => {
    setEditingMember(null)
    setIsFormOpen(true)
  }

  const openEditModal = (member: Member) => {
    setEditingMember(member)
    setIsFormOpen(true)
  }

  const saveQuickDue = async (memberId: string, clearToDefault = false) => {
    if (clearToDefault || quickDueInput.trim() === '') {
      await onQuickUpdateMember(memberId, { customDueDay: null })
      setEditingDueId(null)
      return
    }
    const parsed = sanitizeDueDay(quickDueInput)
    if (parsed === null) return
    await onQuickUpdateMember(memberId, { customDueDay: parsed })
    setEditingDueId(null)
  }

  const saveQuickWa = async (memberId: string) => {
    const normalized = normalizeWhatsapp(quickWaInput)
    if (!normalized) return
    await onQuickUpdateMember(memberId, { whatsapp: normalized })
    setEditingWaId(null)
    setQuickWaInput('')
  }

  const statusLabels: Record<MemberStatus, string> = {
    active: t.members.active,
    leave: t.members.leave,
    graduated: t.members.graduated,
  }

  return (
    <div className="space-y-3.5 pb-28 lg:space-y-4 lg:pb-10">
      {/* Top 3 Riviera Summary Cards: Total, Aktif, Perangkat */}
      <section
        aria-label={language === 'en' ? 'Member metrics overview' : 'Ringkasan metrik anggota'}
        className="grid grid-cols-3 gap-2 sm:gap-3"
      >
        <div className="ns-card-riviera flex flex-col justify-between rounded-[20px] p-3.5 sm:p-4">
          <div className="flex items-center justify-between gap-1.5">
            <span className="truncate text-[11px] font-medium text-[#0B3D91] sm:text-xs dark:text-[#00A3D9]">
              {t.members.statTotalMembers}
            </span>
            <span className="hidden h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-white/85 text-[#0B3D91] sm:inline-flex dark:bg-[#0E2038] dark:text-[#00A3D9]">
              <FontAwesomeIcon icon={faUsers} className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
          </div>
          <p className="font-display mt-2 text-2xl leading-none font-black tabular-nums text-[#07152A] sm:text-3xl dark:text-white">
            {counts.all}
          </p>
        </div>

        <div className="ns-card-riviera flex flex-col justify-between rounded-[20px] p-3.5 sm:p-4">
          <div className="flex items-center justify-between gap-1.5">
            <span className="truncate text-[11px] font-medium text-[#059669] sm:text-xs dark:text-[#10B981]">
              {t.members.active}
            </span>
            <span className="hidden h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-white/85 text-[#059669] sm:inline-flex dark:bg-[#0E2038] dark:text-[#10B981]">
              <FontAwesomeIcon icon={faUserCheck} className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
          </div>
          <p className="font-display mt-2 text-2xl leading-none font-black tabular-nums text-[#07152A] sm:text-3xl dark:text-white">
            {counts.active}
          </p>
        </div>

        <div className="ns-card-riviera flex flex-col justify-between rounded-[20px] p-3.5 sm:p-4">
          <div className="flex items-center justify-between gap-1.5">
            <span className="truncate text-[11px] font-medium text-[#1F6AA6] sm:text-xs dark:text-[#00A3D9]">
              {language === 'en' ? 'Devices' : 'Perangkat'}
            </span>
            <span className="hidden h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-white/85 text-[#1F6AA6] sm:inline-flex dark:bg-[#0E2038] dark:text-[#00A3D9]">
              <FontAwesomeIcon icon={faLaptop} className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
          </div>
          <p className="font-display mt-2 text-2xl leading-none font-black tabular-nums text-[#07152A] sm:text-3xl dark:text-white">
            {counts.devices}
          </p>
        </div>
      </section>

      {membersSummary && <span className="sr-only">{membersSummary}</span>}

      {/* Floating Search & Filter Toolbar Directly on Canvas */}
      <section className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex w-full items-center gap-2 sm:max-w-sm sm:flex-1">
          <div className="relative flex-1">
            <FontAwesomeIcon
              icon={faMagnifyingGlass}
              className="pointer-events-none absolute top-1/2 left-3.5 h-3.5 w-3.5 -translate-y-1/2 text-[#475569] dark:text-[#94A3B8]"
              aria-hidden="true"
            />
            <input
              data-ns-search="true"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.members.searchPlaceholder}
              aria-label={t.members.searchPlaceholder}
              className="h-10 w-full rounded-xl border border-[#07152A]/[0.08] bg-white pr-8 pl-9 text-xs font-normal text-[#07152A] placeholder:text-[#64748B] dark:border-[#85CED1]/[0.12] dark:bg-[#0E2038] dark:text-white dark:placeholder:text-[#94A3B8]"
            />
            {!searchQuery && (
              <kbd
                aria-hidden="true"
                className="font-mono-tech pointer-events-none absolute top-1/2 right-2.5 hidden -translate-y-1/2 rounded border border-[#07152A]/10 bg-[#F4F7FA] px-1.5 py-0.5 text-[10px] text-[#475569] sm:inline-flex dark:border-[#85CED1]/15 dark:bg-[#07152A] dark:text-[#94A3B8]"
              >
                /
              </kbd>
            )}
          </div>

          <button
            type="button"
            onClick={onOpenImport}
            className="ns-press inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border border-[#07152A]/10 bg-white px-3.5 text-xs font-medium text-[#07152A] sm:hidden dark:border-[#85CED1]/15 dark:bg-[#0E2038] dark:text-white"
          >
            <FontAwesomeIcon icon={faFileImport} className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.dashboard.quickImportShort}</span>
          </button>
        </div>

        <div
          className="ns-no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible sm:pb-0"
          role="group"
          aria-label={language === 'en' ? 'Member status filter' : 'Filter status anggota'}
        >
          {(
            [
              { id: 'all', label: t.members.filterAll, count: counts.all },
              { id: 'active', label: t.members.active, count: counts.active },
              { id: 'leave', label: t.members.leave, count: counts.leave },
              { id: 'graduated', label: t.members.graduated, count: counts.graduated },
            ] as const
          ).map((item) => {
            const selected = statusFilter === item.id
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={selected}
                onClick={() => setStatusFilter(item.id)}
                className={`ns-press inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs tabular-nums whitespace-nowrap transition-colors ${
                  selected
                    ? 'bg-[#07152A] font-semibold text-white dark:bg-[#00A3D9] dark:font-bold dark:text-[#07152A]'
                    : 'border border-[#07152A]/[0.07] bg-white font-medium text-[#475569] hover:text-[#07152A] dark:border-[#85CED1]/[0.10] dark:bg-[#0E2038] dark:text-[#94A3B8] dark:hover:text-white'
                }`}
              >
                <span>{item.label}</span>
                <span className="opacity-75">{item.count}</span>
              </button>
            )
          })}
        </div>
      </section>

      {/* Compact Member Cards Grid (100% Avatar-Free, Delete Inside Edit Modal) */}
      {members.length === 0 ? (
        <section className="ns-card rounded-[20px] px-5 py-12 text-center">
          <h2 className="font-display text-2xl font-extrabold text-[#07152A] dark:text-white">
            {t.members.emptyTitle}
          </h2>
          <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed font-normal text-[#475569] dark:text-[#94A3B8]">
            {t.members.emptyDesc}
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={openAddModal}
              className="ns-press inline-flex min-h-10 items-center gap-1.5 rounded-full bg-[#07152A] px-5 text-xs font-semibold text-white hover:bg-[#0B3D91] dark:bg-[#00A3D9] dark:font-bold dark:text-[#07152A] dark:hover:bg-[#38BDF8]"
            >
              <FontAwesomeIcon icon={faUserPlus} className="h-3.5 w-3.5" aria-hidden="true" />
              {t.dashboard.addManual}
            </button>
            <button
              type="button"
              onClick={onOpenImport}
              className="ns-press inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[#07152A]/12 bg-white px-5 text-xs font-medium text-[#07152A] hover:bg-[#EEF6FF] dark:border-[#85CED1]/16 dark:bg-[#0E2038] dark:text-white dark:hover:bg-[#122846]"
            >
              <FontAwesomeIcon icon={faFileImport} className="h-3.5 w-3.5" aria-hidden="true" />
              {t.dashboard.importFile}
            </button>
          </div>
        </section>
      ) : filteredMembers.length === 0 ? (
        <section className="ns-card rounded-[20px] px-5 py-10 text-center text-sm font-normal text-[#475569] dark:text-[#94A3B8]">
          {t.members.emptyFilter}
        </section>
      ) : (
        <section
          aria-label={language === 'en' ? 'Member cards list' : 'Daftar kartu anggota'}
          className="grid grid-cols-1 gap-2.5 md:grid-cols-2 2xl:grid-cols-3"
        >
          {filteredMembers.map((member) => {
            const effectiveDue = getEffectiveDueDay(member, settings.defaultDueDay)
            const payment = paymentByMember.get(member.id)
            const amountToBill = payment
              ? Math.max(0, payment.calculatedAmount - payment.paidAmount) ||
                payment.calculatedAmount
              : 0
            const periodLabel = activePeriod
              ? formatPeriodLabel(activePeriod.id, language)
              : language === 'en'
                ? 'This Month'
                : 'Bulan Ini'
            const dueDateText = activePeriod
              ? formatDueDateForPeriod(activePeriod.id, effectiveDue.day, language)
              : `${t.settings.dueDayPrefix} ${effectiveDue.day}`

            const waUrl = buildWhatsAppUrl(
              member.whatsapp,
              settings.waTemplate,
              {
                nama: member.nickname || member.fullName,
                bulan: periodLabel,
                nominal: formatNumberId(amountToBill),
                jatuhTempo: dueDateText,
                rekening: settings.paymentInfo,
              },
              language,
            )

            const institution = member.divisionOrRoom.trim()
            const isEditingWa = editingWaId === member.id
            const isEditingDue = editingDueId === member.id

            return (
              <article
                key={member.id}
                className="ns-card flex flex-col justify-between rounded-[20px] p-4"
              >
                <div>
                  {/* Darker Grotesque 800 Name (line-clamp-2) + Status Badge ONLY for Cuti / Selesai */}
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="min-w-0">
                      <h2 className="font-display line-clamp-2 text-[19px] leading-[1.08] font-extrabold text-[#07152A] dark:text-white">
                        {member.fullName}
                      </h2>
                      {institution && (
                        <p className="mt-0.5 truncate text-xs font-normal text-[#475569] dark:text-[#94A3B8]">
                          {institution}
                        </p>
                      )}
                    </div>

                    {member.status !== 'active' && (
                      <span
                        className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold ${
                          member.status === 'leave'
                            ? 'bg-[#D97706]/12 text-[#B45309] dark:bg-[#FBBF24]/15 dark:text-[#FBBF24]'
                            : 'bg-[#EEF6FF] text-[#475569] dark:bg-[#0A1A30] dark:text-[#94A3B8]'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`h-1.5 w-1.5 rounded-full ${
                            member.status === 'leave' ? 'bg-[#D97706] dark:bg-[#FBBF24]' : 'bg-[#64748B]'
                          }`}
                        />
                        {statusLabels[member.status]}
                      </span>
                    )}
                  </div>

                  {/* Quick Editable Contact & Due Day Chips */}
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    {isEditingWa ? (
                      <div className="flex items-center gap-1">
                        <input
                          type="tel"
                          value={quickWaInput}
                          placeholder="08..."
                          aria-label={`${language === 'en' ? 'WhatsApp number' : 'Nomor WA'} ${member.fullName}`}
                          onChange={(e) => setQuickWaInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault()
                              void saveQuickWa(member.id)
                            } else if (e.key === 'Escape') {
                              setEditingWaId(null)
                            }
                          }}
                          className="ns-well h-8 w-32 rounded-lg px-2.5 font-mono-tech text-xs text-[#07152A] dark:text-white"
                        />
                        <button
                          type="button"
                          onClick={() => void saveQuickWa(member.id)}
                          className="ns-press h-8 rounded-lg bg-[#07152A] px-2.5 text-xs font-semibold text-white hover:bg-[#0B3D91] dark:bg-[#00A3D9] dark:font-bold dark:text-[#07152A]"
                        >
                          OK
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingWaId(null)}
                          aria-label={t.header.cancel}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#07152A]/12 text-[#475569] dark:border-[#85CED1]/15 dark:text-[#94A3B8]"
                        >
                          <FontAwesomeIcon icon={faXmark} className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </div>
                    ) : member.whatsapp ? (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingWaId(member.id)
                          setQuickWaInput(member.whatsapp)
                        }}
                        className="ns-well font-mono-tech inline-flex min-h-7 items-center rounded-lg px-2 py-0.5 text-[11px] text-[#07152A] hover:bg-[#DCEAF9] dark:text-white dark:hover:bg-[#122846]"
                      >
                        {formatWaDisplay(member.whatsapp)}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingWaId(member.id)
                          setQuickWaInput('')
                        }}
                        className="inline-flex min-h-7 items-center rounded-lg border border-dashed border-[#07152A]/15 px-2 py-0.5 text-[11px] font-medium text-[#475569] hover:border-[#0B3D91]/35 hover:text-[#07152A] dark:border-[#85CED1]/20 dark:text-[#94A3B8] dark:hover:text-white"
                      >
                        {t.dashboard.addWaGhost}
                      </button>
                    )}

                    {member.status === 'leave' ? (
                      <span className="ns-well inline-flex min-h-7 items-center rounded-lg px-2 py-0.5 text-[11px] font-medium text-[#475569] dark:text-[#94A3B8]">
                        {t.members.pausedOnLeave}
                      </span>
                    ) : isEditingDue ? (
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          min={1}
                          max={31}
                          value={quickDueInput}
                          placeholder={String(settings.defaultDueDay)}
                          aria-label={`${language === 'en' ? 'Due day' : 'Jatuh tempo'} ${member.fullName}`}
                          onChange={(e) => setQuickDueInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault()
                              void saveQuickDue(member.id)
                            } else if (e.key === 'Escape') {
                              setEditingDueId(null)
                            }
                          }}
                          className="ns-well h-8 w-16 rounded-lg px-2 font-mono-tech text-xs text-[#07152A] dark:text-white"
                        />
                        <button
                          type="button"
                          onClick={() => void saveQuickDue(member.id)}
                          className="ns-press h-8 rounded-lg bg-[#07152A] px-2.5 text-xs font-semibold text-white hover:bg-[#0B3D91] dark:bg-[#00A3D9] dark:font-bold dark:text-[#07152A]"
                        >
                          OK
                        </button>
                        <button
                          type="button"
                          onClick={() => void saveQuickDue(member.id, true)}
                          className="h-8 rounded-lg border border-[#07152A]/12 px-2 text-[11px] font-medium text-[#475569] dark:border-[#85CED1]/15 dark:text-[#94A3B8]"
                        >
                          Def
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingDueId(member.id)
                          setQuickDueInput(member.customDueDay ? String(member.customDueDay) : '')
                        }}
                        className={`inline-flex min-h-7 items-center rounded-lg px-2 py-0.5 text-[11px] font-medium transition-colors ${
                          effectiveDue.isCustom
                            ? 'bg-[#E6ECFB] text-[#0B3D91] hover:bg-[#D5E1FA] dark:bg-[#122846] dark:text-[#00A3D9]'
                            : 'ns-well text-[#475569] hover:bg-[#DCEAF9] dark:text-[#CBD5E1] dark:hover:bg-[#122846]'
                        }`}
                      >
                        {effectiveDue.isCustom
                          ? `${t.dashboard.dueCustom} ${effectiveDue.day}`
                          : `${t.members.dueDefaultPrefix} ${effectiveDue.day}`}
                      </button>
                    )}
                  </div>

                  {/* Technical Riviera Device Chips */}
                  <div className="mt-3 border-t border-[#07152A]/[0.07] pt-2.5 dark:border-[#85CED1]/[0.10]">
                    {member.devices.length === 0 ? (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-normal text-[#475569] dark:text-[#94A3B8]">
                          {t.members.noDevicesCompact}
                        </span>
                        <button
                          type="button"
                          onClick={() => openEditModal(member)}
                          className="ns-press inline-flex min-h-7 items-center gap-1 rounded-lg bg-[#E6ECFB] px-2.5 py-0.5 text-[11px] font-medium text-[#0B3D91] hover:bg-[#D5E1FA] dark:bg-[#122846] dark:text-[#00A3D9]"
                        >
                          <FontAwesomeIcon icon={faPlus} className="h-2.5 w-2.5" aria-hidden="true" />
                          <span>{t.members.addDeviceShort}</span>
                        </button>
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {member.devices.map((dev, idx) => (
                          <span
                            key={idx}
                            className="ns-card-riviera inline-flex max-w-full items-center gap-1.5 rounded-lg px-2 py-1 text-[11px]"
                          >
                            <span className="truncate font-medium text-[#07152A] dark:text-white">
                              {dev.label ||
                                `${language === 'en' ? 'Device' : 'Perangkat'} ${idx + 1}`}
                            </span>
                            {dev.macAddress && (
                              <code className="font-mono-tech rounded bg-white/85 px-1.5 py-0.5 text-[10px] text-[#0B3D91] dark:bg-[#07152A]/75 dark:text-[#00A3D9]">
                                {dev.macAddress}
                              </code>
                            )}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Compact Footer: Edit (Delete Inside Modal) + Chat WA */}
                <div className="mt-3 flex items-center justify-end gap-2 border-t border-[#07152A]/[0.06] pt-2.5 dark:border-[#85CED1]/[0.08]">
                  <button
                    type="button"
                    onClick={() => openEditModal(member)}
                    className="ns-press inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[#07152A]/10 bg-[#EEF6FF] px-3.5 text-xs font-medium text-[#07152A] hover:bg-[#DCEAF9] dark:border-[#85CED1]/15 dark:bg-[#0A1A30] dark:text-white dark:hover:bg-[#122846]"
                  >
                    <FontAwesomeIcon icon={faPen} className="h-3 w-3" aria-hidden="true" />
                    <span>Edit</span>
                  </button>

                  {waUrl ? (
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => handleExternalLinkClick(e, waUrl)}
                      className="ns-press inline-flex min-h-9 items-center justify-center gap-1.5 rounded-full bg-[#07152A] px-4 text-xs font-semibold text-white hover:bg-[#0B3D91] dark:bg-[#00A3D9] dark:font-bold dark:text-[#07152A] dark:hover:bg-[#38BDF8]"
                    >
                      <FontAwesomeIcon icon={faPaperPlane} className="h-3 w-3" aria-hidden="true" />
                      <span>{t.members.chatWa}</span>
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingWaId(member.id)
                        setQuickWaInput('')
                      }}
                      className="ns-press inline-flex min-h-9 items-center justify-center rounded-full px-3 text-xs font-medium text-[#475569] hover:bg-[#EEF6FF] hover:text-[#07152A] dark:text-[#94A3B8] dark:hover:bg-[#122846] dark:hover:text-white"
                    >
                      {t.members.fillWa}
                    </button>
                  )}
                </div>
              </article>
            )
          })}
        </section>
      )}

      {isFormOpen && (
        <MemberFormModal
          initial={editingMember}
          defaultDueDay={settings.defaultDueDay}
          language={language}
          t={t}
          onClose={() => setIsFormOpen(false)}
          onSave={onSaveMember}
          onDelete={onDeleteMember}
        />
      )}
    </div>
  )
}
