import {
  faArrowUpRightFromSquare,
  faCheck,
  faCircleCheck,
  faCircleHalfStroke,
  faClock,
  faCopy,
  faFileImport,
  faMagnifyingGlass,
  faPaperPlane,
  faTriangleExclamation,
  faUserPlus,
  faWallet,
  faXmark,
} from '@fortawesome/free-solid-svg-icons'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useAnimatedNumber } from '../hooks/useAnimatedNumber'
import { useDialogFocus } from '../hooks/useDialogFocus'
import type { Translations } from '../i18n/translations'
import type {
  AppLanguage,
  AppSettings,
  BillingPeriod,
  CashLedgerEntry,
  Member,
  Payment,
  PaymentStatus,
  RoundingStep,
} from '../types'
import { calculateCashBalance } from '../utils/billing'
import { evaluateMemberDueStatus, type MemberDueEvaluation } from '../utils/dueDate'
import {
  buildWhatsAppUrl,
  formatCompactRupiah,
  formatMonthShortOnly,
  formatNumberId,
  formatPeriodLabel,
  formatRupiah,
  formatShortDate,
  getCurrentPeriodId,
  normalizeWhatsapp,
  shiftPeriodId,
} from '../utils/format'
import { handleExternalLinkClick } from '../utils/nativeBridge'

interface DashboardViewProps {
  periods: BillingPeriod[]
  activePeriod: BillingPeriod | null
  periodDirection?: 'next' | 'prev' | null
  members: Member[]
  payments: Payment[]
  allPayments: Payment[]
  cashLedger: CashLedgerEntry[]
  settings: AppSettings
  language: AppLanguage
  t: Translations
  onUpdatePeriodConfig: (
    periodId: string,
    patch: Partial<Pick<BillingPeriod, 'totalBill' | 'roundingStep'>>,
  ) => Promise<void>
  onUpdatePayment: (
    payment: Payment,
    paidAmount: number,
    status: PaymentStatus,
    notes?: string,
  ) => Promise<void>
  onQuickUpdateMember: (
    memberId: string,
    patch: Partial<Pick<Member, 'whatsapp' | 'customDueDay'>>,
  ) => Promise<void>
  onOpenImport: () => void
  onOpenQuickAdd: () => void
  onGoToLedger: () => void
  onToggleDueReminder: (enabled: boolean) => Promise<void>
  onModalOpenChange?: (open: boolean) => void
  onNotify?: (msg: string) => void
}

type TrackerFilter = 'all' | 'unpaid' | 'partial' | 'paid' | 'due_urgent'

const RING_RADIUS = 24
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS

