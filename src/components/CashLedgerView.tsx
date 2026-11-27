import { Check, ChevronDown, Plus, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Translations } from '../i18n/translations'
import type { AppLanguage, BillingPeriod, CashLedgerEntry } from '../types'
import { calculateCashBalance } from '../utils/billing'
import { formatPeriodLabel, formatRupiah, formatShortDate } from '../utils/format'

interface CashLedgerViewProps {
  entries: CashLedgerEntry[]
  periods: BillingPeriod[]
  activePeriodId: string
  language: AppLanguage
  t: Translations
  onAddManualEntry: (payload: {
    periodId: string
    type: 'manual_in' | 'manual_out'
    amount: number
    description: string
  }) => Promise<void>
  onDeleteEntry: (id: string) => Promise<void>
}

export function CashLedgerView({
  entries,
  periods,
  activePeriodId,
  language,
  t,
  onAddManualEntry,
  onDeleteEntry,
}: CashLedgerViewProps) {
  const [entryType, setEntryType] = useState<'manual_in' | 'manual_out'>('manual_in')
  const [periodId, setPeriodId] = useState(activePeriodId)
  const [periodDropdownOpen, setPeriodDropdownOpen] = useState(false)
  const [amountInput, setAmountInput] = useState('')
  const [description, setDescription] = useState('')
  const [formError, setFormError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const periodMenuRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!periodDropdownOpen) return
    const handleClickOutside = (e: MouseEvent) => {
      if (periodMenuRef.current && !periodMenuRef.current.contains(e.target as Node)) {
        setPeriodDropdownOpen(false)
      }
    }
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPeriodDropdownOpen(false)
    }
    document.addEventListener('mousedown', handleClickOutside)
    window.addEventListener('keydown', handleEsc)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      window.removeEventListener('keydown', handleEsc)
    }
  }, [periodDropdownOpen])

  const summary = useMemo(() => {
    const balance = calculateCashBalance(entries)
    const surplusTotal = entries
      .filter((e) => e.type === 'rounding_surplus')
      .reduce((s, e) => s + e.amount, 0)
    const manualIn = entries
      .filter((e) => e.type === 'manual_in')
      .reduce((s, e) => s + e.amount, 0)
    const manualOut = entries
      .filter((e) => e.type === 'manual_out')
      .reduce((s, e) => s + e.amount, 0)
    return { balance, surplusTotal, manualIn, manualOut }
  }, [entries])

  const sortedEntries = useMemo(
    () => [...entries].sort((a, b) => b.createdAt - a.createdAt),
    [entries],
  )

  const selectedPeriodLabel = useMemo(() => {
    const targetId = periodId || activePeriodId || periods[0]?.id || ''
    return targetId ? formatPeriodLabel(targetId, language) : '-'
  }, [periodId, activePeriodId, periods, language])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setFormError('')
    const amount = Number(amountInput.replace(/\D/g, '')) || 0
    if (amount <= 0) {
      setFormError(
        language === 'en'
          ? 'Amount must be greater than Rp 0.'
          : 'Nominal harus lebih besar dari Rp 0.',
      )
      return
    }
    if (!description.trim()) {
      setFormError(
        language === 'en' ? 'Description is required.' : 'Keterangan transaksi kas wajib diisi.',
      )
      return
    }

    setSubmitting(true)
    try {
      await onAddManualEntry({
        periodId: periodId || activePeriodId,
        type: entryType,
        amount,
        description: description.trim(),
      })
      setAmountInput('')
      setDescription('')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="space-y-5">
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="ns-hero-gradient rounded-[22px] p-5 text-white">
          <p className="text-[11px] font-bold tracking-[0.06em] text-white/80 uppercase">
            {t.ledger.balance}
          </p>
          <p className="mt-2 text-2xl font-extrabold tabular-nums text-white">
            {formatRupiah(summary.balance)}
          </p>
        </div>

        <div className="ns-card rounded-[22px] p-5">
          <p className="text-[11px] font-bold tracking-[0.06em] text-[#475569] uppercase dark:text-[#B3B4BD]">
            {t.ledger.fromRounding}
          </p>
          <p className="mt-2 text-2xl font-extrabold tabular-nums text-[#0A21C0] dark:text-[#60A5FA]">
            +{formatRupiah(summary.surplusTotal)}
          </p>
        </div>

        <div className="ns-card rounded-[22px] p-5">
          <p className="text-[11px] font-bold tracking-[0.06em] text-[#475569] uppercase dark:text-[#B3B4BD]">
            {t.ledger.manualIn}
          </p>
          <p className="mt-2 text-2xl font-extrabold tabular-nums text-[#047857] dark:text-[#34D399]">
            +{formatRupiah(summary.manualIn)}
          </p>
        </div>

        <div className="ns-card rounded-[22px] p-5">
          <p className="text-[11px] font-bold tracking-[0.06em] text-[#475569] uppercase dark:text-[#B3B4BD]">
            {t.ledger.manualOut}
          </p>
          <p className="mt-2 text-2xl font-extrabold tabular-nums text-[#B23850] dark:text-[#FDA4AF]">
            -{formatRupiah(summary.manualOut)}
          </p>
        </div>
      </section>

      <section aria-labelledby="add-ledger-heading" className="ns-card rounded-[24px] p-5 sm:p-6">
        <h2
          id="add-ledger-heading"
          className="text-base font-extrabold text-[#141619] dark:text-white"
        >
          {t.ledger.addTitle}
        </h2>

        {formError && (
          <p role="alert" className="mt-2.5 text-xs font-bold text-[#B23850] dark:text-[#FDA4AF]">
            {formError}
          </p>
        )}

        {/* Compact 1-Row Desktop Form (12-col grid) */}
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12 lg:items-end lg:gap-2.5"
        >
          {/* 1. Type Toggle */}
          <div className="min-w-0 lg:col-span-3">
            <span className="block text-[11px] font-bold text-[#475569] dark:text-[#B3B4BD]">
              {t.ledger.typeLabel}
            </span>
            <div
              role="group"
              aria-label={t.ledger.typeLabel}
              className="ns-well relative mt-1.5 grid h-11 grid-cols-2 items-center rounded-xl p-1 sm:h-10"
            >
              <span
                aria-hidden="true"
                className="ns-spring-pill pointer-events-none absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-lg bg-white shadow-xs dark:bg-[#1D2028]"
                style={{
                  transform:
                    entryType === 'manual_out'
                      ? 'translate3d(100%, 0, 0)'
                      : 'translate3d(0, 0, 0)',
                }}
              />
              <button
                type="button"
                aria-pressed={entryType === 'manual_in'}
                onClick={() => setEntryType('manual_in')}
                className={`relative z-10 inline-flex h-full items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-bold transition-colors ${
                  entryType === 'manual_in'
                    ? 'text-[#047857] dark:text-[#34D399]'
                    : 'text-[#475569] hover:text-[#141619] dark:text-[#B3B4BD] dark:hover:text-white'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`h-1.5 w-1.5 rounded-full ${
                    entryType === 'manual_in' ? 'bg-[#10B981]' : 'bg-transparent'
                  }`}
                />
                <span>{t.ledger.manualIn}</span>
              </button>
              <button
                type="button"
                aria-pressed={entryType === 'manual_out'}
                onClick={() => setEntryType('manual_out')}
                className={`relative z-10 inline-flex h-full items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-bold transition-colors ${
                  entryType === 'manual_out'
                    ? 'text-[#9F2B42] dark:text-[#FDA4AF]'
                    : 'text-[#475569] hover:text-[#141619] dark:text-[#B3B4BD] dark:hover:text-white'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`h-1.5 w-1.5 rounded-full ${
                    entryType === 'manual_out' ? 'bg-[#B23850]' : 'bg-transparent'
                  }`}
                />
                <span>{t.ledger.manualOut}</span>
              </button>
            </div>
          </div>

          {/* 2. Period Dropdown */}
          <div ref={periodMenuRef} className="relative min-w-0 lg:col-span-2">
            <span
              id="ledger-period-label"
              className="block text-[11px] font-bold text-[#475569] dark:text-[#B3B4BD]"
            >
              {t.ledger.periodLabel}
            </span>
            <button
              type="button"
              aria-labelledby="ledger-period-label"
              aria-haspopup="listbox"
              aria-expanded={periodDropdownOpen}
              onClick={() => setPeriodDropdownOpen((v) => !v)}
              className="ns-well mt-1.5 flex h-11 w-full items-center justify-between gap-2 rounded-xl px-3 text-left text-xs font-semibold text-[#141619] transition-colors sm:h-10 dark:text-white"
            >
              <span className="truncate">{selectedPeriodLabel}</span>
              <ChevronDown
                className={`h-3.5 w-3.5 shrink-0 text-[#475569] transition-transform duration-200 dark:text-[#B3B4BD] ${
                  periodDropdownOpen ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>

            {periodDropdownOpen && (
              <ul
                role="listbox"
                aria-labelledby="ledger-period-label"
                className="ns-card ns-modal-panel absolute right-0 left-0 z-30 mt-2 max-h-56 space-y-1 overflow-y-auto rounded-xl p-1.5 shadow-xl"
              >
                {periods.map((p) => {
                  const isSelected = p.id === (periodId || activePeriodId)
                  return (
                    <li key={p.id} role="option" aria-selected={isSelected}>
                      <button
                        type="button"
                        onClick={() => {
                          setPeriodId(p.id)
                          setPeriodDropdownOpen(false)
                        }}
                        className={`flex min-h-10 w-full items-center justify-between rounded-lg px-3 py-1.5 text-left text-xs font-bold transition-colors ${
                          isSelected
                            ? 'bg-[#141619] text-white dark:bg-white dark:text-[#141619]'
                            : 'text-[#141619] hover:bg-[#F4F5F7] dark:text-white dark:hover:bg-white/10'
                        }`}
                      >
                        <span className="truncate">{formatPeriodLabel(p.id, language)}</span>
                        {isSelected && <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>

          {/* 3. Amount */}
          <div className="min-w-0 lg:col-span-2">
            <label
              htmlFor="ledger-amount"
              className="block text-[11px] font-bold text-[#475569] dark:text-[#B3B4BD]"
            >
              {t.ledger.amountLabel}
            </label>
            <input
              id="ledger-amount"
              type="text"
              inputMode="numeric"
              placeholder="25000"
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value.replace(/[^\d]/g, ''))}
              className="ns-well mt-1.5 h-11 w-full rounded-xl px-3.5 text-sm font-bold tabular-nums text-[#141619] sm:h-10 dark:text-white"
            />
          </div>

          {/* 4. Description */}
          <div className="min-w-0 lg:col-span-3">
            <label
              htmlFor="ledger-desc"
              className="block text-[11px] font-bold text-[#475569] dark:text-[#B3B4BD]"
            >
              {t.ledger.descLabel}
            </label>
            <input
              id="ledger-desc"
              type="text"
              placeholder={
                language === 'en' ? 'e.g. Ethernet cable' : 'Misal: Beli kabel LAN / RJ45'
              }
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="ns-well mt-1.5 h-11 w-full rounded-xl px-3.5 text-sm font-medium text-[#141619] sm:h-10 dark:text-white"
            />
          </div>

          {/* 5. Save Button */}
          <div className="sm:col-span-2 lg:col-span-2">
            <button
              type="submit"
              disabled={submitting}
              className="ns-press ns-disabled-btn inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-full bg-[#141619] px-4 text-xs font-bold text-white hover:bg-[#232730] sm:h-10 dark:bg-white dark:text-[#141619]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{t.ledger.saveBtn}</span>
            </button>
          </div>
        </form>
      </section>

      <section
        aria-labelledby="ledger-history-heading"
        className="ns-card overflow-hidden rounded-[24px]"
      >
        <div className="border-b border-[#141619]/[0.06] px-6 py-4 dark:border-white/[0.08]">
          <h2
            id="ledger-history-heading"
            className="text-base font-extrabold text-[#141619] dark:text-white"
          >
            {t.ledger.historyTitle}
          </h2>
        </div>

        {sortedEntries.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm font-medium text-[#475569] dark:text-[#B3B4BD]">
            {t.ledger.emptyHistory}
          </div>
        ) : (
          <ul className="divide-y divide-[#141619]/[0.06] dark:divide-white/[0.08]">
            {sortedEntries.map((entry) => {
              const isOut = entry.type === 'manual_out'
              const label =
                entry.type === 'rounding_surplus'
                  ? t.ledger.fromRounding
                  : entry.type === 'manual_in'
                    ? t.ledger.manualIn
                    : t.ledger.manualOut
              const displayDescription =
                entry.type === 'rounding_surplus'
                  ? `${t.ledger.autoSurplusPrefix} ${formatPeriodLabel(entry.periodId, language)}`
                  : entry.description
              return (
                <li
                  key={entry.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 hover:bg-[#F8F9FB] dark:hover:bg-white/[0.02]"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex rounded-md px-2 py-0.5 text-[11px] font-bold ${
                          entry.type === 'rounding_surplus'
                            ? 'bg-[#EEF2FF] text-[#0A21C0] dark:bg-[#1E2952] dark:text-[#93C5FD]'
                            : entry.type === 'manual_in'
                              ? 'bg-[#ECFDF5] text-[#047857] dark:bg-[#132A22] dark:text-[#34D399]'
                              : 'bg-[#FDF2F4] text-[#9F2B42] dark:bg-[#2B171D] dark:text-[#FDA4AF]'
                        }`}
                      >
                        {label}
                      </span>
                      <span className="text-xs font-semibold text-[#475569] dark:text-[#B3B4BD]">
                        {formatPeriodLabel(entry.periodId, language)} •{' '}
                        {formatShortDate(new Date(entry.createdAt).toISOString(), language)}
                      </span>
                    </div>
                    <p className="mt-1 text-sm font-bold text-[#141619] dark:text-white">
                      {displayDescription}
                    </p>
                  </div>

                  <div className="flex items-center gap-3">
                    <span
                      className={`text-base font-extrabold tabular-nums ${
                        isOut
                          ? 'text-[#B23850] dark:text-[#FDA4AF]'
                          : 'text-[#047857] dark:text-[#34D399]'
                      }`}
                    >
                      {isOut ? '-' : '+'}
                      {formatRupiah(entry.amount)}
                    </span>

                    {entry.type === 'rounding_surplus' ? (
                      <span className="rounded-md bg-[#EFF1F5] px-2 py-0.5 text-[11px] font-semibold text-[#475569] dark:bg-[#151821] dark:text-[#B3B4BD]">
                        {t.ledger.automaticTag}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void onDeleteEntry(entry.id)}
                        aria-label={`${language === 'en' ? 'Delete entry' : 'Hapus catatan'} ${entry.description}`}
                        className="ns-press inline-flex h-11 w-11 items-center justify-center rounded-full text-[#475569] hover:bg-[#FDF2F4] hover:text-[#B23850] sm:h-10 sm:w-10 dark:text-[#B3B4BD] dark:hover:bg-[#2B171D] dark:hover:text-[#FDA4AF]"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}
