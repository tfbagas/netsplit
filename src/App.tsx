import { AlertTriangle, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AppEntryIntro } from './components/AppEntryIntro'
import { CashLedgerView } from './components/CashLedgerView'
import { DashboardView } from './components/DashboardView'
import { ImportMembersModal } from './components/ImportMembersModal'
import { LanSyncView } from './components/LanSyncView'
import { LiquidGlassDefs } from './components/LiquidGlassDefs'
import { MemberFormModal } from './components/MemberFormModal'
import { MembersView } from './components/MembersView'
import { QrisLightboxModal } from './components/QrisLightboxModal'
import { SettingsView } from './components/SettingsView'
import { TopHeader } from './components/TopHeader'
import {
  DEFAULT_ADMIN_NAME,
  DEFAULT_DUE_DAY,
  DEFAULT_WA_TEMPLATE,
  db,
  deleteAllMembersAndActivePayments,
  factoryResetDatabase,
  getOrCreateSettings,
} from './db/database'
import { TRANSLATIONS } from './i18n/translations'
import { getDeviceName, getOrCreateDeviceId } from './services/syncEngine'
import type {
  ActiveTab,
  AppLanguage,
  AppSettings,
  BillingPeriod,
  CashLedgerEntry,
  Member,
  Payment,
  PaymentStatus,
  RoundingStep,
  StagingMemberRow,
} from './types'
import { syncPeriodPaymentsAndSurplus } from './utils/billing'
import {
  deriveNickname,
  formatPeriodLabel,
  generateId,
  getCurrentPeriodId,
  normalizeWhatsapp,
  shiftPeriodId,
} from './utils/format'
import {
  exitNativeApp,
  registerNativeBackButton,
  syncNativeStatusBar,
} from './utils/nativeBridge'

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard')
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem('netsplit-theme') === 'dark' ? 'dark' : 'light'
    } catch {
      return 'light'
    }
  })
  const [language, setLanguage] = useState<AppLanguage>(() => {
    try {
      return localStorage.getItem('netsplit-lang') === 'en' ? 'en' : 'id'
    } catch {
      return 'id'
    }
  })

  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [toast, setToast] = useState<string>('')
  const [introVisible, setIntroVisible] = useState(false)

  const [importModalOpen, setImportModalOpen] = useState(false)
  const [quickAddModalOpen, setQuickAddModalOpen] = useState(false)
  const [qrisModalOpen, setQrisModalOpen] = useState(false)
  const [childModalOpen, setChildModalOpen] = useState(false)
  const [periodDirection, setPeriodDirection] = useState<'next' | 'prev' | null>(null)
  const [exportingFormat, setExportingFormat] = useState<'pdf' | 'excel' | null>(null)
  const [settingsVersion, setSettingsVersion] = useState(0)
  const [settingsSavedPulse, setSettingsSavedPulse] = useState(false)
  const [dataRevision, setDataRevision] = useState(0)

  const [members, setMembers] = useState<Member[]>([])
  const [periods, setPeriods] = useState<BillingPeriod[]>([])
  const [activePeriodId, setActivePeriodId] = useState<string>('')
  const [allPayments, setAllPayments] = useState<Payment[]>([])
  const [cashLedger, setCashLedger] = useState<CashLedgerEntry[]>([])
  const [settings, setSettings] = useState<AppSettings>({
    id: 'default',
    adminName: DEFAULT_ADMIN_NAME,
    paymentInfo: '',
    defaultDueDay: DEFAULT_DUE_DAY,
    dueReminderEnabled: true,
    waTemplate: DEFAULT_WA_TEMPLATE,
    profilePhotoDataUrl: '',
    qrisImageDataUrl: '',
    language: 'id',
    introEnabled: true,
    updatedAt: 0,
  })

  const [deviceMeta] = useState(() => ({
    name: getDeviceName(),
    shortId: getOrCreateDeviceId().slice(0, 7),
  }))

  const t = TRANSLATIONS[language]

  useEffect(() => {
    const root = document.documentElement
    if (theme === 'dark') {
      root.classList.add('dark')
    } else {
      root.classList.remove('dark')
    }
    try {
      localStorage.setItem('netsplit-theme', theme)
    } catch {
      // Ignore storage errors
    }
    void syncNativeStatusBar(theme)
  }, [theme])

  useEffect(() => {
    document.documentElement.lang = language
    try {
      localStorage.setItem('netsplit-lang', language)
    } catch {
      // Ignore storage errors
    }
  }, [language])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(''), 4200)
    return () => window.clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    if (!settingsSavedPulse) return
    const timer = window.setTimeout(() => setSettingsSavedPulse(false), 2200)
    return () => window.clearTimeout(timer)
  }, [settingsSavedPulse])

  const loadAllData = useCallback(async (preferredPeriodId?: string) => {
    setLoadError('')
    try {
      const loadedSettings = await getOrCreateSettings()
      let loadedPeriods = await db.billingPeriods.toArray()

      if (loadedPeriods.length === 0) {
        const currentId = getCurrentPeriodId()
        const initialPeriod: BillingPeriod = {
          id: currentId,
          label: formatPeriodLabel(currentId),
          totalBill: 0,
          splitMode: 'equal',
          roundingStep: 1000,
          updatedAt: Date.now(),
        }
        await db.billingPeriods.put(initialPeriod)
        loadedPeriods = [initialPeriod]
      }

      loadedPeriods.sort((a, b) => b.id.localeCompare(a.id))

      const [loadedMembers, loadedPayments, loadedLedger] = await Promise.all([
        db.members.toArray(),
        db.payments.toArray(),
        db.cashLedger.toArray(),
      ])

      setSettings(loadedSettings)
      if (loadedSettings.language === 'en' || loadedSettings.language === 'id') {
        setLanguage(loadedSettings.language)
      }
      setPeriods(loadedPeriods)
      setMembers(loadedMembers)
      setAllPayments(loadedPayments)
      setCashLedger(loadedLedger)
      setDataRevision((v) => v + 1)

      setActivePeriodId((prev) => {
        const target = preferredPeriodId ?? prev
        if (target && loadedPeriods.some((p) => p.id === target)) {
          return target
        }
        return loadedPeriods[0]?.id ?? ''
      })
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : 'Gagal membaca database lokal (IndexedDB). Periksa izin penyimpanan browser Anda.',
      )
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const loadedSettings = await getOrCreateSettings()
        let loadedPeriods = await db.billingPeriods.toArray()

        if (loadedPeriods.length === 0) {
          const currentId = getCurrentPeriodId()
          const initialPeriod: BillingPeriod = {
            id: currentId,
            label: formatPeriodLabel(currentId),
            totalBill: 0,
            splitMode: 'equal',
            roundingStep: 1000,
            updatedAt: Date.now(),
          }
          await db.billingPeriods.put(initialPeriod)
          loadedPeriods = [initialPeriod]
        }

        loadedPeriods.sort((a, b) => b.id.localeCompare(a.id))

        const [loadedMembers, loadedPayments, loadedLedger] = await Promise.all([
          db.members.toArray(),
          db.payments.toArray(),
          db.cashLedger.toArray(),
        ])

        if (cancelled) return
        setSettings(loadedSettings)
        if (loadedSettings.language === 'en' || loadedSettings.language === 'id') {
          setLanguage(loadedSettings.language)
        }
        setPeriods(loadedPeriods)
        setMembers(loadedMembers)
        setAllPayments(loadedPayments)
        setCashLedger(loadedLedger)
        setActivePeriodId(loadedPeriods[0]?.id ?? '')
        if (loadedSettings.introEnabled !== false) {
          setIntroVisible(true)
        }
      } catch (err) {
        if (cancelled) return
        setLoadError(
          err instanceof Error
            ? err.message
            : 'Gagal membaca database lokal (IndexedDB). Periksa izin penyimpanan browser Anda.',
        )
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()

    return () => {
      cancelled = true
    }
  }, [])

  const activePeriod = useMemo(
    () => periods.find((p) => p.id === activePeriodId) ?? periods[0] ?? null,
    [periods, activePeriodId],
  )

  const activePeriodPayments = useMemo(
    () => allPayments.filter((p) => p.periodId === activePeriod?.id),
    [allPayments, activePeriod?.id],
  )

  const membersSummary = useMemo(() => {
    const activeCount = members.filter((m) => m.status === 'active').length
    const leaveCount = members.filter((m) => m.status === 'leave').length
    const macCount = members.reduce(
      (sum, m) => sum + m.devices.filter((d) => Boolean(d.macAddress)).length,
      0,
    )
    return `${members.length} ${t.members.registered} • ${activeCount} ${t.members.active.toLowerCase()} • ${leaveCount} ${t.members.leave.toLowerCase()} • ${macCount} ${t.members.macCount}`
  }, [members, t])

  const handleChangeLanguage = async (nextLang: AppLanguage) => {
    setLanguage(nextLang)
    const updated: AppSettings = {
      ...settings,
      language: nextLang,
      updatedAt: Date.now(),
    }
    await db.settings.put(updated)
    setSettings(updated)
  }

  const handleSelectPeriod = useCallback((periodId: string, direction?: 'next' | 'prev') => {
    setPeriodDirection(direction ?? null)
    setActivePeriodId(periodId)
  }, [])

  const handleCreateOrOpenPeriod = useCallback(
    async (periodId: string, direction?: 'next' | 'prev') => {
      setPeriodDirection(direction ?? null)
      const existing = await db.billingPeriods.get(periodId)
      let targetPeriod: BillingPeriod
      if (existing) {
        targetPeriod = existing
      } else {
        const templateBill = activePeriod?.totalBill ?? 0
        const templateRounding = activePeriod?.roundingStep ?? 1000
        targetPeriod = {
          id: periodId,
          label: formatPeriodLabel(periodId),
          totalBill: templateBill,
          splitMode: 'equal',
          roundingStep: templateRounding,
          updatedAt: Date.now(),
        }
        await db.billingPeriods.put(targetPeriod)
      }
      await syncPeriodPaymentsAndSurplus(targetPeriod)
      await loadAllData(periodId)
      setToast(
        t.toasts.periodOpened.replace('{label}', formatPeriodLabel(targetPeriod.id, language)),
      )
    },
    [activePeriod?.totalBill, activePeriod?.roundingStep, language, loadAllData, t.toasts.periodOpened],
  )

  // Desktop keyboard shortcuts: '/' search, '[' & ']' switch month, '1'-'4' switch tabs
  const hideMobileDock = importModalOpen || quickAddModalOpen || qrisModalOpen || childModalOpen

  const nativeBackStateRef = useRef({
    introVisible,
    importModalOpen,
    quickAddModalOpen,
    qrisModalOpen,
    childModalOpen,
    activeTab,
  })

  useEffect(() => {
    nativeBackStateRef.current = {
      introVisible,
      importModalOpen,
      quickAddModalOpen,
      qrisModalOpen,
      childModalOpen,
      activeTab,
    }
  }, [introVisible, importModalOpen, quickAddModalOpen, qrisModalOpen, childModalOpen, activeTab])

  // Android native system back gesture: close open modal/dialog first, then return to dashboard, then exit
  useEffect(() => {
    return registerNativeBackButton(() => {
      const state = nativeBackStateRef.current
      if (state.introVisible) {
        setIntroVisible(false)
        return
      }
      if (state.importModalOpen) {
        window.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
        )
        return
      }
      if (state.quickAddModalOpen) {
        setQuickAddModalOpen(false)
        return
      }
      if (state.qrisModalOpen) {
        setQrisModalOpen(false)
        return
      }
      if (state.childModalOpen || document.querySelector('[role="menu"], [role="dialog"]')) {
        window.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
        )
        return
      }
      if (state.activeTab !== 'dashboard') {
        setActiveTab('dashboard')
        return
      }
      exitNativeApp()
    })
  }, [])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (introVisible || hideMobileDock) return
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const target = e.target as HTMLElement | null
      const tag = target?.tagName
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target?.isContentEditable
      ) {
        return
      }

      if (e.key === '/') {
        const searchEl = document.querySelector<HTMLInputElement>('input[data-ns-search="true"]')
        if (searchEl) {
          e.preventDefault()
          searchEl.focus()
          searchEl.select()
        }
        return
      }

      if (activeTab === 'dashboard' && (e.key === '[' || e.key === ']')) {
        e.preventDefault()
        const delta = e.key === ']' ? 1 : -1
        const dir = delta > 0 ? 'next' : 'prev'
        const baseId = activePeriod?.id ?? getCurrentPeriodId()
        const targetId = shiftPeriodId(baseId, delta)
        if (periods.some((p) => p.id === targetId)) {
          handleSelectPeriod(targetId, dir)
        } else {
          void handleCreateOrOpenPeriod(targetId, dir)
        }
        return
      }

      const tabByKey: Record<string, ActiveTab> = {
        '1': 'dashboard',
        '2': 'members',
        '3': 'sync',
        '4': 'settings',
      }
      const nextTab = tabByKey[e.key]
      if (nextTab) {
        e.preventDefault()
        setActiveTab(nextTab)
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    introVisible,
    hideMobileDock,
    activeTab,
    activePeriod?.id,
    periods,
    handleSelectPeriod,
    handleCreateOrOpenPeriod,
  ])

  const handleUpdatePeriodConfig = async (
    periodId: string,
    patch: Partial<Pick<BillingPeriod, 'totalBill' | 'roundingStep'>>,
  ) => {
    const current = await db.billingPeriods.get(periodId)
    if (!current) return
    const updated: BillingPeriod = {
      ...current,
      ...patch,
      splitMode: 'equal',
      updatedAt: Date.now(),
    }
    await db.billingPeriods.put(updated)
    await syncPeriodPaymentsAndSurplus(updated)
    await loadAllData(periodId)
  }

  const handleUpdatePayment = async (
    payment: Payment,
    paidAmount: number,
    status: PaymentStatus,
    notes?: string,
  ) => {
    const updated: Payment = {
      ...payment,
      paidAmount,
      status,
      paidAt:
        status === 'paid'
          ? (payment.paidAt ?? new Date().toISOString())
          : status === 'partial'
            ? (payment.paidAt ?? new Date().toISOString())
            : undefined,
      notes: notes !== undefined ? notes : payment.notes,
      updatedAt: Date.now(),
    }
    await db.payments.put(updated)
    await loadAllData(payment.periodId)
  }

  const handleSaveMember = async (member: Member) => {
    await db.members.put(member)
    if (activePeriod) {
      await syncPeriodPaymentsAndSurplus(activePeriod)
    }
    await loadAllData(activePeriod?.id)
    setToast(t.toasts.memberSaved.replace('{name}', member.fullName))
  }

  const handleQuickUpdateMember = async (
    memberId: string,
    patch: Partial<Pick<Member, 'whatsapp' | 'customDueDay'>>,
  ) => {
    const existing = await db.members.get(memberId)
    if (!existing) return
    const updated: Member = {
      ...existing,
      ...patch,
      updatedAt: Date.now(),
    }
    await db.members.put(updated)
    await loadAllData(activePeriod?.id)
    setToast(t.toasts.memberUpdated.replace('{name}', existing.fullName))
  }

  const handleDeleteMember = async (memberId: string) => {
    await db.members.delete(memberId)
    if (activePeriod) {
      await syncPeriodPaymentsAndSurplus(activePeriod)
    }
    await loadAllData(activePeriod?.id)
    setToast(t.toasts.memberDeleted)
  }

  const handleDeleteAllMembers = async () => {
    await deleteAllMembersAndActivePayments(activePeriod?.id)
    await loadAllData(activePeriod?.id)
    setToast(t.toasts.allMembersDeleted)
  }

  const handleFactoryReset = async () => {
    await factoryResetDatabase()
    await loadAllData()
    setSettingsVersion((v) => v + 1)
    setActiveTab('dashboard')
    setToast(t.toasts.factoryResetDone)
  }

  const handleCommitImport = async (rows: StagingMemberRow[]) => {
    const now = Date.now()
    const newMembers: Member[] = rows.map((row) => ({
      id: generateId(),
      fullName: row.fullName.trim(),
      nickname: deriveNickname(row.fullName),
      whatsapp: normalizeWhatsapp(row.whatsapp),
      divisionOrRoom: row.divisionOrRoom.trim(),
      customDueDay: null,
      devices: [],
      status: 'active',
      updatedAt: now,
    }))

    await db.members.bulkPut(newMembers)
    if (activePeriod) {
      await syncPeriodPaymentsAndSurplus(activePeriod)
    }
    await loadAllData(activePeriod?.id)
    setToast(t.toasts.importedMembers.replace('{count}', String(newMembers.length)))
  }

  const handleAddManualLedger = async (payload: {
    periodId: string
    type: 'manual_in' | 'manual_out'
    amount: number
    description: string
  }) => {
    const entry: CashLedgerEntry = {
      id: generateId(),
      periodId: payload.periodId,
      type: payload.type,
      amount: payload.amount,
      description: payload.description,
      createdAt: Date.now(),
    }
    await db.cashLedger.put(entry)
    await loadAllData(activePeriod?.id)
    setToast(t.toasts.ledgerAdded)
  }

  const handleDeleteLedgerEntry = async (id: string) => {
    await db.cashLedger.delete(id)
    await loadAllData(activePeriod?.id)
    setToast(t.toasts.ledgerDeleted)
  }

  const handleSaveSettings = async (next: Omit<AppSettings, 'id' | 'updatedAt'>) => {
    const record: AppSettings = {
      id: 'default',
      ...next,
      updatedAt: Date.now(),
    }
    await db.settings.put(record)
    setSettings(record)
    setSettingsSavedPulse(true)
    setToast(t.toasts.settingsSaved)
  }

  const handleToggleDueReminder = async (enabled: boolean) => {
    const record: AppSettings = {
      ...settings,
      dueReminderEnabled: enabled,
      updatedAt: Date.now(),
    }
    await db.settings.put(record)
    setSettings(record)
    setSettingsVersion((v) => v + 1)
    setToast(enabled ? t.toasts.dueReminderOn : t.toasts.dueReminderOff)
  }

  const handleExportReport = async (format: 'pdf' | 'excel') => {
    if (!activePeriod) return
    setExportingFormat(format)
    try {
      const reports = await import('./utils/reports')
      const ctx = {
        period: activePeriod,
        members,
        payments: activePeriodPayments,
        cashLedger,
        settings,
      }
      const fileName =
        format === 'pdf'
          ? await reports.exportPeriodReportPdf(ctx)
          : await reports.exportPeriodReportExcel(ctx)
      setToast(t.toasts.reportDownloaded.replace('{file}', fileName))
    } catch (err) {
      setToast(err instanceof Error ? err.message : t.toasts.reportFailed)
    } finally {
      setExportingFormat(null)
    }
  }

  const handleUpdateActiveRounding = async (step: RoundingStep) => {
    if (!activePeriod) return
    await handleUpdatePeriodConfig(activePeriod.id, { roundingStep: step })
    setToast(
      step === 0
        ? t.toasts.roundingOff
        : t.toasts.roundingSet.replace('{step}', String(step)),
    )
  }

  return (
    <div className="ns-canvas-dots relative min-h-dvh bg-[#F4F5F7] text-[#141619] transition-colors dark:bg-[#141619] dark:text-[#F8FAFC]">
      {/* Global SVG Optical Lens Displacement Filter for Apple iOS 26 Liquid Glass */}
      <LiquidGlassDefs />

      {/* Background Watermark NETSPLIT at 3% opacity */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 flex items-center justify-center overflow-hidden select-none"
      >
        <span className="text-[19vw] leading-none font-extrabold tracking-[0.06em] text-[#141619] opacity-[0.03] dark:text-white dark:opacity-[0.03]">
          NETSPLIT
        </span>
      </div>

      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[110] focus:rounded-full focus:bg-[#0A21C0] focus:px-4 focus:py-2 focus:text-xs focus:font-bold focus:text-white"
      >
        {language === 'en' ? 'Skip to main content' : 'Langsung ke konten utama'}
      </a>

      {/* Editorial Typographic Intro Overlay */}
      <AppEntryIntro
        visible={introVisible}
        greetingName={settings.adminName || DEFAULT_ADMIN_NAME}
        periodLabel={
          activePeriod
            ? formatPeriodLabel(activePeriod.id, language)
            : formatPeriodLabel(getCurrentPeriodId(), language)
        }
        helloWord={t.header.hello}
        skipLabel={t.intro.skip}
        theme={theme}
        language={language}
        onDismiss={() => setIntroVisible(false)}
      />

      {/* Top Header + Centered Liquid Glass Pill Nav + Mobile Floating Dock */}
      <TopHeader
        activeTab={activeTab}
        onSelectTab={(tab) => {
          setChildModalOpen(false)
          setActiveTab(tab)
        }}
        settings={settings}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
        language={language}
        onChangeLanguage={(lang) => void handleChangeLanguage(lang)}
        t={t}
        periods={periods}
        activePeriod={activePeriod}
        periodDirection={periodDirection}
        onSelectPeriod={handleSelectPeriod}
        onCreateOrOpenPeriod={handleCreateOrOpenPeriod}
        exportingFormat={exportingFormat}
        onExportReport={handleExportReport}
        membersSummary={membersSummary}
        onOpenImport={() => setImportModalOpen(true)}
        onOpenQuickAdd={() => setQuickAddModalOpen(true)}
        deviceMeta={deviceMeta}
        settingsSavedPulse={settingsSavedPulse}
        hideMobileDock={hideMobileDock}
      />

      {/* Animated Floating Toast Notification */}
      {toast && (
        <div
          key={toast}
          role="status"
          className="ns-toast-in fixed right-4 bottom-24 z-40 flex max-w-sm items-center gap-2.5 rounded-full bg-[#141619] py-2.5 pr-2.5 pl-4 text-xs font-bold text-white shadow-xl lg:bottom-6 dark:bg-white dark:text-[#141619]"
        >
          <span className="truncate">{toast}</span>
          <button
            type="button"
            onClick={() => setToast('')}
            aria-label={t.toasts.closeToastAria}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/15 hover:bg-white/25 dark:bg-black/10 dark:hover:bg-black/20"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Main Content Container */}
      <main
        id="main-content"
        className="relative z-10 mx-auto max-w-[1360px] px-4 pt-3 pb-24 sm:px-6 lg:px-10 lg:pb-12"
      >
        {loading ? (
          <div role="status" className="ns-card rounded-[24px] px-6 py-16 text-center">
            <p className="text-sm font-bold text-[#475569] dark:text-[#B3B4BD]">
              {language === 'en' ? 'Loading ledger...' : 'Memuat pembukuan...'}
            </p>
          </div>
        ) : loadError ? (
          <div
            role="alert"
            className="rounded-[24px] border border-[#B23850]/30 bg-[#FDF2F4] p-6 dark:border-[#F4728A]/30 dark:bg-[#2B171D]"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle
                className="mt-0.5 h-5 w-5 shrink-0 text-[#B23850] dark:text-[#FDA4AF]"
                aria-hidden="true"
              />
              <div>
                <h2 className="text-base font-extrabold text-[#9F2B42] dark:text-[#FDA4AF]">
                  {language === 'en' ? 'Failed to Load Local Data' : 'Gagal Memuat Data Lokal'}
                </h2>
                <p className="mt-1 text-xs font-medium text-[#9F2B42]/85 dark:text-[#FECDD3]">
                  {loadError}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setLoading(true)
                    void loadAllData()
                  }}
                  className="ns-press mt-4 inline-flex min-h-11 items-center rounded-full bg-[#B23850] px-5 text-xs font-bold text-white hover:bg-[#992B41]"
                >
                  {language === 'en' ? 'Retry' : 'Coba Muat Ulang'}
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div key={activeTab} className="ns-tab-enter">
            {activeTab === 'dashboard' && (
              <DashboardView
                periods={periods}
                activePeriod={activePeriod}
                periodDirection={periodDirection}
                members={members}
                payments={activePeriodPayments}
                allPayments={allPayments}
                cashLedger={cashLedger}
                settings={settings}
                language={language}
                t={t}
                onUpdatePeriodConfig={handleUpdatePeriodConfig}
                onUpdatePayment={handleUpdatePayment}
                onQuickUpdateMember={handleQuickUpdateMember}
                onOpenImport={() => setImportModalOpen(true)}
                onOpenQuickAdd={() => setQuickAddModalOpen(true)}
                onGoToLedger={() => setActiveTab('ledger')}
                onToggleDueReminder={handleToggleDueReminder}
                onModalOpenChange={setChildModalOpen}
                onNotify={(msg) => setToast(msg)}
              />
            )}

            {activeTab === 'members' && (
              <MembersView
                members={members}
                membersSummary={membersSummary}
                activePeriod={activePeriod}
                activePayments={activePeriodPayments}
                settings={settings}
                language={language}
                t={t}
                onSaveMember={handleSaveMember}
                onQuickUpdateMember={handleQuickUpdateMember}
                onDeleteMember={handleDeleteMember}
                onOpenImport={() => setImportModalOpen(true)}
                onModalOpenChange={setChildModalOpen}
              />
            )}

            {activeTab === 'ledger' && (
              <CashLedgerView
                entries={cashLedger}
                periods={periods}
                activePeriodId={activePeriod?.id ?? getCurrentPeriodId()}
                language={language}
                t={t}
                onAddManualEntry={handleAddManualLedger}
                onDeleteEntry={handleDeleteLedgerEntry}
              />
            )}

            {activeTab === 'sync' && (
              <LanSyncView
                counts={{
                  members: members.length,
                  periods: periods.length,
                  payments: allPayments.length,
                  cashLedger: cashLedger.length,
                }}
                dataRevision={dataRevision}
                language={language}
                t={t}
                onDataSynced={async () => {
                  await loadAllData()
                  setSettingsVersion((v) => v + 1)
                }}
                onNotify={(msg) => setToast(msg)}
              />
            )}

            {activeTab === 'settings' && (
              <SettingsView
                key={settingsVersion}
                settings={settings}
                activePeriod={activePeriod}
                counts={{
                  members: members.length,
                  periods: periods.length,
                  payments: allPayments.length,
                  cashLedger: cashLedger.length,
                }}
                theme={theme}
                language={language}
                t={t}
                onToggleTheme={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
                onChangeLanguage={(lang) => void handleChangeLanguage(lang)}
                onReplayIntro={() => setIntroVisible(true)}
                onOpenQrisLightbox={() => setQrisModalOpen(true)}
                onUpdateRoundingStep={handleUpdateActiveRounding}
                onSaveSettings={handleSaveSettings}
                onRestoredBackup={async () => {
                  await loadAllData()
                  setSettingsVersion((v) => v + 1)
                  setToast(t.toasts.backupRestored)
                }}
                onDeleteAllMembers={handleDeleteAllMembers}
                onFactoryReset={handleFactoryReset}
                onModalOpenChange={setChildModalOpen}
                onNotify={(msg) => setToast(msg)}
              />
            )}
          </div>
        )}
      </main>

      {/* Modals (hide Mobile Floating Bottom Dock automatically) */}
      <ImportMembersModal
        open={importModalOpen}
        existingMembers={members}
        language={language}
        t={t}
        onClose={() => setImportModalOpen(false)}
        onCommitImport={handleCommitImport}
      />

      {quickAddModalOpen && (
        <MemberFormModal
          initial={null}
          defaultDueDay={settings.defaultDueDay}
          language={language}
          t={t}
          onClose={() => setQuickAddModalOpen(false)}
          onSave={handleSaveMember}
        />
      )}

      <QrisLightboxModal
        open={qrisModalOpen}
        imageDataUrl={settings.qrisImageDataUrl ?? ''}
        paymentInfo={settings.paymentInfo}
        adminName={settings.adminName || DEFAULT_ADMIN_NAME}
        language={language}
        onClose={() => setQrisModalOpen(false)}
      />
    </div>
  )
}
