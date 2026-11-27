import {
  ArrowUpRight,
  Check,
  ChevronDown,
  Copy,
  Pencil,
  Search,
  Upload,
  UserPlus,
  Wallet,
  X,
} from 'lucide-react'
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

const TICK_COUNT = 48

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
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 1024px)').matches : true,
  )
  const [billDraft, setBillDraft] = useState<{ periodKey: string; value: string } | null>(null)
  const [savingConfig, setSavingConfig] = useState(false)
  const [hoveredTrendId, setHoveredTrendId] = useState<string | null>(null)
  const [mobileTrendOpen, setMobileTrendOpen] = useState(false)
  const [showStickySummary, setShowStickySummary] = useState(false)
  const [copiedUnpaid, setCopiedUnpaid] = useState(false)

  const [editingPartialId, setEditingPartialId] = useState<string | null>(null)
  const [partialAmountInput, setPartialAmountInput] = useState('')
  const [partialNotesInput, setPartialNotesInput] = useState('')
  const [editingWaMemberId, setEditingWaMemberId] = useState<string | null>(null)
  const [quickWaInput, setQuickWaInput] = useState('')
  const [todayRef] = useState(() => new Date())

  const trackerSectionRef = useRef<HTMLElement | null>(null)
  const summarySentinelRef = useRef<HTMLElement | null>(null)
  const billEditorContainerRef = useRef<HTMLDivElement | null>(null)
  const mobileBillDialogRef = useRef<HTMLDivElement | null>(null)

  useDialogFocus(billEditorOpen && !isDesktop, mobileBillDialogRef)

  // Track lg breakpoint for Desktop Popover vs Mobile Portal Modal
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)')
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  // Hide Mobile Bottom Dock whenever the Mobile Bill Modal is open
  useEffect(() => {
    onModalOpenChange?.(billEditorOpen && !isDesktop)
    return () => onModalOpenChange?.(false)
  }, [billEditorOpen, isDesktop, onModalOpenChange])

  // Close floating bill editor on Escape (all viewports) or outside click (Desktop popover only)
  useEffect(() => {
    if (!billEditorOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setBillEditorOpen(false)
    }
    const onMouseDown = (e: MouseEvent) => {
      if (!isDesktop) return
      if (
        billEditorContainerRef.current &&
        !billEditorContainerRef.current.contains(e.target as Node)
      ) {
        setBillEditorOpen(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    document.addEventListener('mousedown', onMouseDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('mousedown', onMouseDown)
    }
  }, [billEditorOpen, isDesktop])

  // Reveal compact sticky summary only after scrolling past hero bento
  useEffect(() => {
    const updateSticky = () => {
      const target = summarySentinelRef.current
      if (!target) {
        setShowStickySummary(false)
        return
      }
      if (window.scrollY < 48) {
        setShowStickySummary(false)
        return
      }
      const rect = target.getBoundingClientRect()
      setShowStickySummary(rect.bottom < 84)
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
    const roundingSurplus = Math.max(0, totalTarget - totalBill)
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
      roundingSurplus,
      cashBalance,
      perMemberAmount,
      progressPct,
    }
  }, [activePeriod, payments, cashLedger])

  // Snappy 260ms RAF rolling numbers
  const animatedPerMember = useAnimatedNumber(stats.perMemberAmount, 260)
  const animatedTotalBill = useAnimatedNumber(stats.totalBill, 260)
  const animatedProgressPct = useAnimatedNumber(stats.progressPct, 260)
  const animatedCashBalance = useAnimatedNumber(stats.cashBalance, 260)

  // Real 6-month trend bars ending at activePeriod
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

    const surplusByPeriod = new Map<string, number>()
    for (const entry of cashLedger) {
      if (entry.type !== 'manual_out') {
        surplusByPeriod.set(
          entry.periodId,
          (surplusByPeriod.get(entry.periodId) ?? 0) + entry.amount,
        )
      }
    }

    const rawItems = ids.map((id) => ({
      id,
      shortMonth: formatMonthShortOnly(id, language),
      collected: collectedByPeriod.get(id) ?? 0,
      cashIn: surplusByPeriod.get(id) ?? 0,
      isCurrent: id === anchorId,
    }))

    const maxCollected = Math.max(1, ...rawItems.map((i) => i.collected))
    return rawItems.map((item) => ({
      ...item,
      heightPct:
        item.collected > 0 ? Math.max(24, Math.round((item.collected / maxCollected) * 100)) : 0,
    }))
  }, [activePeriod?.id, allPayments, cashLedger, language])

  const activeTrendBar = useMemo(() => {
    if (hoveredTrendId) {
      const found = trendBars.find((b) => b.id === hoveredTrendId)
      if (found) return found
    }
    return trendBars[trendBars.length - 1]
  }, [trendBars, hoveredTrendId])

  const trendRangeLabel = useMemo(() => {
    if (trendBars.length === 0) return ''
    const first = trendBars[0]
    const last = trendBars[trendBars.length - 1]
    const year = last.id.slice(0, 4)
    return `${first.shortMonth} - ${last.shortMonth} ${year}`
  }, [trendBars])

  // Quick-Remind (Tagih Cepat) chips for unpaid/partial members with WA number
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
          daysRemaining: dueEval.daysRemaining,
          waUrl,
        }
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => a.daysRemaining - b.daysRemaining)
      .slice(0, 6)
  }, [activePeriod, payments, memberMap, dueEvaluationMap, settings.waTemplate, settings.paymentInfo, language])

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
        return `${i + 1}. ${name} - ${prefix} ${formatRupiah(remaining)}`
      }
      return `${i + 1}. ${name} - ${formatRupiah(p.calculatedAmount)}`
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

  const filledTicks = Math.round((stats.progressPct / 100) * TICK_COUNT)
  const isFullyPaid = payments.length > 0 && stats.progressPct === 100
  const unpaidOrPartialTotal = stats.unpaidCount + stats.partialCount

  const jumpToFilter = (filter: TrackerFilter) => {
    setTrackerFilter((prev) => (prev === filter && filter !== 'all' ? 'all' : filter))
    trackerSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }

  const roundingOverline =
    !activePeriod || activePeriod.roundingStep === 0
      ? t.dashboard.roundingOverlineNone
      : `${t.dashboard.roundingOverlinePrefix} ${formatNumberId(activePeriod.roundingStep)}`

  const periodAnimClass =
    periodDirection === 'next'
      ? 'ns-period-next'
      : periodDirection === 'prev'
        ? 'ns-period-prev'
        : ''

  const renderTrendChartBars = (isMobileVariant: boolean) => (
    <div
      className={`grid h-24 grid-cols-6 items-end ${isMobileVariant ? 'gap-2' : 'mt-3 gap-2.5'}`}
    >
      {trendBars.map((bar) => {
        const isActive = bar.isCurrent || hoveredTrendId === bar.id
        return (
          <button
            key={bar.id}
            type="button"
            onClick={isMobileVariant ? () => setHoveredTrendId(bar.id) : undefined}
            onMouseEnter={!isMobileVariant ? () => setHoveredTrendId(bar.id) : undefined}
            onMouseLeave={!isMobileVariant ? () => setHoveredTrendId(null) : undefined}
            onFocus={() => setHoveredTrendId(bar.id)}
            onBlur={() => setHoveredTrendId(null)}
            aria-label={`${bar.shortMonth}: ${formatRupiah(bar.collected)}`}
            className="group flex h-full flex-col items-center justify-end gap-1.5"
          >
            <div className="flex w-full flex-1 flex-col items-center justify-end gap-1.5">
              {bar.collected === 0 ? (
                <>
                  {bar.isCurrent && (
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 rounded-full bg-[#0A21C0] dark:bg-[#60A5FA]"
                    />
                  )}
                  <div
                    className={`h-1.5 w-full rounded-full transition-colors ${
                      isActive
                        ? 'bg-[#0A21C0]/40 dark:bg-[#60A5FA]/45'
                        : 'bg-[#E2E5EC] dark:bg-[#2A2F3D]'
                    }`}
                  />
                </>
              ) : (
                <div
                  className={`ns-bar-grow h-full w-full ${
                    isMobileVariant ? 'rounded-t-[8px]' : 'rounded-t-[10px]'
                  } ${
                    bar.isCurrent || (isMobileVariant && hoveredTrendId === bar.id)
                      ? 'bg-[#0A21C0] dark:bg-[#2563EB]'
                      : 'ns-bar-hatch group-hover:opacity-80'
                  }`}
                  style={
                    {
                      '--bar-scale': (bar.heightPct / 100).toFixed(3),
                    } as React.CSSProperties
                  }
                />
              )}
            </div>
            <span
              className={`text-[11px] font-bold ${
                isActive
                  ? 'text-[#0A21C0] dark:text-[#60A5FA]'
                  : 'text-[#475569] dark:text-[#B3B4BD]'
              }`}
            >
              {bar.shortMonth}
            </span>
          </button>
        )
      })}
    </div>
  )

  return (
    <div key={activePeriod?.id ?? 'default'} className={`space-y-5 ${periodAnimClass}`}>
      {/* STICKY COMPACT SUMMARY BAR: anchored dynamically below measured --ns-header-h so never clipped on Mobile */}
      {payments.length > 0 && (
        <div
          aria-label={t.dashboard.progressAriaLabel}
          aria-hidden={!showStickySummary}
          className={`fixed inset-x-0 top-[var(--ns-header-h,118px)] z-20 mx-auto max-w-[1360px] px-4 pt-2 transition-all duration-200 ease-out sm:px-6 lg:px-10 ${
            showStickySummary
              ? 'pointer-events-auto translate-y-0 opacity-100'
              : 'pointer-events-none -translate-y-3 opacity-0'
          }`}
        >
          <div className="ns-card flex items-center justify-between gap-3 rounded-2xl px-4 py-2.5 shadow-md">
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs font-bold tabular-nums">
              <span className="inline-flex items-center gap-1.5 text-[#141619] dark:text-white">
                <span
                  className={`h-2 w-2 rounded-full ${
                    isFullyPaid
                      ? 'bg-[#059669] dark:bg-[#10B981]'
                      : 'bg-[#0A21C0] dark:bg-[#60A5FA]'
                  }`}
                  aria-hidden="true"
                />
                {stats.progressPct}% {t.dashboard.statusPaid}
              </span>
              <span className="text-[#047857] dark:text-[#34D399]">
                {t.dashboard.collectedLabel} {formatCompactRupiah(stats.totalCollected, language)}
              </span>
              <span className="hidden text-[#B23850] sm:inline dark:text-[#FDA4AF]">
                {t.dashboard.remainingLabel} {formatCompactRupiah(stats.remaining, language)}
              </span>
            </div>

            {dueReminderEnabled && dueSummary.urgentCount > 0 && (
              <button
                type="button"
                tabIndex={showStickySummary ? 0 : -1}
                onClick={() => jumpToFilter('due_urgent')}
                aria-pressed={trackerFilter === 'due_urgent'}
                className="ns-press inline-flex min-h-9 shrink-0 items-center rounded-full bg-[#B23850] px-3 text-[11px] font-bold text-white hover:bg-[#992B41]"
              >
                {t.dashboard.stickyFilterLate} ({dueSummary.urgentCount})
              </button>
            )}
          </div>
        </div>
      )}

      {/* TOP 3-COLUMN BENTO ROW (lg:items-stretch ensures aligned bottom edge across all 3 columns) */}
      <section
        ref={summarySentinelRef}
        aria-label={language === 'en' ? 'WiFi billing summary' : 'Ringkasan iuran WiFi'}
        className="grid grid-cols-1 items-start gap-5 lg:grid-cols-3 lg:items-stretch"
      >
        {/* COL 1: HERO COBALT-NAVY CARD + 2 FLOATING SUB-CARDS + FLOATING BILL POPOVER */}
        <div ref={billEditorContainerRef} className="relative flex flex-col lg:h-full">
          <div className="ns-hero-gradient relative flex flex-1 flex-col justify-between overflow-hidden rounded-[24px] p-5 pb-12 text-white shadow-lg sm:p-6 sm:pb-12">
            {/* Subtle Concentric WiFi Signal Telemetry Arcs (6% white) */}
            <svg
              aria-hidden="true"
              viewBox="0 0 220 220"
              className="pointer-events-none absolute -top-12 -right-12 h-56 w-56 select-none"
            >
              <circle
                cx="190"
                cy="30"
                r="56"
                fill="none"
                stroke="white"
                strokeOpacity="0.06"
                strokeWidth="1.25"
              />
              <circle
                cx="190"
                cy="30"
                r="96"
                fill="none"
                stroke="white"
                strokeOpacity="0.06"
                strokeWidth="1.25"
              />
              <circle
                cx="190"
                cy="30"
                r="136"
                fill="none"
                stroke="white"
                strokeOpacity="0.06"
                strokeWidth="1.25"
              />
            </svg>

            <div className="relative z-10">
              <p className="text-[11px] font-bold tracking-[0.08em] text-white/80 uppercase">
                {t.dashboard.perPersonLabel}
              </p>
              <div className="mt-2 flex flex-wrap items-baseline gap-2">
                <span className="tabular-nums text-[32px] leading-none font-extrabold tracking-[-0.03em] text-white lg:text-[40px]">
                  {formatRupiah(animatedPerMember)}
                </span>
                <span className="text-sm font-medium text-white/80">
                  {t.dashboard.perPersonUnit}
                </span>
              </div>
            </div>

            <div className="relative z-10 mt-4 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={onOpenQuickAdd}
                className="ns-press inline-flex min-h-11 items-center justify-center rounded-full bg-white px-4 text-xs font-bold text-[#141619] hover:bg-[#EEF2FF] sm:min-h-10"
              >
                {t.dashboard.addManual}
              </button>
              <button
                type="button"
                onClick={onOpenImport}
                className="ns-press inline-flex min-h-11 items-center justify-center rounded-full border border-white/25 bg-white/12 px-4 text-xs font-semibold text-white hover:bg-white/22 sm:min-h-10"
              >
                {t.dashboard.importFile}
              </button>
            </div>
          </div>

          {/* 2 Floating Sub-Cards seated cleanly on hero bottom edge */}
          <div className="relative z-10 -mt-8 grid grid-cols-2 gap-2.5 px-2.5 sm:gap-3 sm:px-3">
            <button
              type="button"
              onClick={() => setBillEditorOpen((v) => !v)}
              aria-expanded={billEditorOpen}
              className="ns-card ns-press group rounded-[18px] px-3 py-3 text-left transition-transform hover:-translate-y-0.5 sm:px-4 sm:py-3.5"
            >
              <span className="flex items-center justify-between gap-1 text-[9.5px] font-bold tracking-[0.04em] text-[#475569] uppercase sm:text-[10px] sm:tracking-[0.06em] dark:text-[#B3B4BD]">
                <span className="whitespace-nowrap">{t.dashboard.totalBillLabel}</span>
                <Pencil
                  className="h-3 w-3 shrink-0 text-[#475569] opacity-80 group-hover:text-[#0A21C0] dark:text-[#B3B4BD] dark:group-hover:text-[#60A5FA]"
                  aria-hidden="true"
                />
              </span>
              <span className="mt-1 block truncate text-sm font-extrabold tabular-nums text-[#141619] sm:text-base dark:text-white">
                {formatRupiah(animatedTotalBill)}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setBillEditorOpen((v) => !v)}
              aria-expanded={billEditorOpen}
              className="ns-card ns-press group rounded-[18px] px-3 py-3 text-left transition-transform hover:-translate-y-0.5 sm:px-4 sm:py-3.5"
            >
              <span className="block truncate text-[9.5px] font-bold tracking-[0.04em] text-[#475569] uppercase sm:text-[10px] sm:tracking-[0.06em] dark:text-[#B3B4BD]">
                {roundingOverline}
              </span>
              <span className="mt-1 block truncate text-sm font-extrabold tabular-nums text-[#0A21C0] sm:text-base dark:text-[#60A5FA]">
                {activeMembersCount} {t.dashboard.peopleUnit}
              </span>
            </button>
          </div>

          {/* Floating Popover (Desktop) / Portaled Modal (Mobile z-[70]) */}
          {billEditorOpen &&
            activePeriod &&
            (() => {
              const editorPanel = (
                <div
                  ref={!isDesktop ? mobileBillDialogRef : undefined}
                  className="ns-modal-panel w-full max-w-sm rounded-[22px] border border-[#141619]/10 bg-white/[0.98] p-4 shadow-[0_20px_50px_-12px_rgba(15,23,42,0.28)] backdrop-blur-xl lg:max-w-none dark:border-white/15 dark:bg-[#1D2028]/[0.98] dark:shadow-[0_24px_56px_-12px_rgba(0,0,0,0.7)]"
                >
                  <div className="mb-3 flex items-center justify-between">
                    <p className="text-xs font-extrabold text-[#141619] dark:text-white">
                      {t.dashboard.editBillTitle}
                    </p>
                    <button
                      type="button"
                      onClick={() => setBillEditorOpen(false)}
                      aria-label={
                        language === 'en' ? 'Close bill settings' : 'Tutup pengaturan tagihan'
                      }
                      className="inline-flex h-9 w-9 items-center justify-center rounded-full text-[#475569] hover:bg-[#F4F5F7] dark:text-[#B3B4BD] dark:hover:bg-white/10"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                  <form onSubmit={(e) => void handleBillSubmit(e)} className="flex gap-2">
                    <label htmlFor="hero-bill-input" className="sr-only">
                      {t.dashboard.totalBillLabel}
                    </label>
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
                      className="ns-well min-h-11 flex-1 rounded-xl px-3.5 text-sm font-bold tabular-nums text-[#141619] dark:text-white"
                    />
                    <button
                      type="submit"
                      disabled={savingConfig}
                      className="ns-press ns-disabled-btn inline-flex min-h-11 shrink-0 items-center rounded-full bg-[#141619] px-5 text-xs font-bold text-white hover:bg-[#232730] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8]"
                    >
                      {t.dashboard.apply}
                    </button>
                  </form>
                  <div className="mt-3 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-[#475569] dark:text-[#B3B4BD]">
                      {language === 'en' ? 'Rounding:' : 'Pembulatan:'}
                    </span>
                    <div className="ns-well inline-flex rounded-full p-1">
                      {([0, 500, 1000] as RoundingStep[]).map((step) => (
                        <button
                          key={step}
                          type="button"
                          aria-pressed={activePeriod.roundingStep === step}
                          onClick={() => void handleRoundingChange(step)}
                          className={`min-h-9 rounded-full px-3 py-1 text-[11px] font-bold tabular-nums transition-colors ${
                            activePeriod.roundingStep === step
                              ? 'bg-[#141619] text-white dark:bg-white dark:text-[#141619]'
                              : 'text-[#475569] hover:text-[#141619] dark:text-[#B3B4BD] dark:hover:text-white'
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
                </div>
              )

              if (isDesktop) {
                return (
                  <div
                    role="dialog"
                    aria-label={t.dashboard.editBillTitle}
                    className="absolute top-full right-0 left-0 z-30 mt-2.5"
                  >
                    {editorPanel}
                  </div>
                )
              }

              return createPortal(
                <div
                  role="dialog"
                  aria-modal="true"
                  aria-label={t.dashboard.editBillTitle}
                  onClick={(e) => {
                    if (e.target === e.currentTarget) setBillEditorOpen(false)
                  }}
                  className="ns-modal-backdrop fixed inset-0 z-[70] flex items-center justify-center bg-[#141619]/60 p-4 backdrop-blur-sm"
                >
                  {editorPanel}
                </div>,
                document.body,
              )
            })()}
        </div>

        {/* MOBILE COMPACT 2-COL 48-TICK PROGRESS + CASH STRIP + COLLAPSIBLE 6-MONTH TREND */}
        <div className="space-y-3 lg:hidden">
          <div className="grid grid-cols-2 gap-3">
            <div className="ns-card flex flex-col justify-between rounded-[22px] p-4">
              <div className="flex items-baseline justify-between gap-1">
                <div
                  className={`flex items-start leading-none ${isFullyPaid ? 'ns-emerald-complete' : ''}`}
                >
                  <span
                    className={`text-[28px] font-extrabold tracking-tight tabular-nums ${
                      isFullyPaid
                        ? 'text-[#059669] dark:text-[#10B981]'
                        : 'text-[#141619] dark:text-white'
                    }`}
                  >
                    {animatedProgressPct}
                  </span>
                  <span
                    className={`ml-0.5 text-xs font-extrabold ${
                      isFullyPaid
                        ? 'text-[#059669] dark:text-[#10B981]'
                        : 'text-[#0A21C0] dark:text-[#60A5FA]'
                    }`}
                  >
                    %
                  </span>
                </div>
                <span className="rounded-md bg-[#ECFDF5] px-1.5 py-0.5 text-[10.5px] font-bold tabular-nums text-[#047857] dark:bg-[#132A22] dark:text-[#34D399]">
                  {stats.paidCount}/{payments.length} {t.dashboard.statusPaid}
                </span>
              </div>

              {/* 48-Tick Barcode Progress Bar on Mobile */}
              <div
                role="progressbar"
                aria-valuenow={stats.progressPct}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={t.dashboard.progressAriaLabel}
                className="my-3 flex h-5 items-center justify-between gap-[1px]"
              >
                {Array.from({ length: TICK_COUNT }).map((_, idx) => {
                  const isFilled = idx < filledTicks
                  return (
                    <span
                      key={idx}
                      aria-hidden="true"
                      style={{ transitionDelay: `${idx * 5}ms` }}
                      className={`ns-barcode-tick h-full w-[1.8px] rounded-full ${
                        isFilled
                          ? isFullyPaid
                            ? 'bg-[#059669] dark:bg-[#10B981]'
                            : 'bg-[#0A21C0] dark:bg-[#3B82F6]'
                          : 'bg-[#E2E5EC] dark:bg-[#2D323E]'
                      }`}
                    />
                  )
                })}
              </div>

              <p className="truncate text-[11px] font-medium tabular-nums text-[#475569] dark:text-[#B3B4BD]">
                {formatCompactRupiah(stats.totalCollected, language)} • {t.dashboard.remainingLabel}{' '}
                {formatCompactRupiah(stats.remaining, language)}
              </p>
            </div>

            <button
              type="button"
              onClick={onGoToLedger}
              className="ns-card ns-press flex flex-col justify-between rounded-[22px] p-4 text-left transition-colors hover:border-[#0A21C0]/30"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] font-bold tracking-[0.06em] text-[#475569] uppercase dark:text-[#B3B4BD]">
                  {t.ledger.balance}
                </span>
                <ArrowUpRight
                  className="h-4 w-4 shrink-0 text-[#475569] dark:text-[#B3B4BD]"
                  aria-hidden="true"
                />
              </div>
              <p className="my-2 text-[22px] font-extrabold tracking-tight tabular-nums text-[#141619] dark:text-white">
                {formatRupiah(animatedCashBalance)}
              </p>
              <p className="truncate text-[11px] font-medium text-[#475569] dark:text-[#B3B4BD]">
                {stats.roundingSurplus > 0
                  ? `+${formatRupiah(stats.roundingSurplus)}`
                  : t.dashboard.cashCardSub}
              </p>
            </button>
          </div>

          {/* Mobile Collapsible 6-Month Diagonal Hatched Trend Card */}
          <div className="ns-card rounded-[22px] px-4 py-3">
            <button
              type="button"
              aria-expanded={mobileTrendOpen}
              onClick={() => setMobileTrendOpen((v) => !v)}
              className="flex min-h-11 w-full items-center justify-between gap-2 text-left"
            >
              <div>
                <span className="block text-xs font-extrabold text-[#141619] dark:text-white">
                  {t.dashboard.trendTitle}
                </span>
                <span className="block text-[11px] font-medium text-[#475569] dark:text-[#B3B4BD]">
                  {trendRangeLabel}
                </span>
              </div>
              <span className="ns-well inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-bold text-[#141619] dark:text-white">
                <span>
                  {mobileTrendOpen ? t.dashboard.trendToggleHide : t.dashboard.trendToggleShow}
                </span>
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform duration-200 ${
                    mobileTrendOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </span>
            </button>

            {mobileTrendOpen && (
              <div className="ns-modal-panel mt-3 border-t border-[#141619]/[0.06] pt-3 dark:border-white/[0.08]">
                {activeTrendBar && (
                  <div className="mb-3 flex justify-end">
                    <div className="inline-flex items-center rounded-md bg-[#EFF1F5] px-2.5 py-1 text-[11px] font-bold tabular-nums text-[#141619] dark:bg-[#151821] dark:text-[#E2E8F0]">
                      {activeTrendBar.shortMonth}:{' '}
                      {formatCompactRupiah(activeTrendBar.collected, language)} •{' '}
                      {t.dashboard.cashShortLabel} +
                      {formatCompactRupiah(activeTrendBar.cashIn, language).replace(/^Rp\s*/, '')}
                    </div>
                  </div>
                )}
                {renderTrendChartBars(true)}
              </div>
            )}
          </div>
        </div>

        {/* COL 2 (Desktop): 48-TICK BARCODE PROGRESS & 1-ROW 4-COL HAIRLINE STATS */}
        <div className="ns-card hidden h-full flex-col justify-between rounded-[24px] p-6 lg:flex lg:min-h-[268px]">
          <div>
            <div className="flex items-start justify-between gap-3">
              <div className="flex flex-col gap-1">
                <div
                  className={`flex items-start leading-none ${isFullyPaid ? 'ns-emerald-complete' : ''}`}
                >
                  <span
                    className={`text-[36px] font-extrabold tracking-[-0.03em] tabular-nums ${
                      isFullyPaid
                        ? 'text-[#059669] dark:text-[#10B981]'
                        : 'text-[#141619] dark:text-white'
                    }`}
                  >
                    {animatedProgressPct}
                  </span>
                  <span
                    className={`ml-0.5 text-sm font-extrabold ${
                      isFullyPaid
                        ? 'text-[#059669] dark:text-[#10B981]'
                        : 'text-[#0A21C0] dark:text-[#60A5FA]'
                    }`}
                  >
                    %
                  </span>
                </div>
                <span
                  className={`inline-flex w-fit items-center rounded-md px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                    isFullyPaid
                      ? 'bg-[#ECFDF5] text-[#059669] dark:bg-[#132A22] dark:text-[#10B981]'
                      : 'bg-[#EFF1F5] text-[#475569] dark:bg-[#151821] dark:text-[#CBD5E1]'
                  }`}
                >
                  {stats.paidCount}/{payments.length} {t.dashboard.statusPaid}
                </span>
              </div>

              <div className="text-right text-xs font-bold tabular-nums">
                <p className="text-[#047857] dark:text-[#34D399]">
                  {t.dashboard.collectedLabel} {formatRupiah(stats.totalCollected)}
                </p>
                <p className="mt-0.5 text-[#B23850] dark:text-[#FDA4AF]">
                  {t.dashboard.outstandingLabel} {formatRupiah(stats.remaining)}
                </p>
              </div>
            </div>

            {/* 48-Tick Barcode Progress Bar with 5ms/tick staggered wave */}
            <div
              role="progressbar"
              aria-valuenow={stats.progressPct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={t.dashboard.progressAriaLabel}
              className="mt-5 flex h-8 items-center justify-between gap-[2px]"
            >
              {Array.from({ length: TICK_COUNT }).map((_, idx) => {
                const isFilled = idx < filledTicks
                return (
                  <span
                    key={idx}
                    aria-hidden="true"
                    style={{ transitionDelay: `${idx * 5}ms` }}
                    className={`ns-barcode-tick h-full w-[2.5px] rounded-full ${
                      isFilled
                        ? isFullyPaid
                          ? 'scale-y-100 bg-[#059669] dark:bg-[#10B981]'
                          : 'scale-y-100 bg-[#0A21C0] dark:bg-[#3B82F6]'
                        : 'scale-y-90 bg-[#E2E5EC] dark:bg-[#2D323E]'
                    }`}
                  />
                )
              })}
            </div>
          </div>

          {/* 1 Horizontal Row, 4 Clean Columns (Title + Big Number only) */}
          <div className="grid grid-cols-4 divide-x divide-[#141619]/[0.08] border-t border-[#141619]/[0.06] pt-4 dark:divide-white/[0.08] dark:border-white/[0.08]">
            <button
              type="button"
              onClick={() => jumpToFilter('unpaid')}
              aria-pressed={trackerFilter === 'unpaid'}
              className={`ns-press flex flex-col items-center justify-center px-1.5 py-2 text-center transition-opacity hover:opacity-80 ${
                trackerFilter === 'unpaid' ? 'rounded-xl bg-[#EFF1F5] dark:bg-white/8' : ''
              }`}
            >
              <span className="whitespace-nowrap text-[11.5px] font-bold text-[#475569] dark:text-[#B3B4BD]">
                {t.dashboard.statUnpaid}
              </span>
              <span className="mt-1 text-[24px] leading-tight font-extrabold tabular-nums text-[#141619] dark:text-white">
                {stats.unpaidCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => jumpToFilter('due_urgent')}
              aria-pressed={trackerFilter === 'due_urgent'}
              className={`ns-press flex flex-col items-center justify-center px-1.5 py-2 text-center transition-opacity hover:opacity-80 ${
                trackerFilter === 'due_urgent' ? 'rounded-xl bg-[#FDF2F4] dark:bg-[#2B171D]' : ''
              }`}
            >
              <span className="whitespace-nowrap text-[11.5px] font-bold text-[#B23850] dark:text-[#FDA4AF]">
                {t.dashboard.statOverdue}
              </span>
              <span className="mt-1 text-[24px] leading-tight font-extrabold tabular-nums text-[#B23850] dark:text-[#FDA4AF]">
                {dueSummary.urgentCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => jumpToFilter('partial')}
              aria-pressed={trackerFilter === 'partial'}
              className={`ns-press flex flex-col items-center justify-center px-1.5 py-2 text-center transition-opacity hover:opacity-80 ${
                trackerFilter === 'partial' ? 'rounded-xl bg-[#FFFBEB] dark:bg-[#2B2415]' : ''
              }`}
            >
              <span className="whitespace-nowrap text-[11.5px] font-bold text-[#B45309] dark:text-[#FBBF24]">
                {t.dashboard.statPartial}
              </span>
              <span className="mt-1 text-[24px] leading-tight font-extrabold tabular-nums text-[#B45309] dark:text-[#FBBF24]">
                {stats.partialCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => jumpToFilter('paid')}
              aria-pressed={trackerFilter === 'paid'}
              className={`ns-press flex flex-col items-center justify-center px-1.5 py-2 text-center transition-opacity hover:opacity-80 ${
                trackerFilter === 'paid' ? 'rounded-xl bg-[#ECFDF5] dark:bg-[#132A22]' : ''
              }`}
            >
              <span className="whitespace-nowrap text-[11.5px] font-bold text-[#047857] dark:text-[#34D399]">
                {t.dashboard.statPaid}
              </span>
              <span className="mt-1 text-[24px] leading-tight font-extrabold tabular-nums text-[#047857] dark:text-[#34D399]">
                {stats.paidCount}
              </span>
            </button>
          </div>
        </div>

        {/* COL 3 (Desktop): 6-MONTH HATCHED BAR TREND + SALDO KAS WIFI CARD */}
        <div className="hidden h-full flex-col justify-between gap-3.5 lg:flex lg:min-h-[268px]">
          <div className="ns-card relative flex flex-1 flex-col justify-between rounded-[24px] p-5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-sm font-extrabold tracking-tight text-[#141619] dark:text-white">
                  {t.dashboard.trendTitle}
                </h2>
                <p className="text-[11px] font-semibold text-[#475569] dark:text-[#B3B4BD]">
                  {trendRangeLabel}
                </p>
              </div>
              {activeTrendBar && (
                <div className="shrink-0 rounded-md bg-[#EFF1F5] px-2.5 py-1 text-right text-[11px] font-bold tabular-nums text-[#141619] dark:bg-[#151821] dark:text-[#E2E8F0]">
                  <span>
                    {activeTrendBar.shortMonth}:{' '}
                    {formatCompactRupiah(activeTrendBar.collected, language)}
                  </span>
                  {activeTrendBar.cashIn > 0 && (
                    <span className="ml-1.5 text-[#047857] dark:text-[#34D399]">
                      +{formatCompactRupiah(activeTrendBar.cashIn, language).replace(/^Rp\s*/, '')}
                    </span>
                  )}
                </div>
              )}
            </div>

            {renderTrendChartBars(false)}
          </div>

          {/* Saldo Kas WiFi Card -> opens CashLedgerView */}
          <button
            type="button"
            onClick={onGoToLedger}
            className="ns-card ns-press group flex items-center justify-between gap-4 rounded-[22px] px-5 py-4 text-left transition-colors hover:border-[#0A21C0]/30"
          >
            <div className="min-w-0">
              <p className="truncate text-[10px] font-bold tracking-[0.07em] text-[#475569] uppercase dark:text-[#B3B4BD]">
                {t.dashboard.cashCardTitle}
              </p>
              <p className="mt-1 text-[22px] leading-tight font-extrabold tabular-nums text-[#141619] dark:text-white">
                {formatRupiah(animatedCashBalance)}
              </p>
            </div>
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#EFF1F5] text-[#141619] transition-colors group-hover:bg-[#141619] group-hover:text-white dark:bg-[#272B36] dark:text-white dark:group-hover:bg-white dark:group-hover:text-[#141619]">
              <ArrowUpRight className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />
            </span>
          </button>
        </div>
      </section>

      {/* DISMISSIBLE DUE DATE BANNER (compact, shown only when overdue/soon & enabled) */}
      {showDueBanner && (
        <section
          aria-label={
            language === 'en' ? 'Due date reminder banner' : 'Pengingat jatuh tempo'
          }
          className="flex items-center justify-between gap-3 rounded-2xl border border-[#B23850]/22 bg-[#FDF2F4] py-2 pr-2 pl-4 text-xs font-semibold text-[#9F2B42] dark:border-[#F4728A]/22 dark:bg-[#2B171D] dark:text-[#FDA4AF]"
        >
          <span className="truncate">
            {t.dashboard.dueBannerPrefix} {settings.defaultDueDay} • {dueSummary.urgentCount}{' '}
            {t.dashboard.dueBannerOverdue}
          </span>
          <div className="flex shrink-0 items-center gap-1.5">
            {dueSummary.urgentCount > 0 && (
              <button
                type="button"
                aria-pressed={trackerFilter === 'due_urgent'}
                onClick={() => jumpToFilter('due_urgent')}
                className="ns-press inline-flex min-h-9 items-center rounded-full bg-[#B23850] px-3 text-[11px] font-bold text-white hover:bg-[#992B41]"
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
              className="inline-flex h-9 w-9 items-center justify-center rounded-full text-[#9F2B42] hover:bg-[#B23850]/15 dark:text-[#FDA4AF]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </section>
      )}

      {/* CLEAN FLAT MEMBER BILLING LIST (Zero Avatars, Zero Card-ception) */}
      <section
        ref={trackerSectionRef}
        aria-label={language === 'en' ? 'Member billing tracker' : 'Daftar penagihan peserta'}
        className="ns-card scroll-mt-24 overflow-hidden rounded-[24px]"
      >
        {/* INTEGRATED QUICK-REMIND + COPY UNPAID STRIP (inside table header) */}
        {(quickRemindItems.length > 0 || unpaidOrPartialTotal > 0) && (
          <div className="flex flex-col gap-2.5 border-b border-[#141619]/[0.06] bg-[#FAFBFD] px-5 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6 dark:border-white/[0.07] dark:bg-white/[0.015]">
            <div className="relative min-w-0 flex-1">
              {quickRemindItems.length > 0 ? (
                <div className="ns-no-scrollbar flex items-center gap-2 overflow-x-auto pr-6 sm:pr-0">
                  <span className="shrink-0 text-[11px] font-bold tracking-[0.04em] text-[#475569] uppercase dark:text-[#B3B4BD]">
                    {t.dashboard.quickRemindLabel}
                  </span>
                  {quickRemindItems.map((item) => (
                    <a
                      key={item.id}
                      href={item.waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => handleExternalLinkClick(e, item.waUrl)}
                      className="ns-press inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border border-[#141619]/8 bg-white px-3 text-xs font-bold text-[#141619] transition-colors hover:border-[#141619]/25 hover:bg-[#F4F5F7] dark:border-white/10 dark:bg-[#1D2028] dark:text-white dark:hover:bg-[#272B36]"
                    >
                      <span
                        aria-hidden="true"
                        className={`h-1.5 w-1.5 rounded-full ${
                          item.isPartial ? 'bg-[#F59E0B]' : 'bg-[#B23850]'
                        }`}
                      />
                      <span>
                        {item.nickname} • {item.shortDue}
                      </span>
                    </a>
                  ))}
                </div>
              ) : (
                <p className="text-xs font-semibold text-[#475569] dark:text-[#B3B4BD]">
                  {unpaidOrPartialTotal}{' '}
                  {language === 'en' ? 'members awaiting payment' : 'peserta belum lunas'}
                </p>
              )}
            </div>

            {unpaidOrPartialTotal > 0 && (
              <button
                type="button"
                onClick={() => void handleCopyUnpaidList()}
                className="ns-press inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-full border border-[#141619]/10 bg-white px-3.5 text-xs font-bold text-[#141619] hover:bg-[#EFF1F5] sm:min-h-9 dark:border-white/12 dark:bg-[#1D2028] dark:text-white dark:hover:bg-[#272B36]"
              >
                {copiedUnpaid ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#059669] dark:text-[#34D399]" aria-hidden="true" />
                    <span className="text-[#059669] dark:text-[#34D399]">
                      {t.dashboard.copiedUnpaidList}
                    </span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5 opacity-75" aria-hidden="true" />
                    <span>{t.dashboard.copyUnpaidList}</span>
                  </>
                )}
              </button>
            )}
          </div>
        )}

        {/* Filter Pills (1-row scrollable on Mobile) + Search Input with '/' shortcut hint */}
        <div className="flex flex-col gap-3 border-b border-[#141619]/[0.06] px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 dark:border-white/[0.08]">
          <div
            className="ns-no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible sm:pb-0"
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
                  className={`ns-press inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-xs font-bold tabular-nums whitespace-nowrap sm:min-h-9 ${
                    selected
                      ? isOverdueTab
                        ? 'bg-[#B23850] text-white'
                        : 'bg-[#141619] text-white dark:bg-white dark:text-[#141619]'
                      : isOverdueTab
                        ? 'border border-[#B23850]/30 bg-[#FDF2F4] text-[#9F2B42] hover:bg-[#FCE4E9] dark:border-[#F4728A]/30 dark:bg-[#2B171D] dark:text-[#FDA4AF]'
                        : 'bg-[#EFF1F5] text-[#475569] hover:bg-[#E2E5EC] hover:text-[#141619] dark:bg-[#151821] dark:text-[#B3B4BD] dark:hover:bg-[#272B36] dark:hover:text-white'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className="opacity-80">{tab.count}</span>
                </button>
              )
            })}
          </div>

          <div className="relative sm:w-64">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#475569] dark:text-[#B3B4BD]"
              aria-hidden="true"
            />
            <input
              data-ns-search="true"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.dashboard.searchPlaceholder}
              aria-label={t.dashboard.searchPlaceholder}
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
        </div>

        {/* Desktop Column Header Row (adaptive spans when dueReminderEnabled is toggled) */}
        {members.length > 0 && filteredPayments.length > 0 && (
          <div className="hidden border-b border-[#141619]/[0.06] bg-[#FAFBFD] px-6 py-2.5 text-[10.5px] font-bold tracking-[0.06em] text-[#475569] uppercase lg:grid lg:grid-cols-12 lg:gap-4 dark:border-white/[0.07] dark:bg-white/[0.015] dark:text-[#94A3B8]">
            <div className={dueReminderEnabled ? 'lg:col-span-4' : 'lg:col-span-5'}>
              {t.dashboard.colMember}
            </div>
            {dueReminderEnabled && <div className="lg:col-span-2">{t.dashboard.colDue}</div>}
            <div className={dueReminderEnabled ? 'text-right lg:col-span-2' : 'text-right lg:col-span-3'}>
              {t.dashboard.colAmount}
            </div>
            <div className="text-right lg:col-span-4">{t.dashboard.colStatus}</div>
          </div>
        )}

        {/* Empty States or Flat Divider Rows */}
        {members.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EEF2FF] text-[#0A21C0] dark:bg-[#1E2952] dark:text-[#93C5FD]">
              <Wallet className="h-6 w-6" aria-hidden="true" />
            </div>
            <h3 className="mt-4 text-lg font-extrabold text-[#141619] dark:text-white">
              {t.dashboard.emptyTitle}
            </h3>
            <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-[#475569] dark:text-[#B3B4BD]">
              {t.dashboard.emptyDesc}
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2.5">
              <button
                type="button"
                onClick={onOpenQuickAdd}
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
          </div>
        ) : filteredPayments.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-[#475569] dark:text-[#B3B4BD]">
              {t.dashboard.emptyFilter}
            </p>
            {trackerFilter !== 'all' && (
              <button
                type="button"
                onClick={() => setTrackerFilter('all')}
                className="ns-press mt-3 inline-flex min-h-11 items-center rounded-full bg-[#141619] px-4 text-xs font-bold text-white dark:bg-white dark:text-[#141619]"
              >
                {t.dashboard.showAll}
              </button>
            )}
          </div>
        ) : (
          <ul className="divide-y divide-[#141619]/[0.06] dark:divide-white/[0.08]">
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

              const leftBorderClass = isUrgentDue
                ? 'border-l-[#B23850] dark:border-l-[#F4728A]'
                : payment.status === 'paid'
                  ? 'border-l-[#059669] dark:border-l-[#10B981]'
                  : payment.status === 'partial'
                    ? 'border-l-[#F59E0B] dark:border-l-[#FBBF24]'
                    : 'border-l-transparent'

              return (
                <li
                  key={payment.id}
                  className={`border-l-[3px] px-5 py-4 transition-colors hover:bg-[#F8F9FB] sm:px-6 dark:hover:bg-white/[0.02] ${leftBorderClass}`}
                >
                  <div className="grid grid-cols-1 items-center gap-3 lg:grid-cols-12 lg:gap-4">
                    {/* 1. Name & Optional Sub-label */}
                    <div
                      className={`flex items-center justify-between gap-3 lg:block ${
                        dueReminderEnabled ? 'lg:col-span-4' : 'lg:col-span-5'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate text-[17px] leading-snug font-bold text-[#141619] lg:text-[18px] dark:text-white">
                          {member?.fullName ??
                            (language === 'en' ? 'Unknown member' : 'Anggota tidak ditemukan')}
                        </p>
                        {institution && (
                          <p className="mt-0.5 truncate text-[12px] font-medium text-[#475569] dark:text-[#B3B4BD]">
                            {institution}
                          </p>
                        )}
                      </div>

                      {/* Mobile right-aligned amount (shows Sisa ONLY for partial) */}
                      <div className="shrink-0 text-right lg:hidden">
                        <p className="text-sm font-extrabold tabular-nums text-[#141619] dark:text-white">
                          {payment.status === 'partial'
                            ? `${formatRupiah(payment.paidAmount)} / ${formatCompactRupiah(payment.calculatedAmount, language).replace(/^Rp\s*/, '')}`
                            : formatRupiah(payment.calculatedAmount)}
                        </p>
                        {payment.status === 'paid' && payment.paidAt ? (
                          <p className="text-[11px] font-semibold text-[#047857] dark:text-[#34D399]">
                            {t.dashboard.paidOnLabel} {formatShortDate(payment.paidAt, language)}
                          </p>
                        ) : payment.status === 'partial' && remaining > 0 ? (
                          <p className="text-[11px] font-semibold tabular-nums text-[#B45309] dark:text-[#FBBF24]">
                            {t.dashboard.remainingLabel} {formatRupiah(remaining)}
                          </p>
                        ) : null}
                      </div>
                    </div>

                    {/* 2. Due Date Chips (rendered ONLY when dueReminderEnabled) */}
                    {dueReminderEnabled && (
                      <div className="flex flex-wrap items-center gap-1.5 lg:col-span-2">
                        {dueEval && (
                          <>
                            <span
                              className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-bold ${
                                dueEval.isCustom
                                  ? 'bg-[#EEF2FF] text-[#0A21C0] dark:bg-[#1E2952] dark:text-[#93C5FD]'
                                  : 'bg-[#EFF1F5] text-[#475569] dark:bg-[#252A35] dark:text-[#CBD5E1]'
                              }`}
                            >
                              {dueEval.isCustom
                                ? `${t.dashboard.dueCustom} ${dueEval.effectiveDay}`
                                : `${t.dashboard.dueDefault} ${dueEval.effectiveDay}`}
                            </span>
                            {payment.status !== 'paid' &&
                              (dueEval.category === 'overdue' ||
                                dueEval.category === 'today' ||
                                dueEval.category === 'soon') && (
                                <span
                                  className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-bold ${
                                    dueEval.category === 'overdue' || dueEval.category === 'today'
                                      ? 'bg-[#FDF2F4] text-[#9F2B42] dark:bg-[#2B171D] dark:text-[#FDA4AF]'
                                      : 'bg-[#FFFBEB] text-[#92400E] dark:bg-[#2B2415] dark:text-[#FBBF24]'
                                  }`}
                                >
                                  {dueEval.badgeLabel}
                                </span>
                              )}
                          </>
                        )}
                      </div>
                    )}

                    {/* 3. Amount & Remaining (partial only) / Paid Date (Desktop right-aligned) */}
                    <div
                      className={`hidden lg:block lg:text-right ${
                        dueReminderEnabled ? 'lg:col-span-2' : 'lg:col-span-3'
                      }`}
                    >
                      <p className="text-[14px] font-extrabold tabular-nums text-[#141619] dark:text-white">
                        {payment.status === 'partial'
                          ? `${formatRupiah(payment.paidAmount)} / ${formatCompactRupiah(payment.calculatedAmount, language).replace(/^Rp\s*/, '')}`
                          : formatRupiah(payment.calculatedAmount)}
                      </p>
                      {payment.status === 'paid' && payment.paidAt ? (
                        <p className="mt-0.5 text-[11.5px] font-semibold text-[#047857] dark:text-[#34D399]">
                          {t.dashboard.paidOnLabel} {formatShortDate(payment.paidAt, language)}
                        </p>
                      ) : payment.status === 'partial' && remaining > 0 ? (
                        <p className="mt-0.5 text-[11.5px] font-semibold tabular-nums text-[#B45309] dark:text-[#FBBF24]">
                          {t.dashboard.remainingLabel} {formatRupiah(remaining)} (DP)
                        </p>
                      ) : null}
                    </div>

                    {/* 4. Clean Solid Matte Segmented Status Control + Tagih WA / Quiet '+ No. WA' Ghost */}
                    <div className="flex items-center justify-between gap-2 lg:col-span-4 lg:justify-end">
                      <div
                        role="group"
                        aria-label={`${language === 'en' ? 'Payment status' : 'Status bayar'} ${member?.fullName ?? ''}`}
                        className="relative grid grid-cols-3 items-center rounded-full border border-[#141619]/[0.07] bg-[#EFF1F5] p-1 dark:border-white/[0.07] dark:bg-[#151821]"
                      >
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute top-1 bottom-1 left-1 w-[calc((100%-8px)/3)] rounded-full border border-[#141619]/[0.06] bg-white shadow-xs dark:border-white/[0.08] dark:bg-[#262B36]"
                          style={{
                            transform: `translate3d(${activeSegmentIndex * 100}%, 0, 0)`,
                            transition: 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
                            willChange: 'transform',
                          }}
                        />

                        <button
                          type="button"
                          aria-pressed={activeSegmentIndex === 0}
                          onClick={() => {
                            setEditingPartialId(null)
                            void onUpdatePayment(payment, 0, 'unpaid')
                          }}
                          className={`relative z-10 inline-flex min-h-9 items-center justify-center gap-1 rounded-full px-2.5 text-[11.5px] font-bold transition-colors sm:min-h-8 sm:px-3 ${
                            activeSegmentIndex === 0
                              ? 'text-[#141619] dark:text-white'
                              : 'text-[#475569] hover:text-[#141619] dark:text-[#94A3B8] dark:hover:text-white'
                          }`}
                        >
                          {activeSegmentIndex === 0 && (
                            <span
                              aria-hidden="true"
                              className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#B23850]"
                            />
                          )}
                          <span>{t.dashboard.statusUnpaid}</span>
                        </button>

                        <button
                          type="button"
                          aria-pressed={activeSegmentIndex === 1}
                          onClick={() => startPartialEdit(payment)}
                          className={`relative z-10 inline-flex min-h-9 items-center justify-center gap-1 rounded-full px-2.5 text-[11.5px] font-bold transition-colors sm:min-h-8 sm:px-3 ${
                            activeSegmentIndex === 1
                              ? 'text-[#141619] dark:text-white'
                              : 'text-[#475569] hover:text-[#141619] dark:text-[#94A3B8] dark:hover:text-white'
                          }`}
                        >
                          {activeSegmentIndex === 1 && (
                            <span
                              aria-hidden="true"
                              className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#F59E0B]"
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
                          className={`relative z-10 inline-flex min-h-9 items-center justify-center gap-1 rounded-full px-2.5 text-[11.5px] font-bold transition-colors sm:min-h-8 sm:px-3 ${
                            activeSegmentIndex === 2
                              ? 'text-[#141619] dark:text-white'
                              : 'text-[#475569] hover:text-[#141619] dark:text-[#94A3B8] dark:hover:text-white'
                          }`}
                        >
                          {activeSegmentIndex === 2 && (
                            <span
                              aria-hidden="true"
                              className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#10B981]"
                            />
                          )}
                          <span>{t.dashboard.statusPaid}</span>
                        </button>
                      </div>

                      {/* Tagih WA (when WA exists) or Quiet Neutral '+ No. WA' ghost button */}
                      <div className="flex min-w-[84px] justify-end">
                        {payment.status === 'paid' ? null : waUrl ? (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => handleExternalLinkClick(e, waUrl)}
                            className="ns-press inline-flex min-h-10 items-center justify-center rounded-full bg-[#141619] px-4 text-xs font-bold text-white hover:bg-[#232730] sm:px-4.5 dark:bg-white dark:text-[#141619] dark:hover:bg-[#E2E8F0]"
                          >
                            {t.dashboard.remindWa}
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
                              className="ns-well h-10 w-28 rounded-xl px-3 font-mono-tech text-xs text-[#141619] dark:text-white"
                            />
                            <button
                              type="button"
                              onClick={() => void saveQuickWa(member.id)}
                              className="ns-press inline-flex h-10 items-center rounded-xl bg-[#0A21C0] px-3 text-xs font-bold text-white dark:bg-[#2563EB]"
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
                            className="ns-press inline-flex min-h-10 items-center rounded-lg px-2.5 text-xs font-semibold text-[#475569] transition-colors hover:bg-[#EFF1F5] hover:text-[#141619] dark:text-[#94A3B8] dark:hover:bg-white/10 dark:hover:text-white"
                          >
                            {t.dashboard.addWaGhost}
                          </button>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  {/* Inline Partial (DP / Cicil) Editor */}
                  {isEditingPartial && (
                    <div className="ns-modal-panel mt-3 flex flex-wrap items-end gap-2.5 rounded-2xl border border-[#F59E0B]/30 bg-[#FFFBEB] p-3.5 dark:border-[#FBBF24]/25 dark:bg-[#262013]">
                      <div>
                        <label
                          htmlFor={`dp-amount-${payment.id}`}
                          className="block text-[11px] font-bold text-[#92400E] dark:text-[#FCD34D]"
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
                          className="mt-1 min-h-11 w-36 rounded-xl border border-[#141619]/12 bg-white px-3 text-sm font-bold tabular-nums text-[#141619] dark:border-white/15 dark:bg-[#141619] dark:text-white"
                        />
                      </div>
                      <div className="min-w-[160px] flex-1">
                        <label
                          htmlFor={`dp-notes-${payment.id}`}
                          className="block text-[11px] font-bold text-[#92400E] dark:text-[#FCD34D]"
                        >
                          {t.dashboard.dpNotesLabel}
                        </label>
                        <input
                          id={`dp-notes-${payment.id}`}
                          type="text"
                          value={partialNotesInput}
                          placeholder={language === 'en' ? 'Installment 1' : 'DP tahap 1'}
                          onChange={(e) => setPartialNotesInput(e.target.value)}
                          className="mt-1 min-h-11 w-full rounded-xl border border-[#141619]/12 bg-white px-3 text-sm text-[#141619] dark:border-white/15 dark:bg-[#141619] dark:text-white"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void commitPartialPayment(payment)}
                          className="ns-press inline-flex min-h-11 items-center rounded-full bg-[#141619] px-4 text-xs font-bold text-white hover:bg-[#232730] dark:bg-white dark:text-[#141619]"
                        >
                          {t.dashboard.dpSave}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingPartialId(null)}
                          className="ns-press inline-flex min-h-11 items-center rounded-full border border-[#141619]/15 bg-white px-3.5 text-xs font-bold text-[#475569] dark:border-white/15 dark:bg-[#1D2028] dark:text-[#B3B4BD]"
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
    </div>
  )
}
