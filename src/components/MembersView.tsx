import { Pencil, Plus, Search, Upload, UserPlus, X } from 'lucide-react'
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

  // Quick inline editors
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
    <div className="space-y-5">
      {/* Mobile summary strip */}
      {membersSummary && (
        <p className="px-1 text-xs font-semibold text-[#475569] sm:hidden dark:text-[#B3B4BD]">
          {membersSummary}
        </p>
      )}

      {/* Search & Filter Pills Toolbar (clean, zero destructive slider in primary view) */}
      <section className="ns-card flex flex-col gap-3 rounded-[22px] p-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-4">
        <div className="flex w-full items-center gap-2 sm:max-w-sm sm:flex-1">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#475569] dark:text-[#B3B4BD]"
              aria-hidden="true"
            />
            <input
              data-ns-search="true"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.members.searchPlaceholder}
              aria-label={t.members.searchPlaceholder}
              className="ns-well min-h-11 w-full rounded-xl py-2 pr-9 pl-10 text-xs font-semibold text-[#141619] placeholder:text-[#475569] sm:min-h-10 dark:text-white dark:placeholder:text-[#94A3B8]"
            />
            {!searchQuery && (
              <kbd
                aria-hidden="true"
                className="font-mono-tech pointer-events-none absolute top-1/2 right-2.5 hidden -translate-y-1/2 rounded border border-[#141619]/12 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-[#475569] sm:inline-flex dark:border-white/12 dark:bg-[#1D2028] dark:text-[#94A3B8]"
              >
                /
              </kbd>
            )}
          </div>

          <button
            type="button"
            onClick={onOpenImport}
            className="ns-press inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full border border-[#141619]/10 bg-white px-3.5 text-xs font-bold text-[#141619] sm:hidden dark:border-white/12 dark:bg-[#141619] dark:text-white"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Import</span>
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
                className={`ns-press inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-xs font-bold tabular-nums whitespace-nowrap sm:min-h-9 ${
                  selected
                    ? 'bg-[#141619] text-white dark:bg-white dark:text-[#141619]'
                    : 'bg-[#EFF1F5] text-[#475569] hover:bg-[#E2E5EC] hover:text-[#141619] dark:bg-[#151821] dark:text-[#B3B4BD] dark:hover:bg-[#272B36] dark:hover:text-white'
                }`}
              >
                <span>{item.label}</span>
                <span className="opacity-80">{item.count}</span>
              </button>
            )
          })}
        </div>
      </section>

      {/* Member Cards Bento Grid (Zero Avatars, 2-col at 1280px, 3-col at 2xl) */}
      {members.length === 0 ? (
        <section className="ns-card rounded-[24px] px-6 py-14 text-center">
          <h2 className="text-lg font-extrabold text-[#141619] dark:text-white">
            {t.members.emptyTitle}
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-[#475569] dark:text-[#B3B4BD]">
            {t.members.emptyDesc}
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2.5">
            <button
              type="button"
              onClick={openAddModal}
              className="ns-press inline-flex min-h-11 items-center gap-2 rounded-full bg-[#141619] px-5 text-xs font-bold text-white hover:bg-[#232730] dark:bg-white dark:text-[#141619]"
            >
              <UserPlus className="h-4 w-4" aria-hidden="true" />
              {t.dashboard.addManual}
            </button>
            <button
              type="button"
              onClick={onOpenImport}
              className="ns-press inline-flex min-h-11 items-center gap-2 rounded-full border border-[#141619]/12 bg-white px-5 text-xs font-bold text-[#141619] hover:bg-[#F4F5F7] dark:border-white/15 dark:bg-[#141619] dark:text-white"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              {t.dashboard.importFile}
            </button>
          </div>
        </section>
      ) : filteredMembers.length === 0 ? (
        <section className="ns-card rounded-[24px] px-6 py-12 text-center text-sm font-medium text-[#475569] dark:text-[#B3B4BD]">
          {t.members.emptyFilter}
        </section>
      ) : (
        <section
          aria-label={language === 'en' ? 'Member cards list' : 'Daftar kartu anggota'}
          className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3"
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
                className="ns-card flex flex-col justify-between rounded-[24px] p-5"
              >
                <div>
                  {/* Card Top: Full Name (2-line clamp, zero single-line truncation) + Quiet Default (badge only for leave/graduated) */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="line-clamp-2 text-[17px] leading-snug font-bold tracking-[-0.02em] text-[#141619] lg:text-[18.5px] dark:text-white">
                        {member.fullName}
                      </h2>
                      {institution && (
                        <p className="mt-0.5 truncate text-[12px] font-medium text-[#475569] dark:text-[#B3B4BD]">
                          {institution}
                        </p>
                      )}
                    </div>

                    {member.status !== 'active' && (
                      <span
                        className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-bold ${
                          member.status === 'leave'
                            ? 'bg-[#FFFBEB] text-[#92400E] dark:bg-[#2B2415] dark:text-[#FBBF24]'
                            : 'bg-[#EFF1F5] text-[#475569] dark:bg-[#252A35] dark:text-[#CBD5E1]'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`h-1.5 w-1.5 rounded-full ${
                            member.status === 'leave' ? 'bg-[#F59E0B]' : 'bg-[#64748B]'
                          }`}
                        />
                        {statusLabels[member.status]}
                      </span>
                    )}
                  </div>

                  {/* Contact Mono Chip & Due Day Chip */}
                  <div className="mt-3.5 flex flex-wrap items-center gap-2">
                    {isEditingWa ? (
                      <div className="flex items-center gap-1.5">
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
                          className="ns-well h-9 w-36 rounded-lg px-2.5 font-mono-tech text-xs text-[#141619] dark:text-white"
                        />
                        <button
                          type="button"
                          onClick={() => void saveQuickWa(member.id)}
                          className="ns-press h-9 rounded-lg bg-[#0A21C0] px-3 text-xs font-bold text-white dark:bg-[#2563EB]"
                        >
                          OK
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingWaId(null)}
                          aria-label={t.header.cancel}
                          className="h-9 rounded-lg border border-[#141619]/12 px-2 text-xs font-semibold text-[#475569] dark:border-white/12 dark:text-[#B3B4BD]"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    ) : member.whatsapp ? (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingWaId(member.id)
                          setQuickWaInput(member.whatsapp)
                        }}
                        className="ns-well font-mono-tech inline-flex min-h-8 items-center rounded-md px-2.5 py-1 text-[11.5px] text-[#141619] hover:bg-[#E2E5EC] dark:text-white dark:hover:bg-[#272B36]"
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
                        className="inline-flex min-h-8 items-center rounded-md border border-dashed border-[#141619]/15 px-2.5 py-1 text-[11.5px] font-semibold text-[#475569] transition-colors hover:border-[#141619]/30 hover:text-[#141619] dark:border-white/15 dark:text-[#94A3B8] dark:hover:border-white/30 dark:hover:text-white"
                      >
                        {t.dashboard.addWaGhost}
                      </button>
                    )}

                    {member.status === 'leave' ? (
                      <span className="ns-well inline-flex min-h-8 items-center rounded-md px-2.5 py-1 text-[11.5px] font-semibold text-[#475569] dark:text-[#B3B4BD]">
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
                          className="ns-well h-9 w-16 rounded-lg px-2 font-mono-tech text-xs text-[#141619] dark:text-white"
                        />
                        <button
                          type="button"
                          onClick={() => void saveQuickDue(member.id)}
                          className="ns-press h-9 rounded-lg bg-[#0A21C0] px-2.5 text-xs font-bold text-white dark:bg-[#2563EB]"
                        >
                          OK
                        </button>
                        <button
                          type="button"
                          onClick={() => void saveQuickDue(member.id, true)}
                          className="h-9 rounded-lg border border-[#141619]/12 px-2.5 text-[11px] font-semibold text-[#475569] dark:border-white/12 dark:text-[#B3B4BD]"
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
                        className={`inline-flex min-h-8 items-center rounded-md px-2.5 py-1 text-[11.5px] font-bold transition-colors ${
                          effectiveDue.isCustom
                            ? 'bg-[#EEF2FF] text-[#0A21C0] hover:bg-[#E0E7FF] dark:bg-[#1E2952] dark:text-[#93C5FD]'
                            : 'ns-well text-[#475569] hover:bg-[#E2E5EC] dark:text-[#CBD5E1] dark:hover:bg-[#272B36]'
                        }`}
                      >
                        {effectiveDue.isCustom
                          ? `${t.dashboard.dueCustom} ${effectiveDue.day}`
                          : `${t.members.dueDefaultPrefix} ${effectiveDue.day}`}
                      </button>
                    )}
                  </div>

                  {/* Devices & MAC Address Section (compact 1-line when empty) */}
                  <div className="mt-3.5 border-t border-[#141619]/[0.06] pt-3 dark:border-white/[0.08]">
                    {member.devices.length === 0 ? (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-[#475569] dark:text-[#94A3B8]">
                          {t.members.noDevicesCompact}
                        </span>
                        <button
                          type="button"
                          onClick={() => openEditModal(member)}
                          className="ns-press inline-flex min-h-8 items-center gap-1 rounded-md px-2 text-xs font-bold text-[#0A21C0] hover:bg-[#EEF2FF] dark:text-[#60A5FA] dark:hover:bg-[#1E2952]"
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t.members.addDeviceShort}</span>
                        </button>
                      </div>
                    ) : (
                      <>
                        <p className="text-[10.5px] font-bold tracking-[0.06em] text-[#475569] uppercase dark:text-[#B3B4BD]">
                          {t.members.devicesHeader} ({member.devices.length})
                        </p>
                        <ul className="mt-2 space-y-1.5">
                          {member.devices.map((dev, idx) => (
                            <li
                              key={idx}
                              className="flex flex-wrap items-center justify-between gap-2 text-xs"
                            >
                              <span className="font-bold text-[#141619] dark:text-white">
                                {dev.label ||
                                  `${language === 'en' ? 'Device' : 'Perangkat'} ${idx + 1}`}
                              </span>
                              {dev.macAddress && (
                                <code className="font-mono-tech rounded-md bg-[#EEF2FF] px-2 py-0.5 text-[11px] text-[#0A21C0] dark:bg-[#1E2952] dark:text-[#93C5FD]">
                                  {dev.macAddress}
                                </code>
                              )}
                            </li>
                          ))}
                        </ul>
                      </>
                    )}
                  </div>
                </div>

                {/* Card Footer: Clean Edit & Chat WA (Delete lives inside Edit modal) */}
                <div className="mt-4 flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => openEditModal(member)}
                    aria-label={`Edit ${member.fullName}`}
                    className="ns-press inline-flex h-11 w-11 items-center justify-center rounded-full border border-[#141619]/10 bg-[#EFF1F5] text-[#141619] hover:bg-[#E2E5EC] sm:h-10 sm:w-10 dark:border-white/12 dark:bg-[#151821] dark:text-white dark:hover:bg-[#272B36]"
                  >
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                  </button>

                  {waUrl ? (
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => handleExternalLinkClick(e, waUrl)}
                      className="ns-press inline-flex h-11 items-center justify-center rounded-full bg-[#141619] px-5 text-xs font-bold text-white hover:bg-[#232730] sm:h-10 dark:bg-white dark:text-[#141619] dark:hover:bg-[#E2E8F0]"
                    >
                      {t.members.chatWa}
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingWaId(member.id)
                        setQuickWaInput('')
                      }}
                      className="ns-press inline-flex h-11 items-center justify-center rounded-full border border-[#141619]/15 bg-white px-4 text-xs font-bold text-[#141619] hover:bg-[#EFF1F5] sm:h-10 dark:border-white/15 dark:bg-[#151821] dark:text-white dark:hover:bg-[#272B36]"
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
