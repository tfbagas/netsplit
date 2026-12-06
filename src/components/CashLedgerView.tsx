import {
  faArrowDown,
  faArrowUp,
  faCheck,
  faChevronDown,
  faCoins,
  faPlus,
  faTrash,
  faWallet,
} from '@fortawesome/free-solid-svg-icons'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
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
    <div className="space-y-3.5 pb-28 lg:space-y-4 lg:pb-10">
      {/* Net Balance Strip + Side-by-Side Riviera Inflow (Emerald) & Outflow (Halftone Pink) Summary Cards */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        <section
          aria-label={t.ledger.balance}
          className="ns-hero-gradient flex items-center justify-between gap-3 rounded-[22px] p-4 text-white shadow-[0_12px_28px_-12px_rgba(11,61,145,0.42)] sm:p-5 lg:col-span-4"
        >
          <div className="min-w-0">
            <p className="text-[11px] font-medium tracking-[0.06em] text-white/90 uppercase">
              {t.ledger.balance}
            </p>
            <p className="font-display mt-1.5 truncate text-3xl leading-[1.02] font-black tabular-nums text-white sm:text-4xl">
              {formatRupiah(summary.balance)}
            </p>
            <p className="mt-2 text-xs font-normal tabular-nums text-white/90">
              {t.ledger.fromRounding}: +{formatRupiah(summary.surplusTotal)}
            </p>
          </div>
          <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-white/20 bg-[#07152A]/28 text-white">
            <FontAwesomeIcon icon={faWallet} className="h-5 w-5" aria-hidden="true" />
          </span>
        </section>

        {/* Side-by-Side Riviera Summary Cards */}
        <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:col-span-8">
          <section className="ns-card-riviera flex flex-col justify-between rounded-[22px] p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#1F6AA6] dark:text-[#00A3D9]">
                {t.ledger.inflowLabel}
              </span>
              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/85 text-[#059669] dark:bg-[#0E2038] dark:text-[#10B981]">
                <FontAwesomeIcon icon={faArrowDown} className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
            </div>
            <p className="font-display mt-2.5 truncate text-2xl leading-[1.02] font-black tabular-nums text-[#059669] sm:text-3xl dark:text-[#10B981]">
              +{formatRupiah(summary.surplusTotal + summary.manualIn)}
            </p>
            <p className="mt-1 truncate text-[11px] font-normal tabular-nums text-[#475569] dark:text-[#94A3B8]">
              {t.ledger.manualIn}: {formatRupiah(summary.manualIn)}
            </p>
          </section>

          <section className="ns-card-riviera flex flex-col justify-between rounded-[22px] p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#1F6AA6] dark:text-[#00A3D9]">
                {t.ledger.outflowLabel}
              </span>
              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/85 text-[#D9267B] dark:bg-[#0E2038] dark:text-[#FF5CAE]">
                <FontAwesomeIcon icon={faArrowUp} className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
            </div>
            <p className="font-display mt-2.5 truncate text-2xl leading-[1.02] font-black tabular-nums text-[#D9267B] sm:text-3xl dark:text-[#FF5CAE]">
              -{formatRupiah(summary.manualOut)}
            </p>
            <p className="mt-1 truncate text-[11px] font-normal tabular-nums text-[#475569] dark:text-[#94A3B8]">
              {sortedEntries.filter((e) => e.type === 'manual_out').length}{' '}
              {language === 'en' ? 'entries' : 'transaksi'}
            </p>
          </section>
        </div>
      </div>

      {/* 1-Row Quick Cash Entry Form */}
      <section aria-labelledby="add-ledger-heading" className="ns-card rounded-[20px] p-4">
        <h2
          id="add-ledger-heading"
          className="font-display text-xl font-extrabold text-[#07152A] dark:text-white"
        >
          {t.ledger.addTitle}
        </h2>

        {formError && (
          <p role="alert" className="mt-2 text-xs font-medium text-[#D9267B] dark:text-[#FF5CAE]">
            {formError}
          </p>
        )}

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-12 lg:items-end"
        >
          {/* 1. Type Toggle */}
          <div className="min-w-0 lg:col-span-3">
            <span className="block text-[11px] font-medium text-[#475569] dark:text-[#94A3B8]">
              {t.ledger.typeLabel}
            </span>
            <div
              role="group"
              aria-label={t.ledger.typeLabel}
              className="ns-well relative mt-1 grid h-10 grid-cols-2 items-center rounded-xl p-1"
            >
              <span
                aria-hidden="true"
                className="ns-spring-pill pointer-events-none absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-lg bg-white shadow-2xs dark:bg-[#173256]"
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
                className={`relative z-10 inline-flex h-full items-center justify-center gap-1.5 rounded-lg px-2 text-xs transition-colors ${
                  entryType === 'manual_in'
                    ? 'font-semibold text-[#059669] dark:text-[#10B981]'
                    : 'font-normal text-[#475569] hover:text-[#07152A] dark:text-[#94A3B8] dark:hover:text-white'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`h-1.5 w-1.5 rounded-full ${
                    entryType === 'manual_in' ? 'bg-[#059669] dark:bg-[#10B981]' : 'bg-transparent'
                  }`}
                />
                <span>{t.ledger.manualIn}</span>
              </button>
              <button
                type="button"
                aria-pressed={entryType === 'manual_out'}
                onClick={() => setEntryType('manual_out')}
                className={`relative z-10 inline-flex h-full items-center justify-center gap-1.5 rounded-lg px-2 text-xs transition-colors ${
                  entryType === 'manual_out'
                    ? 'font-semibold text-[#D9267B] dark:text-[#FF5CAE]'
                    : 'font-normal text-[#475569] hover:text-[#07152A] dark:text-[#94A3B8] dark:hover:text-white'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`h-1.5 w-1.5 rounded-full ${
                    entryType === 'manual_out' ? 'bg-[#D9267B] dark:bg-[#FF5CAE]' : 'bg-transparent'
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
              className="block text-[11px] font-medium text-[#475569] dark:text-[#94A3B8]"
            >
              {t.ledger.periodLabel}
            </span>
            <button
              type="button"
              aria-labelledby="ledger-period-label"
              aria-haspopup="listbox"
              aria-expanded={periodDropdownOpen}
              onClick={() => setPeriodDropdownOpen((v) => !v)}
              className="ns-well mt-1 flex h-10 w-full items-center justify-between gap-2 rounded-xl px-3 text-left text-xs font-medium text-[#07152A] dark:text-white"
            >
              <span className="truncate">{selectedPeriodLabel}</span>
              <FontAwesomeIcon
                icon={faChevronDown}
                className={`h-3 w-3 shrink-0 text-[#475569] transition-transform duration-200 dark:text-[#94A3B8] ${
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
                        className={`flex min-h-9 w-full items-center justify-between rounded-lg px-3 py-1.5 text-left text-xs transition-colors ${
                          isSelected
                            ? 'bg-[#07152A] font-semibold text-white dark:bg-[#00A3D9] dark:font-bold dark:text-[#07152A]'
                            : 'font-normal text-[#07152A] hover:bg-[#EEF6FF] dark:text-white dark:hover:bg-[#122846]'
                        }`}
                      >
                        <span className="truncate">{formatPeriodLabel(p.id, language)}</span>
                        {isSelected && (
                          <FontAwesomeIcon icon={faCheck} className="h-3 w-3 shrink-0" aria-hidden="true" />
                        )}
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
              className="block text-[11px] font-medium text-[#475569] dark:text-[#94A3B8]"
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
              className="ns-well mt-1 h-10 w-full rounded-xl px-3 text-sm font-semibold tabular-nums text-[#07152A] dark:text-white"
            />
          </div>

          {/* 4. Description */}
          <div className="min-w-0 lg:col-span-3">
            <label
              htmlFor="ledger-desc"
              className="block text-[11px] font-medium text-[#475569] dark:text-[#94A3B8]"
            >
              {t.ledger.descLabel}
            </label>
            <input
              id="ledger-desc"
              type="text"
              placeholder={language === 'en' ? 'e.g. Router adapter' : 'Misal: Kabel LAN baru'}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="ns-well mt-1 h-10 w-full rounded-xl px-3 text-sm font-normal text-[#07152A] dark:text-white"
            />
          </div>

          {/* 5. Submit */}
          <div className="sm:col-span-2 lg:col-span-2">
            <button
              type="submit"
              disabled={submitting}
              className="ns-press ns-disabled-btn inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-full bg-[#07152A] px-4 text-xs font-semibold text-white hover:bg-[#0B3D91] dark:bg-[#00A3D9] dark:font-bold dark:text-[#07152A] dark:hover:bg-[#38BDF8]"
            >
              <FontAwesomeIcon icon={faPlus} className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.ledger.saveBtn}</span>
            </button>
          </div>
        </form>
      </section>

      {/* Floating Transaction Timeline Rows */}
      <section aria-labelledby="ledger-history-heading" className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <h2
            id="ledger-history-heading"
            className="font-display text-2xl font-extrabold text-[#07152A] dark:text-white"
          >
            {t.ledger.historyTitle}
          </h2>
          <span className="rounded-full bg-[#E6ECFB] px-2.5 py-0.5 text-xs font-semibold tabular-nums text-[#0B3D91] dark:bg-[#122846] dark:text-[#00A3D9]">
            {sortedEntries.length}
          </span>
        </div>

        {sortedEntries.length === 0 ? (
          <div className="ns-card rounded-[20px] px-5 py-10 text-center text-sm font-normal text-[#475569] dark:text-[#94A3B8]">
            {t.ledger.emptyHistory}
          </div>
        ) : (
          <ul className="space-y-2.5">
            {sortedEntries.map((entry) => {
              const isOut = entry.type === 'manual_out'
              const isSurplus = entry.type === 'rounding_surplus'
              const label = isSurplus
                ? t.ledger.fromRounding
                : entry.type === 'manual_in'
                  ? t.ledger.manualIn
                  : t.ledger.manualOut
              const displayDescription = isSurplus
                ? `${t.ledger.autoSurplusPrefix} ${formatPeriodLabel(entry.periodId, language)}`
                : entry.description

              return (
                <li
                  key={entry.id}
                  className="ns-card flex items-center justify-between gap-3 rounded-[18px] p-3.5"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span
                      aria-hidden="true"
                      className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${
                        isSurplus
                          ? 'bg-[#E6ECFB] text-[#0B3D91] dark:bg-[#122846] dark:text-[#00A3D9]'
                          : isOut
                            ? 'bg-[#FF5CAE]/12 text-[#D9267B] dark:bg-[#FF5CAE]/15 dark:text-[#FF5CAE]'
                            : 'bg-[#059669]/10 text-[#059669] dark:bg-[#10B981]/15 dark:text-[#10B981]'
                      }`}
                    >
                      <FontAwesomeIcon
                        icon={isSurplus ? faCoins : isOut ? faArrowUp : faArrowDown}
                        className="h-4 w-4"
                      />
                    </span>

                    <div className="min-w-0 flex-1">
                      <p className="font-display truncate text-[17px] leading-[1.08] font-extrabold text-[#07152A] dark:text-white">
                        {displayDescription}
                      </p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] font-normal text-[#475569] dark:text-[#94A3B8]">
                        <span
                          className={`inline-flex rounded px-1.5 py-0.5 text-[10px] font-medium ${
                            isSurplus
                              ? 'bg-[#E6ECFB] text-[#0B3D91] dark:bg-[#122846] dark:text-[#00A3D9]'
                              : isOut
                                ? 'bg-[#FF5CAE]/12 text-[#D9267B] dark:bg-[#FF5CAE]/15 dark:text-[#FF5CAE]'
                                : 'bg-[#059669]/10 text-[#059669] dark:bg-[#10B981]/15 dark:text-[#10B981]'
                          }`}
                        >
                          {label}
                        </span>
                        <span className="tabular-nums">
                          {formatPeriodLabel(entry.periodId, language)} •{' '}
                          {formatShortDate(new Date(entry.createdAt).toISOString(), language)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <span
                      className={`font-display text-lg font-extrabold tabular-nums sm:text-xl ${
                        isOut
                          ? 'text-[#D9267B] dark:text-[#FF5CAE]'
                          : 'text-[#059669] dark:text-[#10B981]'
                      }`}
                    >
                      {isOut ? '-' : '+'}
                      {formatRupiah(entry.amount)}
                    </span>

                    {isSurplus ? (
                      <span className="rounded-md bg-[#EEF6FF] px-2 py-0.5 text-[10.5px] font-medium text-[#475569] dark:bg-[#0A1A30] dark:text-[#94A3B8]">
                        {t.ledger.automaticTag}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void onDeleteEntry(entry.id)}
                        aria-label={`${language === 'en' ? 'Delete entry' : 'Hapus catatan'} ${entry.description}`}
                        className="ns-press relative inline-flex h-9 w-9 items-center justify-center rounded-full text-[#475569] after:absolute after:-inset-1 hover:bg-[#DC2626]/10 hover:text-[#DC2626] dark:text-[#94A3B8] dark:hover:bg-[#F87171]/15 dark:hover:text-[#F87171]"
                      >
                        <FontAwesomeIcon icon={faTrash} className="h-3.5 w-3.5" aria-hidden="true" />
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