export function DashboardView({
  activePeriod,
  periodDirection = null,
  members,
  payments,
  allPayments,
  cashLedger,
  settings,
  language,
  t,
  onUpdatePeriodConfig,
  onUpdatePayment,
  onQuickUpdateMember,
  onOpenImport,
  onOpenQuickAdd,
  onGoToLedger,
  onToggleDueReminder,
  onModalOpenChange,
  onNotify,
}: DashboardViewProps) {
  const [trackerFilter, setTrackerFilter] = useState<TrackerFilter>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [billEditorOpen, setBillEditorOpen] = useState(false)
  const [billDraft, setBillDraft] = useState<{ periodKey: string; value: string } | null>(null)
  const [savingConfig, setSavingConfig] = useState(false)
  const [hoveredTrendId, setHoveredTrendId] = useState<string | null>(null)
  const [showStickySummary, setShowStickySummary] = useState(false)
  const [copiedUnpaid, setCopiedUnpaid] = useState(false)

  const [editingPartialId, setEditingPartialId] = useState<string | null>(null)
  const [partialAmountInput, setPartialAmountInput] = useState('')
  const [partialNotesInput, setPartialNotesInput] = useState('')
  const [editingWaMemberId, setEditingWaMemberId] = useState<string | null>(null)
  const [quickWaInput, setQuickWaInput] = useState('')
  const [todayRef] = useState(() => new Date())

  const trackerSectionRef = useRef<HTMLElement | null>(null)
  const summarySentinelRef = useRef<HTMLDivElement | null>(null)
  const billDialogRef = useRef<HTMLDivElement | null>(null)

  useDialogFocus(billEditorOpen, billDialogRef)

  useEffect(() => {
    onModalOpenChange?.(billEditorOpen)
    return () => onModalOpenChange?.(false)
  }, [billEditorOpen, onModalOpenChange])

  useEffect(() => {
    if (!billEditorOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setBillEditorOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [billEditorOpen])

  useEffect(() => {
    const updateSticky = () => {
      const target = summarySentinelRef.current
      if (!target || window.scrollY < 48) {
        setShowStickySummary(false)
        return
      }
      setShowStickySummary(target.getBoundingClientRect().bottom < 72)
    }
    updateSticky()
    window.addEventListener('scroll', updateSticky, { passive: true })
    window.addEventListener('resize', updateSticky, { passive: true })
    return () => {
      window.removeEventListener('scroll', updateSticky)
      window.removeEventListener('resize', updateSticky)
    }
  }, [activePeriod?.id])

  useEffect(() => {
    if (!copiedUnpaid) return
    const timer = window.setTimeout(() => setCopiedUnpaid(false), 2200)
    return () => window.clearTimeout(timer)
  }, [copiedUnpaid])

  const activePeriodKey = activePeriod ? `${activePeriod.id}:${activePeriod.totalBill}` : ''
  const billInput =
    billDraft && billDraft.periodKey === activePeriodKey
      ? billDraft.value
      : activePeriod && activePeriod.totalBill > 0
        ? String(activePeriod.totalBill)
        : ''

  const memberMap = useMemo(() => new Map(members.map((m) => [m.id, m])), [members])

  const dueEvaluationMap = useMemo(() => {
    const map = new Map<string, MemberDueEvaluation>()
    if (!activePeriod) return map
    for (const payment of payments) {
      const member = memberMap.get(payment.memberId)
      map.set(
        payment.id,
        evaluateMemberDueStatus(
          activePeriod.id,
          member,
          settings.defaultDueDay,
          payment.status === 'paid',
          todayRef,
          language,
        ),
      )
    }
    return map
  }, [activePeriod, payments, memberMap, settings.defaultDueDay, todayRef, language])

  const dueSummary = useMemo(() => {
    let soonCount = 0
    let todayCount = 0
    let overdueCount = 0
    for (const ev of dueEvaluationMap.values()) {
      if (ev.category === 'soon') soonCount += 1
      else if (ev.category === 'today') todayCount += 1
      else if (ev.category === 'overdue') overdueCount += 1
    }
    return {
      soonCount,
      todayCount,
      overdueCount,
      urgentCount: todayCount + overdueCount,
    }
  }, [dueEvaluationMap])

  const stats = useMemo(() => {
    const totalBill = activePeriod?.totalBill ?? 0
    const totalTarget = payments.reduce((sum, p) => sum + p.calculatedAmount, 0)
    const totalCollected = payments.reduce((sum, p) => sum + p.paidAmount, 0)
    const remaining = Math.max(0, totalTarget - totalCollected)
    const unpaidCount = payments.filter((p) => p.status === 'unpaid').length
    const partialCount = payments.filter((p) => p.status === 'partial').length
    const paidCount = payments.filter((p) => p.status === 'paid').length
    const cashBalance = calculateCashBalance(cashLedger)
    const perMemberAmount = payments[0]?.calculatedAmount ?? 0
    const progressPct =
      payments.length > 0
        ? totalTarget > 0
          ? Math.min(100, Math.round((totalCollected / totalTarget) * 100))
          : Math.round((paidCount / payments.length) * 100)
        : 0

    return {
      totalBill,
      totalTarget,
      totalCollected,
      remaining,
      unpaidCount,
      partialCount,
      paidCount,
      cashBalance,
      perMemberAmount,
      progressPct,
    }
  }, [activePeriod, payments, cashLedger])

  const animatedPerMember = useAnimatedNumber(stats.perMemberAmount, 240)
  const animatedTotalBill = useAnimatedNumber(stats.totalBill, 240)
  const animatedProgressPct = useAnimatedNumber(stats.progressPct, 240)
  const animatedCashBalance = useAnimatedNumber(stats.cashBalance, 240)

  const trendBars = useMemo(() => {
    const anchorId = activePeriod?.id ?? getCurrentPeriodId()
    const ids: string[] = []
    for (let offset = -5; offset <= 0; offset += 1) {
      ids.push(shiftPeriodId(anchorId, offset))
    }

    const collectedByPeriod = new Map<string, number>()
    for (const p of allPayments) {
      collectedByPeriod.set(p.periodId, (collectedByPeriod.get(p.periodId) ?? 0) + p.paidAmount)
    }

    const rawItems = ids.map((id) => ({
      id,
      shortMonth: formatMonthShortOnly(id, language),
      collected: collectedByPeriod.get(id) ?? 0,
      isCurrent: id === anchorId,
    }))

    const maxCollected = Math.max(1, ...rawItems.map((i) => i.collected))
    return rawItems.map((item) => ({
      ...item,
      heightPct:
        item.collected > 0 ? Math.max(24, Math.round((item.collected / maxCollected) * 100)) : 0,
    }))
  }, [activePeriod?.id, allPayments, language])

  const activeTrendBar = useMemo(() => {
    if (hoveredTrendId) {
      const found = trendBars.find((b) => b.id === hoveredTrendId)
      if (found) return found
    }
    return trendBars[trendBars.length - 1]
  }, [trendBars, hoveredTrendId])

  const quickRemindItems = useMemo(() => {
    if (!activePeriod) return []
    const periodLabel = formatPeriodLabel(activePeriod.id, language)
    return payments
      .filter((p) => p.status !== 'paid')
      .map((p) => {
        const member = memberMap.get(p.memberId)
        const dueEval = dueEvaluationMap.get(p.id)
        if (!member || !dueEval) return null
        const remaining = Math.max(0, p.calculatedAmount - p.paidAmount)
        const amountToBill = p.status === 'partial' ? remaining : p.calculatedAmount
        const waUrl = buildWhatsAppUrl(
          member.whatsapp,
          settings.waTemplate,
          {
            nama: member.nickname || member.fullName,
            bulan: periodLabel,
            nominal: formatNumberId(amountToBill),
            jatuhTempo: dueEval.formattedDueDate,
            rekening: settings.paymentInfo,
          },
          language,
        )
        if (!waUrl) return null
        const shortDue =
          dueEval.category === 'overdue'
            ? language === 'en'
              ? `Late ${Math.abs(dueEval.daysRemaining)}d`
              : `Telat ${Math.abs(dueEval.daysRemaining)}h`
            : dueEval.category === 'today'
              ? language === 'en'
                ? 'Today'
                : 'Hari ini'
              : p.status === 'partial'
                ? language === 'en'
                  ? 'Partial'
                  : 'Cicil'
                : language === 'en'
                  ? 'Unpaid'
                  : 'Belum'

        return {
          id: p.id,
          nickname: member.nickname || member.fullName.split(' ')[0],
          shortDue,
          isPartial: p.status === 'partial',
          isUrgent: dueEval.category === 'overdue' || dueEval.category === 'today',
          daysRemaining: dueEval.daysRemaining,
          waUrl,
        }
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => a.daysRemaining - b.daysRemaining)
      .slice(0, 6)
  }, [
    activePeriod,
    payments,
    memberMap,
    dueEvaluationMap,
    settings.waTemplate,
    settings.paymentInfo,
    language,
  ])

  const filteredPayments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return payments
      .filter((p) => {
        if (trackerFilter === 'unpaid' && p.status !== 'unpaid') return false
        if (trackerFilter === 'partial' && p.status !== 'partial') return false
        if (trackerFilter === 'paid' && p.status !== 'paid') return false
        if (trackerFilter === 'due_urgent') {
          const ev = dueEvaluationMap.get(p.id)
          if (!ev || (ev.category !== 'today' && ev.category !== 'overdue')) return false
        }
        if (!q) return true
        const member = memberMap.get(p.memberId)
        if (!member) return false
        return (
          member.fullName.toLowerCase().includes(q) ||
          member.nickname.toLowerCase().includes(q) ||
          member.divisionOrRoom.toLowerCase().includes(q)
        )
      })
      .sort((a, b) => {
        const order: Record<PaymentStatus, number> = { unpaid: 0, partial: 1, paid: 2 }
        if (order[a.status] !== order[b.status]) return order[a.status] - order[b.status]
        const evA = dueEvaluationMap.get(a.id)
        const evB = dueEvaluationMap.get(b.id)
        if (evA && evB && evA.daysRemaining !== evB.daysRemaining) {
          return evA.daysRemaining - evB.daysRemaining
        }
        const nameA = memberMap.get(a.memberId)?.fullName ?? ''
        const nameB = memberMap.get(b.memberId)?.fullName ?? ''
        return nameA.localeCompare(nameB, 'id')
      })
  }, [payments, trackerFilter, dueEvaluationMap, searchQuery, memberMap])

  const handleBillSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!activePeriod) return
    const numeric = Math.max(0, Number(billInput.replace(/\D/g, '')) || 0)
    setSavingConfig(true)
    try {
      await onUpdatePeriodConfig(activePeriod.id, { totalBill: numeric })
      setBillEditorOpen(false)
    } finally {
      setSavingConfig(false)
    }
  }

  const handleRoundingChange = async (roundingStep: RoundingStep) => {
    if (!activePeriod || activePeriod.roundingStep === roundingStep) return
    setSavingConfig(true)
    try {
      await onUpdatePeriodConfig(activePeriod.id, { roundingStep })
    } finally {
      setSavingConfig(false)
    }
  }

  const startPartialEdit = (payment: Payment) => {
    setEditingPartialId(payment.id)
    setPartialAmountInput(payment.paidAmount > 0 ? String(payment.paidAmount) : '')
    setPartialNotesInput(payment.notes ?? '')
  }

  const commitPartialPayment = async (payment: Payment) => {
    const amount = Math.max(0, Number(partialAmountInput.replace(/\D/g, '')) || 0)
    const nextStatus: PaymentStatus =
      amount <= 0
        ? 'unpaid'
        : payment.calculatedAmount > 0 && amount >= payment.calculatedAmount
          ? 'paid'
          : 'partial'
    await onUpdatePayment(payment, amount, nextStatus, partialNotesInput.trim() || undefined)
    setEditingPartialId(null)
  }

  const saveQuickWa = async (memberId: string) => {
    const normalized = normalizeWhatsapp(quickWaInput)
    if (!normalized) return
    await onQuickUpdateMember(memberId, { whatsapp: normalized })
    setEditingWaMemberId(null)
    setQuickWaInput('')
  }

  const handleCopyUnpaidList = async () => {
    if (!activePeriod) return
    const unpaidRows = payments
      .filter((p) => p.status !== 'paid')
      .sort((a, b) => {
        const nameA = memberMap.get(a.memberId)?.fullName ?? ''
        const nameB = memberMap.get(b.memberId)?.fullName ?? ''
        return nameA.localeCompare(nameB, 'id')
      })

    if (unpaidRows.length === 0) return

    const periodLabel = formatPeriodLabel(activePeriod.id, language)
    const header =
      language === 'en'
        ? `WiFi Bill ${periodLabel} (${unpaidRows.length} unpaid)`
        : `Iuran WiFi ${periodLabel} (${unpaidRows.length} belum lunas)`

    const lines = unpaidRows.map((p, i) => {
      const name = memberMap.get(p.memberId)?.fullName ?? '-'
      const remaining = Math.max(0, p.calculatedAmount - p.paidAmount)
      if (p.status === 'partial') {
        const prefix = language === 'en' ? 'Remaining' : 'Sisa'
        return `${i + 1}. ${name}: ${prefix} ${formatRupiah(remaining)}`
      }
      return `${i + 1}. ${name}: ${formatRupiah(p.calculatedAmount)}`
    })

    const footer = settings.paymentInfo.trim()
      ? `\n${language === 'en' ? 'Payment:' : 'Pembayaran:'} ${settings.paymentInfo.trim()}`
      : ''

    const text = `${header}\n${lines.join('\n')}${footer}`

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

    setCopiedUnpaid(true)
    onNotify?.(t.toasts.unpaidListCopied)
  }

  const activeMembersCount = members.filter((m) => m.status === 'active').length
  const dueReminderEnabled = settings.dueReminderEnabled ?? true
  const showDueBanner =
    dueReminderEnabled &&
    payments.length > 0 &&
    (dueSummary.soonCount > 0 || dueSummary.todayCount > 0 || dueSummary.overdueCount > 0)

  const isFullyPaid = payments.length > 0 && stats.progressPct === 100
  const unpaidOrPartialTotal = stats.unpaidCount + stats.partialCount
  const ringDashOffset =
    RING_CIRCUMFERENCE * (1 - Math.min(100, Math.max(0, stats.progressPct)) / 100)

  const jumpToFilter = (filter: TrackerFilter) => {
    setTrackerFilter((prev) => (prev === filter && filter !== 'all' ? 'all' : filter))
    trackerSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }

  const roundingShortBadge =
    !activePeriod || activePeriod.roundingStep === 0
      ? t.dashboard.roundingChipNone
      : activePeriod.roundingStep === 500
        ? t.dashboard.roundShort500
        : t.dashboard.roundShort1000

  const periodAnimClass =
    periodDirection === 'next'
      ? 'ns-period-next'
      : periodDirection === 'prev'
        ? 'ns-period-prev'
        : ''

  const microStatusPills: {
    id: TrackerFilter
    label: string
    count: number
    accentText: string
    activeRing: string
  }[] = [
    {
      id: 'unpaid',
      label: t.dashboard.statUnpaid,
      count: stats.unpaidCount,
      accentText: 'text-[#475569] dark:text-[#94A3B8]',
      activeRing: 'ring-1 ring-[#0B3D91]/40 bg-white dark:ring-[#00A3D9]/50 dark:bg-[#0E2038]',
    },
    {
      id: 'partial',
      label: t.dashboard.statPartial,
      count: stats.partialCount,
      accentText: 'text-[#D97706] dark:text-[#FBBF24]',
      activeRing: 'ring-1 ring-[#D97706]/45 bg-white dark:ring-[#FBBF24]/50 dark:bg-[#0E2038]',
    },
    {
      id: 'paid',
      label: t.dashboard.statPaid,
      count: stats.paidCount,
      accentText: 'text-[#059669] dark:text-[#10B981]',
      activeRing: 'ring-1 ring-[#059669]/45 bg-white dark:ring-[#10B981]/50 dark:bg-[#0E2038]',
    },
    {
      id: 'due_urgent',
      label: t.dashboard.statOverdue,
      count: dueSummary.urgentCount,
      accentText: 'text-[#D9267B] dark:text-[#FF5CAE]',
      activeRing: 'ring-1 ring-[#D9267B]/45 bg-white dark:ring-[#FF5CAE]/55 dark:bg-[#0E2038]',
    },
  ]

  return (
    <div key={activePeriod?.id ?? 'default'} className={`space-y-2.5 pb-28 lg:space-y-3.5 lg:pb-10 ${periodAnimClass}`}>
      {/* Sticky Compact Summary Bar */}
      {payments.length > 0 && (
        <div
          aria-label={t.dashboard.progressAriaLabel}
          aria-hidden={!showStickySummary}
          className={`fixed inset-x-0 top-[var(--ns-header-h,56px)] z-20 mx-auto max-w-[1360px] px-3.5 pt-1.5 transition-all duration-200 ease-out sm:px-6 lg:px-10 ${
            showStickySummary
              ? 'pointer-events-auto translate-y-0 opacity-100'
              : 'pointer-events-none -translate-y-3 opacity-0'
          }`}
        >
          <div className="ns-card flex items-center justify-between gap-2 rounded-2xl px-3.5 py-2 shadow-md">
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5 text-xs font-medium tabular-nums">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#07152A] dark:text-white">
                <span
                  className={`h-2 w-2 rounded-full ${
                    isFullyPaid ? 'bg-[#059669] dark:bg-[#10B981]' : 'bg-[#0B3D91] dark:bg-[#00A3D9]'
                  }`}
                  aria-hidden="true"
                />
                {stats.progressPct}% {t.dashboard.statusPaid}
              </span>
              <span className="text-[#059669] dark:text-[#10B981]">
                {t.dashboard.collectedLabel} {formatCompactRupiah(stats.totalCollected, language)}
              </span>
              <span className="hidden text-[#D9267B] sm:inline dark:text-[#FF5CAE]">
                {t.dashboard.remainingLabel} {formatCompactRupiah(stats.remaining, language)}
              </span>
            </div>

            {dueReminderEnabled && dueSummary.urgentCount > 0 && (
              <button
                type="button"
                tabIndex={showStickySummary ? 0 : -1}
                onClick={() => jumpToFilter('due_urgent')}
                aria-pressed={trackerFilter === 'due_urgent'}
                className="ns-press inline-flex min-h-8 shrink-0 items-center rounded-full bg-[#D9267B] px-3 text-[11px] font-semibold text-white hover:bg-[#BE186A] dark:bg-[#FF5CAE] dark:font-bold dark:text-[#07152A]"
              >
                {t.dashboard.stickyFilterLate} ({dueSummary.urgentCount})
              </button>
            )}
          </div>
        </div>
      )}

      {/* ZONE 1 & ZONE 2: Compact Lapis Hero Card + 4 Monochromatic Circular Quick Actions on Canvas */}
      <div className="grid grid-cols-1 gap-2 lg:grid-cols-12 lg:items-center lg:gap-4">
        {/* Zone 1: Lapis Scale Hero Card with subtle top-right micro-halftone */}
        <section
          aria-label={t.dashboard.perPersonLabel}
          className="ns-hero-gradient ns-hero-halftone relative overflow-hidden rounded-[22px] px-4 py-3.5 text-white shadow-[0_14px_32px_-14px_rgba(11,61,145,0.45)] sm:p-4 lg:col-span-7"
        >
          <div className="relative z-10 flex items-center justify-between gap-2">
            <p className="text-[11px] font-medium tracking-[0.06em] text-white/90 uppercase">
              {t.dashboard.perPersonLabel}
            </p>
            <span className="inline-flex items-center rounded-full border border-white/20 bg-[#07152A]/28 px-2.5 py-0.5 text-[11px] font-medium tabular-nums text-white">
              {activeMembersCount} {t.dashboard.participantsUnit} • {roundingShortBadge}
            </span>
          </div>

          <div className="relative z-10 mt-1 flex items-baseline gap-2 sm:mt-1.5">
            <span className="font-display text-4xl leading-[1.02] font-black tracking-[-0.025em] tabular-nums text-white sm:text-5xl">
              {formatRupiah(animatedPerMember)}
            </span>
            <span className="text-xs font-normal text-white/88 sm:text-sm">
              {t.dashboard.perPersonUnit}
            </span>
          </div>

          <div className="relative z-10 mt-2 flex items-center justify-between gap-2 border-t border-white/15 pt-2">
            <p className="min-w-0 truncate text-xs font-normal text-white/90">
              {t.dashboard.totalBillLabel}{' '}
              <strong className="font-semibold tabular-nums text-white">
                {formatRupiah(animatedTotalBill)}
              </strong>
            </p>
            <button
              type="button"
              onClick={() => setBillEditorOpen(true)}
              className="ns-press relative inline-flex h-7 shrink-0 items-center rounded-full bg-white px-3 text-xs font-semibold text-[#07152A] shadow-2xs after:absolute after:-inset-y-2 after:inset-x-0 hover:bg-[#EEF6FF]"
            >
              {t.dashboard.editBillBtn}
            </button>
          </div>
        </section>

        {/* Zone 2: Floating Circular Quick Actions (44px Monochromatic Lapis/Riviera/Cyan/Emerald Circles) */}
        <div
          aria-label={language === 'en' ? 'Quick actions' : 'Aksi cepat'}
          className="grid grid-cols-4 gap-2 py-0.5 lg:col-span-5 lg:gap-3"
        >
          <button
            type="button"
            onClick={onOpenQuickAdd}
            className="ns-press group flex flex-col items-center justify-center gap-1 text-center"
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#E6ECFB] text-[#0B3D91] transition-transform group-hover:scale-105 dark:bg-[#122846] dark:text-[#00A3D9]">
              <FontAwesomeIcon icon={faUserPlus} className="h-[17px] w-[17px]" aria-hidden="true" />
            </span>
            <span className="text-[11.5px] font-medium text-[#07152A] sm:text-xs dark:text-[#E2E8F0]">
              {t.dashboard.quickAddShort}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenImport}
            className="ns-press group flex flex-col items-center justify-center gap-1 text-center"
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#ECF5F7] text-[#1F6AA6] transition-transform group-hover:scale-105 dark:bg-[#122846] dark:text-[#00A3D9]">
              <FontAwesomeIcon icon={faFileImport} className="h-[17px] w-[17px]" aria-hidden="true" />
            </span>
            <span className="text-[11.5px] font-medium text-[#07152A] sm:text-xs dark:text-[#E2E8F0]">
              {t.dashboard.quickImportShort}
            </span>
          </button>

          <button
            type="button"
            onClick={onGoToLedger}
            className="ns-press group flex flex-col items-center justify-center gap-1 text-center"
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#ECF5F7] text-[#059669] transition-transform group-hover:scale-105 dark:bg-[#122846] dark:text-[#10B981]">
              <FontAwesomeIcon icon={faWallet} className="h-[17px] w-[17px]" aria-hidden="true" />
            </span>
            <span className="text-[11.5px] font-medium text-[#07152A] sm:text-xs dark:text-[#E2E8F0]">
              {t.dashboard.quickCashbookShort}
            </span>
          </button>

          <button
            type="button"
            disabled={unpaidOrPartialTotal === 0}
            onClick={() => void handleCopyUnpaidList()}
            className={`ns-press group flex flex-col items-center justify-center gap-1 text-center ${
              unpaidOrPartialTotal === 0 ? 'opacity-45' : ''
            }`}
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#E6ECFB] text-[#0B3D91] transition-transform group-hover:scale-105 dark:bg-[#122846] dark:text-[#00A3D9]">
              <FontAwesomeIcon
                icon={copiedUnpaid ? faCheck : faPaperPlane}
                className="h-[17px] w-[17px]"
                aria-hidden="true"
              />
            </span>
            <span className="text-[11.5px] font-medium text-[#07152A] sm:text-xs dark:text-[#E2E8F0]">
              {copiedUnpaid ? t.dashboard.quickCopiedShort : t.dashboard.quickRemindShort}
            </span>
          </button>
        </div>
      </div>

      {/* ZONE 3: Riviera Bento Mosaic (PROGRES & TREN + SALDO KAS WIFI) */}
      <div ref={summarySentinelRef} className="grid grid-cols-1 gap-2.5 lg:grid-cols-12 lg:gap-3">
        {/* Left Bento (lg:col-span-6): Riviera Surface with Ring + Slim 6-Month Bars + Terkumpul/Sisa + 4 Symmetric Status Pills */}
        <section
          aria-label={t.dashboard.progressTrendTitle}
          className="ns-card-riviera flex flex-col justify-between rounded-[22px] p-3.5 sm:p-4 lg:col-span-6"
        >
          {/* Header Row */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="font-sans text-[11px] font-medium tracking-[0.06em] text-[#1F6AA6] uppercase dark:text-[#00A3D9]">
                {t.dashboard.progressTrendTitle}
              </h2>
              {activeTrendBar && (
                <span className="text-[11px] font-normal tabular-nums text-[#475569] dark:text-[#94A3B8]">
                  • {activeTrendBar.shortMonth}:{' '}
                  {formatCompactRupiah(activeTrendBar.collected, language)}
                </span>
              )}
            </div>
            <span
              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                isFullyPaid
                  ? 'bg-[#059669] text-white dark:bg-[#10B981] dark:font-bold dark:text-[#07152A]'
                  : 'bg-white/85 text-[#0B3D91] dark:bg-[#0E2038] dark:text-[#00A3D9]'
              }`}
            >
              {stats.paidCount}/{payments.length} {t.dashboard.statusPaid}
            </span>
          </div>

          {/* Middle Row: Compact Ring Gauge + Slim Inline 6-Month Bar Chart */}
          <div className="mt-2 flex items-center gap-3 sm:mt-2.5 sm:gap-4">
            <div
              role="progressbar"
              aria-valuenow={stats.progressPct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={t.dashboard.progressAriaLabel}
              className="relative flex h-[54px] w-[54px] shrink-0 items-center justify-center sm:h-[60px] sm:w-[60px]"
            >
              <svg viewBox="0 0 60 60" className="h-full w-full -rotate-90" aria-hidden="true">
                <circle
                  cx="30"
                  cy="30"
                  r={RING_RADIUS}
                  fill="none"
                  className="stroke-[#1F6AA6]/15 dark:stroke-[#85CED1]/15"
                  strokeWidth="5.5"
                />
                <circle
                  cx="30"
                  cy="30"
                  r={RING_RADIUS}
                  fill="none"
                  className={
                    isFullyPaid
                      ? 'stroke-[#059669] dark:stroke-[#10B981]'
                      : 'stroke-[#0B3D91] dark:stroke-[#00A3D9]'
                  }
                  strokeWidth="5.5"
                  strokeLinecap="round"
                  strokeDasharray={RING_CIRCUMFERENCE}
                  strokeDashoffset={ringDashOffset}
                  style={{ transition: 'stroke-dashoffset 280ms cubic-bezier(0.22, 1, 0.36, 1)' }}
                />
              </svg>
              <span
                className={`font-display absolute text-[16px] leading-none font-extrabold tabular-nums sm:text-[17px] ${
                  isFullyPaid
                    ? 'text-[#059669] dark:text-[#10B981]'
                    : 'text-[#07152A] dark:text-white'
                }`}
              >
                {animatedProgressPct}%
              </span>
            </div>

            <div
              aria-label={t.dashboard.trendTitle}
              className="flex h-[46px] flex-1 items-end gap-1 sm:h-[54px] sm:gap-1.5"
            >
              {trendBars.map((bar) => {
                const isActive = bar.isCurrent || hoveredTrendId === bar.id
                return (
                  <button
                    key={bar.id}
                    type="button"
                    onClick={() => setHoveredTrendId(bar.id)}
                    onMouseEnter={() => setHoveredTrendId(bar.id)}
                    onMouseLeave={() => setHoveredTrendId(null)}
                    onFocus={() => setHoveredTrendId(bar.id)}
                    onBlur={() => setHoveredTrendId(null)}
                    aria-label={`${bar.shortMonth}: ${formatRupiah(bar.collected)}`}
                    className="group flex h-full flex-1 flex-col items-center justify-end gap-1"
                  >
                    <div className="flex w-full flex-1 items-end justify-center">
                      {bar.collected === 0 ? (
                        <div
                          className={`mx-auto h-1.5 w-3 rounded-full transition-colors ${
                            isActive
                              ? 'bg-[#0B3D91]/55 dark:bg-[#00A3D9]/75'
                              : 'bg-[#1F6AA6]/18 group-hover:bg-[#1F6AA6]/35 dark:bg-[#85CED1]/18 dark:group-hover:bg-[#00A3D9]/35'
                          }`}
                        />
                      ) : (
                        <div
                          className={`mx-auto w-3 rounded-t-md transition-all duration-200 sm:w-3.5 ${
                            isActive
                              ? 'bg-gradient-to-t from-[#0B3D91] to-[#1F6AA6] dark:from-[#1F6AA6] dark:to-[#00A3D9]'
                              : 'bg-[#1F6AA6]/30 group-hover:bg-[#1F6AA6]/55 dark:bg-[#00A3D9]/28 dark:group-hover:bg-[#00A3D9]/55'
                          }`}
                          style={{ height: `${bar.heightPct}%` }}
                        />
                      )}
                    </div>
                    <span
                      className={`text-[10px] leading-none font-normal ${
                        isActive
                          ? 'font-semibold text-[#0B3D91] dark:text-[#00A3D9]'
                          : 'text-[#475569] dark:text-[#94A3B8]'
                      }`}
                    >
                      {bar.shortMonth}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Monthly Collection Summary (Terkumpul Emerald & Sisa Halftone Pink) */}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs font-normal tabular-nums text-[#475569] dark:text-[#94A3B8]">
            <span>
              {t.dashboard.collectedLabel}{' '}
              <strong className="font-semibold text-[#059669] dark:text-[#10B981]">
                {formatRupiah(stats.totalCollected)}
              </strong>
            </span>
            <span>
              {t.dashboard.outstandingLabel}{' '}
              <strong className="font-semibold text-[#D9267B] dark:text-[#FF5CAE]">
                {formatRupiah(stats.remaining)}
              </strong>
            </span>
          </div>

          {/* Bottom Symmetric Status Sub-Cards: Belum | Cicil | Lunas | Telat */}
          <div
            role="group"
            aria-label={language === 'en' ? 'Status breakdown' : 'Rincian status'}
            className="mt-2 grid grid-cols-4 gap-1.5 border-t border-[#1F6AA6]/12 pt-2 dark:border-[#00A3D9]/15"
          >
            {microStatusPills.map((pill) => {
              const selected = trackerFilter === pill.id
              return (
                <button
                  key={pill.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => jumpToFilter(pill.id)}
                  className={`ns-press flex flex-col items-center justify-center rounded-xl px-1.5 py-2 text-center transition-colors ${
                    selected
                      ? pill.activeRing
                      : 'bg-white/80 hover:bg-white dark:bg-[#0E2038]/80 dark:hover:bg-[#0E2038]'
                  }`}
                >
                  <span
                    className={`font-display text-[19px] leading-none font-extrabold tabular-nums sm:text-[20px] ${pill.accentText}`}
                  >
                    {pill.count}
                  </span>
                  <span className="mt-0.5 truncate text-[11px] font-medium text-[#475569] dark:text-[#94A3B8]">
                    {pill.label}
                  </span>
                </button>
              )
            })}
          </div>
        </section>

        {/* Right Bento (lg:col-span-6): Riviera Surface (SALDO KAS WIFI Only) */}
        <section
          aria-label={t.dashboard.cashCardTitle}
          className="ns-card-riviera flex flex-col justify-between rounded-[22px] p-3.5 sm:p-4 lg:col-span-6"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-medium tracking-[0.06em] text-[#1F6AA6] uppercase dark:text-[#00A3D9]">
              {t.dashboard.cashCardTitle}
            </p>
            <button
              type="button"
              onClick={onGoToLedger}
              aria-label={t.dashboard.openCashbook}
              className="ns-press relative inline-flex h-5 w-5 shrink-0 items-center justify-center text-[#1F6AA6]/80 after:absolute after:-inset-2.5 hover:text-[#0B3D91] dark:text-[#00A3D9]/80 dark:hover:text-[#00A3D9]"
            >
              <FontAwesomeIcon
                icon={faArrowUpRightFromSquare}
                className="h-[14px] w-[14px]"
                aria-hidden="true"
              />
            </button>
          </div>

          <div className="mt-1.5 flex flex-wrap items-end justify-between gap-2 lg:mt-0 lg:flex-1 lg:flex-col lg:items-start lg:justify-between">
            <div className="min-w-0 lg:my-3">
              <p className="font-display truncate text-3xl leading-[1.02] font-black tracking-[-0.025em] tabular-nums text-[#07152A] sm:text-4xl dark:text-white">
                {formatRupiah(animatedCashBalance)}
              </p>
              <p className="mt-1 truncate text-xs font-normal text-[#475569] dark:text-[#94A3B8]">
                {language === 'en'
                  ? 'Net cash & rounding surplus'
                  : 'Kas bersih & surplus pembulatan'}
              </p>
            </div>

            <button
              type="button"
              onClick={onGoToLedger}
              className="ns-press relative inline-flex h-8 w-fit shrink-0 items-center rounded-full bg-[#07152A] px-4 text-xs font-semibold text-white after:absolute after:-inset-y-1.5 after:inset-x-0 hover:bg-[#0B3D91] dark:bg-[#00A3D9] dark:font-bold dark:text-[#07152A] dark:hover:bg-[#38BDF8]"
            >
              {t.dashboard.openCashbook}
            </button>
          </div>
        </section>
      </div>

      {/* Dismissible Due Date Reminder Strip */}
      {showDueBanner && (
        <section
          aria-label={language === 'en' ? 'Due date reminder' : 'Pengingat jatuh tempo'}
          className="ns-alert-pink flex items-center justify-between gap-2 rounded-2xl py-2 pr-2 pl-3.5 text-xs font-medium text-[#D9267B] dark:text-[#FF5CAE]"
        >
          <span className="truncate">
            {t.dashboard.dueBannerPrefix} {settings.defaultDueDay} • {dueSummary.urgentCount}{' '}
            {t.dashboard.dueBannerOverdue}
          </span>
          <div className="flex shrink-0 items-center gap-1">
            {dueSummary.urgentCount > 0 && (
              <button
                type="button"
                aria-pressed={trackerFilter === 'due_urgent'}
                onClick={() => jumpToFilter('due_urgent')}
                className="ns-press inline-flex min-h-8 items-center rounded-full bg-[#D9267B] px-3 text-[11px] font-semibold text-white hover:bg-[#BE186A] dark:bg-[#FF5CAE] dark:font-bold dark:text-[#07152A]"
              >
                Filter ({dueSummary.urgentCount})
              </button>
            )}
            <button
              type="button"
              onClick={() => void onToggleDueReminder(false)}
              aria-label={
                language === 'en' ? 'Hide due reminder' : 'Sembunyikan pengingat jatuh tempo'
              }
              className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[#D9267B] hover:bg-[#FF5CAE]/15 dark:text-[#FF5CAE]"
            >
              <FontAwesomeIcon icon={faXmark} className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </section>
      )}

      {/* ZONE 4: Floating Transaction-Style Member Billing List (NO Giant Outer White Wrapper Card) */}
      <section
        ref={trackerSectionRef}
        aria-label={language === 'en' ? 'Member billing tracker' : 'Daftar penagihan peserta'}
        className="scroll-mt-24 space-y-2.5 pt-0.5"
      >
        {/* Clean Floating Toolbar Directly on Canvas */}
        <div className="space-y-2">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center justify-between gap-2 sm:justify-start">
              <div className="flex items-center gap-2">
                <h2 className="font-display text-2xl font-extrabold text-[#07152A] dark:text-white">
                  {t.dashboard.membersSectionTitle}
                </h2>
                <span className="rounded-full bg-[#E6ECFB] px-2.5 py-0.5 text-xs font-semibold tabular-nums text-[#0B3D91] dark:bg-[#122846] dark:text-[#00A3D9]">
                  {filteredPayments.length}
                </span>
              </div>

              {unpaidOrPartialTotal > 0 && (
                <button
                  type="button"
                  onClick={() => void handleCopyUnpaidList()}
                  className="ns-press inline-flex h-8 items-center gap-1.5 rounded-full border border-[#07152A]/[0.08] bg-white px-3 text-[11px] font-medium text-[#07152A] sm:hidden dark:border-[#85CED1]/[0.12] dark:bg-[#0E2038] dark:text-white"
                >
                  <FontAwesomeIcon
                    icon={copiedUnpaid ? faCheck : faCopy}
                    className={`h-3 w-3 ${
                      copiedUnpaid ? 'text-[#059669] dark:text-[#10B981]' : 'opacity-70'
                    }`}
                    aria-hidden="true"
                  />
                  <span>
                    {copiedUnpaid ? t.dashboard.copiedUnpaidList : t.dashboard.copyUnpaidList}
                  </span>
                </button>
              )}
            </div>

            <div className="relative sm:w-72">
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
                placeholder={t.dashboard.searchPlaceholder}
                aria-label={t.dashboard.searchPlaceholder}
                className="h-9 w-full rounded-xl border border-[#07152A]/[0.08] bg-white pr-8 pl-9 text-xs font-normal text-[#07152A] placeholder:text-[#64748B] sm:h-10 dark:border-[#85CED1]/[0.12] dark:bg-[#0E2038] dark:text-white dark:placeholder:text-[#94A3B8]"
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
          </div>

          {/* Horizontal Filter Pills + Desktop Copy Unpaid */}
          <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
            <div
              className="ns-no-scrollbar flex items-center gap-1 overflow-x-auto pb-0.5 sm:flex-wrap sm:gap-1.5 sm:overflow-visible sm:pb-0"
              role="group"
              aria-label={language === 'en' ? 'Payment status filter' : 'Filter status pembayaran'}
            >
              {(
                [
                  { id: 'all', label: t.dashboard.filterAll, count: payments.length },
                  { id: 'unpaid', label: t.dashboard.filterUnpaid, count: stats.unpaidCount },
                  { id: 'partial', label: t.dashboard.filterPartial, count: stats.partialCount },
                  { id: 'paid', label: t.dashboard.filterPaid, count: stats.paidCount },
                  ...(dueReminderEnabled
                    ? [
                        {
                          id: 'due_urgent' as const,
                          label: t.dashboard.filterOverdue,
                          count: dueSummary.urgentCount,
                        },
                      ]
                    : []),
                ] as { id: TrackerFilter; label: string; count: number }[]
              ).map((tab) => {
                const selected = trackerFilter === tab.id
                const isOverdueTab = tab.id === 'due_urgent'
                return (
                  <button
                    key={tab.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setTrackerFilter(tab.id)}
                    className={`ns-press inline-flex h-8 shrink-0 items-center gap-1 rounded-full px-2.5 text-xs tabular-nums whitespace-nowrap transition-colors sm:gap-1.5 sm:px-3 ${
                      selected
                        ? isOverdueTab
                          ? 'bg-[#D9267B] font-semibold text-white dark:bg-[#FF5CAE] dark:font-bold dark:text-[#07152A]'
                          : 'bg-[#07152A] font-semibold text-white dark:bg-[#00A3D9] dark:font-bold dark:text-[#07152A]'
                        : isOverdueTab
                          ? 'bg-[#FF5CAE]/12 font-medium text-[#D9267B] hover:bg-[#FF5CAE]/20 dark:bg-[#FF5CAE]/15 dark:text-[#FF5CAE]'
                          : 'border border-[#07152A]/[0.07] bg-white font-medium text-[#475569] hover:text-[#07152A] dark:border-[#85CED1]/[0.10] dark:bg-[#0E2038] dark:text-[#94A3B8] dark:hover:text-white'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span className="opacity-75">{tab.count}</span>
                  </button>
                )
              })}
            </div>

            {unpaidOrPartialTotal > 0 && (
              <button
                type="button"
                onClick={() => void handleCopyUnpaidList()}
                className="ns-press hidden h-8 shrink-0 items-center gap-1.5 rounded-full border border-[#07152A]/[0.08] bg-white px-3 text-xs font-medium text-[#07152A] hover:bg-[#EEF6FF] sm:inline-flex dark:border-[#85CED1]/[0.12] dark:bg-[#0E2038] dark:text-white dark:hover:bg-[#122846]"
              >
                <FontAwesomeIcon
                  icon={copiedUnpaid ? faCheck : faCopy}
                  className={`h-3 w-3 ${
                    copiedUnpaid ? 'text-[#059669] dark:text-[#10B981]' : 'opacity-70'
                  }`}
                  aria-hidden="true"
                />
                <span className={copiedUnpaid ? 'text-[#059669] dark:text-[#10B981]' : ''}>
                  {copiedUnpaid ? t.dashboard.copiedUnpaidList : t.dashboard.copyUnpaidList}
                </span>
              </button>
            )}
          </div>

          {/* Integrated Quick Remind Strip Directly on Canvas */}
          {quickRemindItems.length > 0 && (
            <div className="ns-no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
              <span className="inline-flex shrink-0 items-center gap-1.5 text-[11px] font-medium text-[#475569] dark:text-[#94A3B8]">
                <FontAwesomeIcon
                  icon={faPaperPlane}
                  className="h-3 w-3 text-[#0B3D91] dark:text-[#00A3D9]"
                  aria-hidden="true"
                />
                <span>{t.dashboard.quickRemindLabel}</span>
              </span>
              {quickRemindItems.slice(0, 5).map((item) => (
                <a
                  key={item.id}
                  href={item.waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => handleExternalLinkClick(e, item.waUrl)}
                  className="ns-press inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-[#07152A]/[0.07] bg-white px-2.5 text-[11.5px] font-medium text-[#07152A] hover:border-[#1F6AA6]/35 dark:border-[#85CED1]/[0.10] dark:bg-[#0E2038] dark:text-white dark:hover:border-[#00A3D9]/40"
                >
                  <span
                    aria-hidden="true"
                    className={`h-1.5 w-1.5 rounded-full ${
                      item.isUrgent
                        ? 'bg-[#D9267B] dark:bg-[#FF5CAE]'
                        : item.isPartial
                          ? 'bg-[#D97706] dark:bg-[#FBBF24]'
                          : 'bg-[#475569] dark:bg-[#94A3B8]'
                    }`}
                  />
                  <span>
                    {item.nickname} • {item.shortDue}
                  </span>
                </a>
              ))}
            </div>
          )}
        </div>

        {/* Empty State or Individual Floating Participant Card Rows */}
        {members.length === 0 ? (
          <div className="ns-card rounded-[20px] px-5 py-12 text-center">
            <div className="mx-auto inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-[#E6ECFB] text-[#0B3D91] dark:bg-[#122846] dark:text-[#00A3D9]">
              <FontAwesomeIcon icon={faWallet} className="h-5 w-5" aria-hidden="true" />
            </div>
            <h3 className="font-display mt-3 text-xl font-extrabold text-[#07152A] dark:text-white">
              {t.dashboard.emptyTitle}
            </h3>
            <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed font-normal text-[#475569] dark:text-[#94A3B8]">
              {t.dashboard.emptyDesc}
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={onOpenQuickAdd}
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
          </div>
        ) : filteredPayments.length === 0 ? (
          <div className="ns-card rounded-[20px] px-5 py-10 text-center">
            <p className="text-sm font-normal text-[#475569] dark:text-[#94A3B8]">
              {t.dashboard.emptyFilter}
            </p>
            {trackerFilter !== 'all' && (
              <button
                type="button"
                onClick={() => setTrackerFilter('all')}
                className="ns-press mt-3 inline-flex min-h-10 items-center rounded-full bg-[#07152A] px-4 text-xs font-semibold text-white hover:bg-[#0B3D91] dark:bg-[#00A3D9] dark:font-bold dark:text-[#07152A] dark:hover:bg-[#38BDF8]"
              >
                {t.dashboard.showAll}
              </button>
            )}
          </div>
        ) : (
          <ul>
            {filteredPayments.map((payment) => {
              const member = memberMap.get(payment.memberId)
              const dueEval = dueEvaluationMap.get(payment.id)
              const remaining = Math.max(0, payment.calculatedAmount - payment.paidAmount)
              const displayName =
                member?.nickname ||
                member?.fullName ||
                (language === 'en' ? 'Removed member' : 'Anggota terhapus')
              const amountToBill =
                payment.status === 'partial' ? remaining : payment.calculatedAmount
              const institution = member?.divisionOrRoom.trim() ?? ''
              const periodLabel = activePeriod ? formatPeriodLabel(activePeriod.id, language) : ''

              const waUrl =
                member && activePeriod && dueEval
                  ? buildWhatsAppUrl(
                      member.whatsapp,
                      settings.waTemplate,
                      {
                        nama: displayName,
                        bulan: periodLabel,
                        nominal: formatNumberId(amountToBill),
                        jatuhTempo: dueEval.formattedDueDate,
                        rekening: settings.paymentInfo,
                      },
                      language,
                    )
                  : null

              const isEditingPartial = editingPartialId === payment.id
              const isEditingWa = member ? editingWaMemberId === member.id : false

              const activeSegmentIndex =
                isEditingPartial || payment.status === 'partial'
                  ? 1
                  : payment.status === 'paid'
                    ? 2
                    : 0

              const isUrgentDue =
                dueReminderEnabled &&
                payment.status !== 'paid' &&
                dueEval &&
                (dueEval.category === 'overdue' || dueEval.category === 'today')

              const statusIcon =
                payment.status === 'paid'
                  ? faCircleCheck
                  : payment.status === 'partial'
                    ? faCircleHalfStroke
                    : isUrgentDue
                      ? faTriangleExclamation
                      : faClock

              const iconSquircleClass =
                payment.status === 'paid'
                  ? 'bg-[#059669]/10 text-[#059669] dark:bg-[#10B981]/15 dark:text-[#10B981]'
                  : payment.status === 'partial'
                    ? 'bg-[#D97706]/10 text-[#D97706] dark:bg-[#FBBF24]/15 dark:text-[#FBBF24]'
                    : isUrgentDue
                      ? 'bg-[#FF5CAE]/12 text-[#D9267B] dark:bg-[#FF5CAE]/15 dark:text-[#FF5CAE]'
                      : 'bg-[#ECF5F7] text-[#475569] dark:bg-[#122846] dark:text-[#94A3B8]'

              return (
                <li
                  key={payment.id}
                  className="ns-card mb-2.5 rounded-[18px] p-3.5 transition-colors hover:border-[#1F6AA6]/30 dark:hover:border-[#00A3D9]/35"
                >
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                    {/* Left: 40x40px Solid Status Icon Squircle (Zero Human Avatars) + Darker Grotesque 800 Name + Org */}
                    <div className="flex min-w-0 flex-1 items-center justify-between gap-2.5">
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          aria-hidden="true"
                          className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${iconSquircleClass}`}
                        >
                          <FontAwesomeIcon icon={statusIcon} className="h-[17px] w-[17px]" />
                        </span>

                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="font-display truncate text-[17px] leading-[1.08] font-extrabold text-[#07152A] dark:text-white">
                              {member?.fullName ??
                                (language === 'en' ? 'Unknown member' : 'Anggota tidak ditemukan')}
                            </p>
                            {dueReminderEnabled && dueEval && (
                              <span
                                className={`inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-medium ${
                                  payment.status !== 'paid' &&
                                  (dueEval.category === 'overdue' || dueEval.category === 'today')
                                    ? 'bg-[#FF5CAE]/12 text-[#D9267B] dark:bg-[#FF5CAE]/15 dark:text-[#FF5CAE]'
                                    : dueEval.isCustom
                                      ? 'bg-[#E6ECFB] text-[#0B3D91] dark:bg-[#122846] dark:text-[#00A3D9]'
                                      : 'bg-[#EEF6FF] text-[#475569] dark:bg-[#0A1A30] dark:text-[#94A3B8]'
                                }`}
                              >
                                {payment.status !== 'paid' &&
                                (dueEval.category === 'overdue' || dueEval.category === 'today')
                                  ? dueEval.badgeLabel
                                  : dueEval.isCustom
                                    ? `${t.dashboard.dueCustom} ${dueEval.effectiveDay}`
                                    : `${t.dashboard.dueDefault} ${dueEval.effectiveDay}`}
                              </span>
                            )}
                          </div>
                          {institution && (
                            <p className="mt-0.5 truncate text-xs font-normal text-[#475569] dark:text-[#94A3B8]">
                              {institution}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Mobile Right-Aligned Amount (Sisa shown ONLY when status === 'partial') */}
                      <div className="shrink-0 text-right lg:hidden">
                        <p className="font-display text-[19px] leading-none font-extrabold tabular-nums text-[#07152A] dark:text-white">
                          {payment.status === 'partial'
                            ? formatRupiah(payment.paidAmount)
                            : formatRupiah(payment.calculatedAmount)}
                        </p>
                        {payment.status === 'partial' && remaining > 0 ? (
                          <p className="mt-0.5 text-[11px] font-medium tabular-nums text-[#D9267B] dark:text-[#FF5CAE]">
                            {t.dashboard.remainingLabel} {formatRupiah(remaining)}
                          </p>
                        ) : payment.status === 'paid' && payment.paidAt ? (
                          <p className="mt-0.5 text-[11px] font-normal tabular-nums text-[#059669] dark:text-[#10B981]">
                            {formatShortDate(payment.paidAt, language)}
                          </p>
                        ) : null}
                      </div>
                    </div>

                    {/* Right: Desktop Amount + Solid Non-Glass Segmented Pill + Solid Tagih WA / Ghost + No. WA */}
                    <div className="flex flex-wrap items-center justify-between gap-2.5 lg:shrink-0 lg:justify-end">
                      <div className="hidden min-w-[116px] text-right lg:block">
                        <p className="font-display text-[19px] leading-none font-extrabold tabular-nums text-[#07152A] dark:text-white">
                          {payment.status === 'partial'
                            ? formatRupiah(payment.paidAmount)
                            : formatRupiah(payment.calculatedAmount)}
                        </p>
                        {payment.status === 'partial' && remaining > 0 ? (
                          <p className="mt-0.5 text-[11px] font-medium tabular-nums text-[#D9267B] dark:text-[#FF5CAE]">
                            {t.dashboard.remainingLabel} {formatRupiah(remaining)}
                          </p>
                        ) : payment.status === 'paid' && payment.paidAt ? (
                          <p className="mt-0.5 text-[11px] font-normal tabular-nums text-[#059669] dark:text-[#10B981]">
                            {formatShortDate(payment.paidAt, language)}
                          </p>
                        ) : null}
                      </div>

                      {/* Solid Non-Glass Segmented Status Pill (Belum | Cicil | Lunas) */}
                      <div
                        role="group"
                        aria-label={`${language === 'en' ? 'Payment status' : 'Status bayar'} ${member?.fullName ?? ''}`}
                        className="relative grid grid-cols-3 items-center rounded-xl border border-[#0B3D91]/[0.10] bg-[#EEF6FF] p-1 dark:border-white/[0.08] dark:bg-[#0A1A30]"
                      >
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute top-1 bottom-1 left-1 w-[calc((100%-8px)/3)] rounded-lg bg-white shadow-2xs dark:bg-[#173256]"
                          style={{
                            transform: `translate3d(${activeSegmentIndex * 100}%, 0, 0)`,
                            transition: 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)',
                          }}
                        />

                        <button
                          type="button"
                          aria-pressed={activeSegmentIndex === 0}
                          onClick={() => {
                            setEditingPartialId(null)
                            void onUpdatePayment(payment, 0, 'unpaid')
                          }}
                          className={`relative z-10 inline-flex min-h-8 items-center justify-center gap-1 rounded-lg px-2.5 text-[11.5px] transition-colors ${
                            activeSegmentIndex === 0
                              ? 'font-semibold text-[#07152A] dark:text-white'
                              : 'font-normal text-[#475569] hover:text-[#07152A] dark:text-[#94A3B8] dark:hover:text-white'
                          }`}
                        >
                          {activeSegmentIndex === 0 && (
                            <span
                              aria-hidden="true"
                              className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#475569] dark:bg-[#94A3B8]"
                            />
                          )}
                          <span>{t.dashboard.statusUnpaid}</span>
                        </button>

                        <button
                          type="button"
                          aria-pressed={activeSegmentIndex === 1}
                          onClick={() => startPartialEdit(payment)}
                          className={`relative z-10 inline-flex min-h-8 items-center justify-center gap-1 rounded-lg px-2.5 text-[11.5px] transition-colors ${
                            activeSegmentIndex === 1
                              ? 'font-semibold text-[#07152A] dark:text-white'
                              : 'font-normal text-[#475569] hover:text-[#07152A] dark:text-[#94A3B8] dark:hover:text-white'
                          }`}
                        >
                          {activeSegmentIndex === 1 && (
                            <span
                              aria-hidden="true"
                              className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#D97706] dark:bg-[#FBBF24]"
                            />
                          )}
                          <span>{t.dashboard.statusPartial}</span>
                        </button>

                        <button
                          type="button"
                          aria-pressed={activeSegmentIndex === 2}
                          onClick={() => {
                            setEditingPartialId(null)
                            void onUpdatePayment(
                              payment,
                              payment.calculatedAmount,
                              'paid',
                              payment.notes,
                            )
                          }}
                          className={`relative z-10 inline-flex min-h-8 items-center justify-center gap-1 rounded-lg px-2.5 text-[11.5px] transition-colors ${
                            activeSegmentIndex === 2
                              ? 'font-semibold text-[#07152A] dark:text-white'
                              : 'font-normal text-[#475569] hover:text-[#07152A] dark:text-[#94A3B8] dark:hover:text-white'
                          }`}
                        >
                          {activeSegmentIndex === 2 && (
                            <span
                              aria-hidden="true"
                              className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#059669] dark:bg-[#10B981]"
                            />
                          )}
                          <span>{t.dashboard.statusPaid}</span>
                        </button>
                      </div>

                      {/* Solid Tagih WA Button or Calm Ghost + No. WA Button */}
                      <div className="flex min-w-[92px] justify-end">
                        {payment.status === 'paid' ? null : waUrl ? (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => handleExternalLinkClick(e, waUrl)}
                            className="ns-press inline-flex min-h-9 items-center justify-center gap-1.5 rounded-full bg-[#07152A] px-3.5 text-xs font-semibold text-white hover:bg-[#0B3D91] dark:bg-[#00A3D9] dark:font-bold dark:text-[#07152A] dark:hover:bg-[#38BDF8]"
                          >
                            <FontAwesomeIcon
                              icon={faPaperPlane}
                              className="h-3 w-3"
                              aria-hidden="true"
                            />
                            <span>{t.dashboard.remindWa}</span>
                          </a>
                        ) : member && isEditingWa ? (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="tel"
                              value={quickWaInput}
                              placeholder="08..."
                              aria-label={`${t.dashboard.addWaGhost} ${member.fullName}`}
                              onChange={(e) => setQuickWaInput(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault()
                                  void saveQuickWa(member.id)
                                } else if (e.key === 'Escape') {
                                  setEditingWaMemberId(null)
                                }
                              }}
                              className="ns-well h-9 w-28 rounded-xl px-2.5 font-mono-tech text-xs text-[#07152A] dark:text-white"
                            />
                            <button
                              type="button"
                              onClick={() => void saveQuickWa(member.id)}
                              className="ns-press inline-flex h-9 items-center rounded-xl bg-[#07152A] px-2.5 text-xs font-semibold text-white hover:bg-[#0B3D91] dark:bg-[#00A3D9] dark:font-bold dark:text-[#07152A] dark:hover:bg-[#38BDF8]"
                            >
                              OK
                            </button>
                          </div>
                        ) : member ? (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingWaMemberId(member.id)
                              setQuickWaInput(member.whatsapp || '')
                            }}
                            className="ns-press inline-flex min-h-9 items-center rounded-full px-3 text-xs font-medium text-[#475569] hover:bg-[#EEF6FF] hover:text-[#07152A] dark:text-[#94A3B8] dark:hover:bg-[#122846] dark:hover:text-white"
                          >
                            {t.dashboard.addWaGhost}
                          </button>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  {/* Inline Partial (Cicil) Payment Form */}
                  {isEditingPartial && (
                    <div className="ns-alert-amber ns-modal-panel mt-3 flex flex-wrap items-end gap-2.5 rounded-2xl p-3">
                      <div>
                        <label
                          htmlFor={`dp-amount-${payment.id}`}
                          className="block text-[11px] font-medium text-[#B45309] dark:text-[#FBBF24]"
                        >
                          {t.dashboard.dpAmountLabel}
                        </label>
                        <input
                          id={`dp-amount-${payment.id}`}
                          type="text"
                          inputMode="numeric"
                          value={partialAmountInput}
                          placeholder="15000"
                          onChange={(e) =>
                            setPartialAmountInput(e.target.value.replace(/[^\d]/g, ''))
                          }
                          className="mt-1 h-10 w-32 rounded-xl border border-[#07152A]/12 bg-white px-3 text-sm font-semibold tabular-nums text-[#07152A] dark:border-white/12 dark:bg-[#0A1A30] dark:text-white"
                        />
                      </div>
                      <div className="min-w-[140px] flex-1">
                        <label
                          htmlFor={`dp-notes-${payment.id}`}
                          className="block text-[11px] font-medium text-[#B45309] dark:text-[#FBBF24]"
                        >
                          {t.dashboard.dpNotesLabel}
                        </label>
                        <input
                          id={`dp-notes-${payment.id}`}
                          type="text"
                          value={partialNotesInput}
                          placeholder={language === 'en' ? 'Installment 1' : 'Cicilan tahap 1'}
                          onChange={(e) => setPartialNotesInput(e.target.value)}
                          className="mt-1 h-10 w-full rounded-xl border border-[#07152A]/12 bg-white px-3 text-sm font-normal text-[#07152A] dark:border-white/12 dark:bg-[#0A1A30] dark:text-white"
                        />
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void commitPartialPayment(payment)}
                          className="ns-press inline-flex h-10 items-center rounded-full bg-[#07152A] px-4 text-xs font-semibold text-white hover:bg-[#0B3D91] dark:bg-[#00A3D9] dark:font-bold dark:text-[#07152A] dark:hover:bg-[#38BDF8]"
                        >
                          {t.dashboard.dpSave}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingPartialId(null)}
                          className="ns-press inline-flex h-10 items-center rounded-full border border-[#07152A]/12 bg-white px-3 text-xs font-medium text-[#475569] dark:border-[#85CED1]/16 dark:bg-[#0E2038] dark:text-[#94A3B8]"
                        >
                          {t.header.cancel}
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </section>

      {/* Portaled Bill & Rounding Modal (z-[70]) */}
      {billEditorOpen &&
        activePeriod &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-bill-dialog-title"
            onClick={(e) => {
              if (e.target === e.currentTarget) setBillEditorOpen(false)
            }}
            className="ns-modal-backdrop fixed inset-0 z-[70] flex items-center justify-center bg-[#07152A]/80 p-4"
          >
            <div
              ref={billDialogRef}
              className="ns-card ns-modal-panel w-full max-w-sm rounded-[24px] p-5 shadow-2xl"
            >
              <div className="mb-3.5 flex items-center justify-between">
                <h3
                  id="edit-bill-dialog-title"
                  className="font-display text-xl font-extrabold text-[#07152A] dark:text-white"
                >
                  {t.dashboard.editBillTitle}
                </h3>
                <button
                  type="button"
                  onClick={() => setBillEditorOpen(false)}
                  aria-label={language === 'en' ? 'Close dialog' : 'Tutup dialog'}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#EEF6FF] text-[#475569] hover:text-[#07152A] dark:bg-[#0A1A30] dark:text-[#94A3B8] dark:hover:text-white"
                >
                  <FontAwesomeIcon icon={faXmark} className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <form onSubmit={(e) => void handleBillSubmit(e)} className="space-y-3">
                <div>
                  <label
                    htmlFor="hero-bill-input"
                    className="block text-[11px] font-medium text-[#475569] dark:text-[#94A3B8]"
                  >
                    {t.dashboard.totalBillLabel} (Rp)
                  </label>
                  <div className="mt-1.5 flex gap-2">
                    <input
                      id="hero-bill-input"
                      type="text"
                      inputMode="numeric"
                      placeholder="350000"
                      value={billInput}
                      onChange={(e) =>
                        setBillDraft({
                          periodKey: activePeriodKey,
                          value: e.target.value.replace(/[^\d]/g, ''),
                        })
                      }
                      className="ns-well h-11 flex-1 rounded-xl px-3.5 text-sm font-semibold tabular-nums text-[#07152A] dark:text-white"
                    />
                    <button
                      type="submit"
                      disabled={savingConfig}
                      className="ns-press ns-disabled-btn inline-flex h-11 shrink-0 items-center rounded-full bg-[#07152A] px-5 text-xs font-semibold text-white hover:bg-[#0B3D91] dark:bg-[#00A3D9] dark:font-bold dark:text-[#07152A] dark:hover:bg-[#38BDF8]"
                    >
                      {t.dashboard.apply}
                    </button>
                  </div>
                </div>

                <div className="border-t border-[#07152A]/[0.07] pt-3 dark:border-[#85CED1]/[0.10]">
                  <span className="block text-[11px] font-medium text-[#475569] dark:text-[#94A3B8]">
                    {language === 'en' ? 'Rounding Step' : 'Pembulatan per Orang'}
                  </span>
                  <div className="ns-well mt-1.5 grid grid-cols-3 rounded-xl p-1">
                    {([0, 500, 1000] as RoundingStep[]).map((step) => (
                      <button
                        key={step}
                        type="button"
                        aria-pressed={activePeriod.roundingStep === step}
                        onClick={() => void handleRoundingChange(step)}
                        className={`min-h-9 rounded-lg px-2 text-xs tabular-nums transition-colors ${
                          activePeriod.roundingStep === step
                            ? 'bg-[#07152A] font-semibold text-white dark:bg-[#00A3D9] dark:font-bold dark:text-[#07152A]'
                            : 'font-normal text-[#475569] hover:text-[#07152A] dark:text-[#94A3B8] dark:hover:text-white'
                        }`}
                      >
                        {step === 0
                          ? language === 'en'
                            ? 'None'
                            : 'Tanpa'
                          : `Rp ${formatNumberId(step)}`}
                      </button>
                    ))}
                  </div>
                </div>
              </form>
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}
