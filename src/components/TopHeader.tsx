import type { IconDefinition } from '@fortawesome/fontawesome-svg-core'
import {
  faArrowLeft,
  faArrowRightArrowLeft,
  faCalendarPlus,
  faCheck,
  faChevronLeft,
  faChevronRight,
  faDownload,
  faFileExcel,
  faFileImport,
  faFileLines,
  faGear,
  faHouse,
  faMoon,
  faPlus,
  faSun,
  faUsers,
  faWifi,
  faXmark,
} from '@fortawesome/free-solid-svg-icons'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Translations } from '../i18n/translations'
import type { ActiveTab, AppLanguage, AppSettings, BillingPeriod } from '../types'
import {
  formatMonthShortOnly,
  formatPeriodLabel,
  getCurrentPeriodId,
  shiftPeriodId,
} from '../utils/format'

interface TopHeaderProps {
  activeTab: ActiveTab
  onSelectTab: (tab: ActiveTab) => void
  settings: AppSettings
  theme: 'light' | 'dark'
  onToggleTheme: () => void
  language: AppLanguage
  onChangeLanguage: (lang: AppLanguage) => void
  t: Translations
  periods: BillingPeriod[]
  activePeriod: BillingPeriod | null
  periodDirection?: 'next' | 'prev' | null
  onSelectPeriod: (periodId: string, direction?: 'next' | 'prev') => void
  onCreateOrOpenPeriod: (periodId: string, direction?: 'next' | 'prev') => Promise<void>
  exportingFormat: 'pdf' | 'excel' | null
  onExportReport: (format: 'pdf' | 'excel') => Promise<void>
  membersSummary?: string
  onOpenImport: () => void
  onOpenQuickAdd: () => void
  deviceMeta?: { name: string; shortId: string }
  settingsSavedPulse?: boolean
  hideMobileDock?: boolean
}

type NavTabId = Exclude<ActiveTab, 'ledger'>

interface PillInteractionState {
  mode: 'pressed' | 'dragging'
  left: number
  width: number
  hoverTab: NavTabId
  stretch: number
  settling: boolean
}

interface PointerDragSession {
  pointerId: number
  startX: number
  lastX: number
  lastTime: number
  vx: number
  grabOffsetX: number
  dragging: boolean
  hoverTab: NavTabId
}

const NAV_IDS: NavTabId[] = ['dashboard', 'members', 'sync', 'settings']

export function TopHeader({
  activeTab,
  onSelectTab,
  settings,
  theme,
  onToggleTheme,
  language,
  onChangeLanguage,
  t,
  periods,
  activePeriod,
  periodDirection = null,
  onSelectPeriod,
  onCreateOrOpenPeriod,
  exportingFormat,
  onExportReport,
  membersSummary,
  onOpenImport,
  onOpenQuickAdd,
  deviceMeta,
  settingsSavedPulse = false,
  hideMobileDock = false,
}: TopHeaderProps) {
  const [exportOpen, setExportOpen] = useState(false)
  const [periodMenuOpen, setPeriodMenuOpen] = useState(false)
  const [newMonthValue, setNewMonthValue] = useState(getCurrentPeriodId())
  const [isScrolled, setIsScrolled] = useState(false)

  const headerRef = useRef<HTMLElement | null>(null)
  const exportRef = useRef<HTMLDivElement | null>(null)
  const periodMenuRef = useRef<HTMLDivElement | null>(null)

  const desktopNavRef = useRef<HTMLElement | null>(null)
  const desktopBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({})
  const [desktopIndicator, setDesktopIndicator] = useState<{
    left: number
    width: number
    navWidth: number
    rects: Partial<Record<NavTabId, { left: number; width: number }>>
    ready: boolean
  }>({ left: 0, width: 0, navWidth: 0, rects: {}, ready: false })
  const [desktopDrag, setDesktopDrag] = useState<PillInteractionState | null>(null)
  const desktopPointerRef = useRef<PointerDragSession | null>(null)
  const desktopSettleTimerRef = useRef<number | null>(null)
  const desktopRafRef = useRef<number | null>(null)
  const desktopPendingFrameRef = useRef<{ clientX: number; time: number } | null>(null)
  const suppressDesktopClickRef = useRef(false)
  const suppressDesktopClickTimerRef = useRef<number | null>(null)

  const mobileDockRef = useRef<HTMLDivElement | null>(null)
  const mobileBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({})
  const [mobileIndicator, setMobileIndicator] = useState<{
    left: number
    width: number
    dockWidth: number
    ready: boolean
  }>({ left: 0, width: 64, dockWidth: 340, ready: false })
  const [mobileDrag, setMobileDrag] = useState<PillInteractionState | null>(null)
  const mobilePointerRef = useRef<PointerDragSession | null>(null)
  const mobileSettleTimerRef = useRef<number | null>(null)
  const mobileRafRef = useRef<number | null>(null)
  const mobilePendingFrameRef = useRef<{ clientX: number; time: number } | null>(null)
  const suppressMobileClickRef = useRef(false)
  const suppressMobileClickTimerRef = useRef<number | null>(null)

  const highlightedTab: NavTabId = activeTab === 'ledger' ? 'dashboard' : activeTab

  useEffect(() => {
    const onScroll = () => setIsScrolled(window.scrollY > 10)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  // Keep --ns-header-h synced so Dashboard sticky bar never overlaps header
  useEffect(() => {
    const el = headerRef.current
    if (!el) return
    const syncHeight = (height?: number) => {
      const measured = Math.ceil(height ?? el.getBoundingClientRect().height)
      if (measured > 0) {
        document.documentElement.style.setProperty('--ns-header-h', `${measured}px`)
      }
    }
    syncHeight()
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver((entries) => {
        const entry = entries[0]
        if (entry) {
          syncHeight(entry.borderBoxSize?.[0]?.blockSize ?? el.getBoundingClientRect().height)
        }
      })
      ro.observe(el)
      return () => ro.disconnect()
    }
    const onResize = () => syncHeight()
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [activeTab])

  useEffect(() => {
    return () => {
      if (desktopSettleTimerRef.current !== null) window.clearTimeout(desktopSettleTimerRef.current)
      if (desktopRafRef.current !== null) window.cancelAnimationFrame(desktopRafRef.current)
      if (suppressDesktopClickTimerRef.current !== null) {
        window.clearTimeout(suppressDesktopClickTimerRef.current)
      }
      if (mobileSettleTimerRef.current !== null) window.clearTimeout(mobileSettleTimerRef.current)
      if (mobileRafRef.current !== null) window.cancelAnimationFrame(mobileRafRef.current)
      if (suppressMobileClickTimerRef.current !== null) {
        window.clearTimeout(suppressMobileClickTimerRef.current)
      }
    }
  }, [])

  const measureDesktopIndicator = useCallback(() => {
    const navEl = desktopNavRef.current
    const btnEl = desktopBtnRefs.current[highlightedTab]
    if (!navEl || !btnEl || btnEl.offsetWidth === 0) return
    const rects: Partial<Record<NavTabId, { left: number; width: number }>> = {}
    for (const id of NAV_IDS) {
      const b = desktopBtnRefs.current[id]
      if (b) rects[id] = { left: b.offsetLeft, width: b.offsetWidth }
    }
    setDesktopIndicator({
      left: btnEl.offsetLeft,
      width: btnEl.offsetWidth,
      navWidth: navEl.clientWidth,
      rects,
      ready: true,
    })
  }, [highlightedTab])

  const measureMobileIndicator = useCallback(() => {
    const dockEl = mobileDockRef.current
    const btnEl = mobileBtnRefs.current[highlightedTab]
    if (!dockEl || !btnEl || btnEl.offsetWidth === 0) return
    setMobileIndicator({
      left: btnEl.offsetLeft,
      width: btnEl.offsetWidth,
      dockWidth: dockEl.clientWidth,
      ready: true,
    })
  }, [highlightedTab])

  useLayoutEffect(() => {
    measureDesktopIndicator()
    measureMobileIndicator()
  }, [measureDesktopIndicator, measureMobileIndicator, language, hideMobileDock])

  useEffect(() => {
    const onResize = () => {
      window.requestAnimationFrame(() => {
        measureDesktopIndicator()
        measureMobileIndicator()
      })
    }
    window.addEventListener('resize', onResize)
    let ro: ResizeObserver | null = null
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(onResize)
      if (desktopNavRef.current) ro.observe(desktopNavRef.current)
      if (mobileDockRef.current) ro.observe(mobileDockRef.current)
    }
    if (document.fonts?.ready) {
      void document.fonts.ready.then(onResize)
    }
    return () => {
      window.removeEventListener('resize', onResize)
      ro?.disconnect()
    }
  }, [measureDesktopIndicator, measureMobileIndicator])

  useEffect(() => {
    if (!exportOpen && !periodMenuOpen) return
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node
      if (exportRef.current && !exportRef.current.contains(target)) {
        setExportOpen(false)
      }
      if (periodMenuRef.current && !periodMenuRef.current.contains(target)) {
        setPeriodMenuOpen(false)
      }
    }
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.code === 'Escape') {
        e.stopPropagation()
        setExportOpen(false)
        setPeriodMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleEsc, true)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleEsc, true)
    }
  }, [exportOpen, periodMenuOpen])

  const computeSlideMetrics = (
    container: HTMLElement,
    btnMap: Record<string, HTMLButtonElement | null>,
    clientX: number,
    grabOffsetX: number,
    padX: number,
  ): { left: number; width: number; nearestTab: NavTabId } => {
    const rect = container.getBoundingClientRect()
    const pointerLocalX = clientX - rect.left
    let nearestTab: NavTabId = highlightedTab
    let minDistance = Number.POSITIVE_INFINITY
    let targetWidth = 44

    for (const id of NAV_IDS) {
      const btn = btnMap[id]
      if (!btn) continue
      const center = btn.offsetLeft + btn.offsetWidth / 2
      const dist = Math.abs(pointerLocalX - center)
      if (dist < minDistance) {
        minDistance = dist
        nearestTab = id
        targetWidth = btn.offsetWidth
      }
    }

    const desiredLeft = pointerLocalX - grabOffsetX
    const maxLeft = Math.max(padX, container.clientWidth - targetWidth - padX)
    const clampedLeft = Math.max(padX, Math.min(maxLeft, desiredLeft))
    return { left: clampedLeft, width: targetWidth, nearestTab }
  }

  const handleDesktopPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return
    const nav = desktopNavRef.current
    if (!nav) return
    const rect = nav.getBoundingClientRect()
    const localX = e.clientX - rect.left
    const withinPill =
      localX >= desktopIndicator.left && localX <= desktopIndicator.left + desktopIndicator.width
    const grabOffsetX = withinPill ? localX - desktopIndicator.left : desktopIndicator.width / 2

    if (desktopSettleTimerRef.current !== null) window.clearTimeout(desktopSettleTimerRef.current)
    if (desktopRafRef.current !== null) window.cancelAnimationFrame(desktopRafRef.current)

    desktopPointerRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      lastX: e.clientX,
      lastTime: e.timeStamp,
      vx: 0,
      grabOffsetX,
      dragging: false,
      hoverTab: highlightedTab,
    }

    if (desktopIndicator.ready) {
      setDesktopDrag({
        mode: 'pressed',
        left: desktopIndicator.left,
        width: desktopIndicator.width,
        hoverTab: highlightedTab,
        stretch: 0,
        settling: false,
      })
    }
  }

  const flushDesktopDragFrame = () => {
    desktopRafRef.current = null
    const pending = desktopPendingFrameRef.current
    const state = desktopPointerRef.current
    const nav = desktopNavRef.current
    if (!pending || !state || !nav || !state.dragging) return

    const dt = Math.max(pending.time - state.lastTime, 8)
    const dx = pending.clientX - state.lastX
    const smoothVx = state.vx * 0.42 + (dx / dt) * 0.58
    state.lastX = pending.clientX
    state.lastTime = pending.time
    state.vx = smoothVx

    const stretch = Math.min(Math.abs(smoothVx) * 0.12, 0.14)
    const metrics = computeSlideMetrics(
      nav,
      desktopBtnRefs.current,
      pending.clientX,
      state.grabOffsetX,
      4,
    )
    state.hoverTab = metrics.nearestTab

    setDesktopDrag({
      mode: 'dragging',
      left: metrics.left,
      width: metrics.width,
      hoverTab: metrics.nearestTab,
      stretch,
      settling: false,
    })

    if (desktopSettleTimerRef.current !== null) window.clearTimeout(desktopSettleTimerRef.current)
    desktopSettleTimerRef.current = window.setTimeout(() => {
      if (!desktopPointerRef.current) return
      desktopPointerRef.current.vx = 0
      setDesktopDrag((prev) =>
        prev && prev.mode === 'dragging' ? { ...prev, stretch: 0, settling: true } : prev,
      )
    }, 68)
  }

  const handleDesktopPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const state = desktopPointerRef.current
    const nav = desktopNavRef.current
    if (!state || !nav || state.pointerId !== e.pointerId) return

    if (!state.dragging) {
      if (Math.abs(e.clientX - state.startX) < 5) return
      state.dragging = true
      state.lastX = state.startX
      state.lastTime = e.timeStamp - 16
      try {
        nav.setPointerCapture(e.pointerId)
      } catch {
        // Ignore if unsupported
      }
      desktopPendingFrameRef.current = { clientX: e.clientX, time: e.timeStamp }
      flushDesktopDragFrame()
      return
    }

    desktopPendingFrameRef.current = { clientX: e.clientX, time: e.timeStamp }
    if (desktopRafRef.current === null) {
      desktopRafRef.current = window.requestAnimationFrame(flushDesktopDragFrame)
    }
  }

  const finishDesktopPointer = (e: React.PointerEvent<HTMLElement>, commit: boolean) => {
    const state = desktopPointerRef.current
    const nav = desktopNavRef.current
    if (!state || state.pointerId !== e.pointerId) return
    const wasDragging = state.dragging
    const targetTab = state.hoverTab
    desktopPointerRef.current = null
    desktopPendingFrameRef.current = null

    if (desktopRafRef.current !== null) window.cancelAnimationFrame(desktopRafRef.current)
    if (desktopSettleTimerRef.current !== null) window.clearTimeout(desktopSettleTimerRef.current)
    setDesktopDrag(null)

    if (nav && wasDragging) {
      try {
        nav.releasePointerCapture(e.pointerId)
      } catch {
        // Ignore
      }
      suppressDesktopClickRef.current = true
      if (suppressDesktopClickTimerRef.current !== null) {
        window.clearTimeout(suppressDesktopClickTimerRef.current)
      }
      suppressDesktopClickTimerRef.current = window.setTimeout(() => {
        suppressDesktopClickRef.current = false
      }, 140)
      if (commit) onSelectTab(targetTab)
    }
  }

  const handleMobilePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    const dock = mobileDockRef.current
    if (!dock) return
    const rect = dock.getBoundingClientRect()
    const localX = e.clientX - rect.left
    const withinPill =
      localX >= mobileIndicator.left && localX <= mobileIndicator.left + mobileIndicator.width
    const grabOffsetX = withinPill ? localX - mobileIndicator.left : mobileIndicator.width / 2

    if (mobileSettleTimerRef.current !== null) window.clearTimeout(mobileSettleTimerRef.current)
    if (mobileRafRef.current !== null) window.cancelAnimationFrame(mobileRafRef.current)

    mobilePointerRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      lastX: e.clientX,
      lastTime: e.timeStamp,
      vx: 0,
      grabOffsetX,
      dragging: false,
      hoverTab: highlightedTab,
    }

    if (mobileIndicator.ready) {
      setMobileDrag({
        mode: 'pressed',
        left: mobileIndicator.left,
        width: mobileIndicator.width,
        hoverTab: highlightedTab,
        stretch: 0,
        settling: false,
      })
    }
  }

  const flushMobileDragFrame = () => {
    mobileRafRef.current = null
    const pending = mobilePendingFrameRef.current
    const state = mobilePointerRef.current
    const dock = mobileDockRef.current
    if (!pending || !state || !dock || !state.dragging) return

    const dt = Math.max(pending.time - state.lastTime, 8)
    const dx = pending.clientX - state.lastX
    const smoothVx = state.vx * 0.42 + (dx / dt) * 0.58
    state.lastX = pending.clientX
    state.lastTime = pending.time
    state.vx = smoothVx

    const stretch = Math.min(Math.abs(smoothVx) * 0.12, 0.14)
    const metrics = computeSlideMetrics(
      dock,
      mobileBtnRefs.current,
      pending.clientX,
      state.grabOffsetX,
      6,
    )
    state.hoverTab = metrics.nearestTab

    setMobileDrag({
      mode: 'dragging',
      left: metrics.left,
      width: metrics.width,
      hoverTab: metrics.nearestTab,
      stretch,
      settling: false,
    })

    if (mobileSettleTimerRef.current !== null) window.clearTimeout(mobileSettleTimerRef.current)
    mobileSettleTimerRef.current = window.setTimeout(() => {
      if (!mobilePointerRef.current) return
      mobilePointerRef.current.vx = 0
      setMobileDrag((prev) =>
        prev && prev.mode === 'dragging' ? { ...prev, stretch: 0, settling: true } : prev,
      )
    }, 68)
  }

  const handleMobilePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = mobilePointerRef.current
    const dock = mobileDockRef.current
    if (!state || !dock || state.pointerId !== e.pointerId) return

    if (!state.dragging) {
      if (Math.abs(e.clientX - state.startX) < 5) return
      state.dragging = true
      state.lastX = state.startX
      state.lastTime = e.timeStamp - 16
      try {
        dock.setPointerCapture(e.pointerId)
      } catch {
        // Ignore
      }
      mobilePendingFrameRef.current = { clientX: e.clientX, time: e.timeStamp }
      flushMobileDragFrame()
      return
    }

    mobilePendingFrameRef.current = { clientX: e.clientX, time: e.timeStamp }
    if (mobileRafRef.current === null) {
      mobileRafRef.current = window.requestAnimationFrame(flushMobileDragFrame)
    }
  }

  const finishMobilePointer = (e: React.PointerEvent<HTMLDivElement>, commit: boolean) => {
    const state = mobilePointerRef.current
    const dock = mobileDockRef.current
    if (!state || state.pointerId !== e.pointerId) return
    const wasDragging = state.dragging
    const targetTab = state.hoverTab
    mobilePointerRef.current = null
    mobilePendingFrameRef.current = null

    if (mobileRafRef.current !== null) window.cancelAnimationFrame(mobileRafRef.current)
    if (mobileSettleTimerRef.current !== null) window.clearTimeout(mobileSettleTimerRef.current)
    setMobileDrag(null)

    if (dock && wasDragging) {
      try {
        dock.releasePointerCapture(e.pointerId)
      } catch {
        // Ignore
      }
      suppressMobileClickRef.current = true
      if (suppressMobileClickTimerRef.current !== null) {
        window.clearTimeout(suppressMobileClickTimerRef.current)
      }
      suppressMobileClickTimerRef.current = window.setTimeout(() => {
        suppressMobileClickRef.current = false
      }, 140)
      if (commit) {
        try {
          navigator.vibrate?.(8)
        } catch {
          // Ignore
        }
        onSelectTab(targetTab)
      }
    }
  }

  const navItems: { id: NavTabId; label: string; icon: IconDefinition }[] = [
    { id: 'dashboard', label: t.nav.dashboard, icon: faHouse },
    { id: 'members', label: t.nav.members, icon: faUsers },
    { id: 'sync', label: t.nav.sync, icon: faArrowRightArrowLeft },
    { id: 'settings', label: t.nav.settings, icon: faGear },
  ]

  const displayName = settings.adminName.trim() || 'Bagas'
  const profilePhoto = settings.profilePhotoDataUrl?.trim() ?? ''
  const hasPhoto = Boolean(profilePhoto)
  const activePeriodIdSafe = activePeriod?.id ?? getCurrentPeriodId()
  const periodLabelCompact = `${formatMonthShortOnly(activePeriodIdSafe, language)} '${activePeriodIdSafe.slice(2, 4)}`
  const periodLabelShort = `${formatMonthShortOnly(activePeriodIdSafe, language)} ${activePeriodIdSafe.slice(0, 4)}`

  const handleStepPeriod = async (delta: -1 | 1) => {
    const baseId = activePeriod?.id ?? getCurrentPeriodId()
    const targetId = shiftPeriodId(baseId, delta)
    const dir = delta > 0 ? 'next' : 'prev'
    if (periods.some((p) => p.id === targetId)) {
      onSelectPeriod(targetId, dir)
    } else {
      await onCreateOrOpenPeriod(targetId, dir)
    }
  }

  const desktopDisplayedTab = desktopDrag ? desktopDrag.hoverTab : highlightedTab
  const mobileDisplayedTab = mobileDrag ? mobileDrag.hoverTab : highlightedTab

  return (
    <>
      {/* Single-Row Compact h-14 Header (Neutral Liquid Glass on Desktop center nav only) */}
      <header
        ref={headerRef}
        className="sticky top-0 z-30 border-b border-[#07152A]/[0.07] bg-[#F4F7FA] pt-[env(safe-area-inset-top)] transition-colors lg:border-b-0 lg:bg-transparent dark:border-[#85CED1]/[0.10] dark:bg-[#07152A] dark:lg:bg-transparent"
      >
        <div className="relative mx-auto flex h-14 max-w-[1360px] items-center justify-between gap-4 px-3 sm:gap-3 sm:px-6 lg:px-10">
          {/* LEFT: Profile photo (32px mobile / 34px desktop, only if set) + Darker Grotesque 800 Greeting + faWifi NetSplit */}
          <div
            className={`flex min-w-0 items-center gap-2 transition-colors duration-200 sm:gap-2.5 lg:rounded-2xl lg:px-2 lg:py-1 ${
              isScrolled ? 'lg:bg-[#F4F7FA]/95 dark:lg:bg-[#07152A]/95' : ''
            }`}
          >
            {activeTab === 'dashboard' ? (
              <>
                {hasPhoto && (
                  <img
                    src={profilePhoto}
                    alt={displayName}
                    width={32}
                    height={32}
                    className="h-8 w-8 shrink-0 rounded-full object-cover ring-1 ring-[#07152A]/12 sm:h-[34px] sm:w-[34px] dark:ring-[#85CED1]/20"
                  />
                )}
                <div className="min-w-0">
                  <h1 className="font-display truncate text-[18px] leading-[1.02] font-extrabold tracking-[-0.025em] text-[#07152A] sm:text-[20px] dark:text-white">
                    {t.header.hello}, {displayName}
                  </h1>
                  <div className="mt-0.5 flex items-center gap-1 text-[#0B3D91] dark:text-[#00A3D9]">
                    <FontAwesomeIcon
                      icon={faWifi}
                      className="shrink-0 text-[10px] text-[#0B3D91] dark:text-[#00A3D9]"
                      aria-hidden="true"
                    />
                    <span className="text-[11px] leading-none font-medium tracking-tight">
                      NetSplit
                    </span>
                  </div>
                </div>
              </>
            ) : activeTab === 'ledger' ? (
              <div className="flex min-w-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => onSelectTab('dashboard')}
                  aria-label={t.nav.backToDashboard}
                  className="ns-press relative inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#07152A]/10 bg-white text-[#07152A] after:absolute after:-inset-1.5 hover:bg-[#EEF6FF] sm:h-9 sm:w-9 dark:border-[#85CED1]/15 dark:bg-[#0E2038] dark:text-white dark:hover:bg-[#122846]"
                >
                  <FontAwesomeIcon icon={faArrowLeft} className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <div className="min-w-0">
                  <h1 className="font-display truncate text-[18px] leading-[1.02] font-extrabold tracking-[-0.025em] text-[#07152A] sm:text-[20px] dark:text-white">
                    {t.ledger.title}
                  </h1>
                  <div className="mt-0.5 flex items-center gap-1 text-[#0B3D91] dark:text-[#00A3D9]">
                    <FontAwesomeIcon
                      icon={faWifi}
                      className="shrink-0 text-[10px] text-[#0B3D91] dark:text-[#00A3D9]"
                      aria-hidden="true"
                    />
                    <span className="text-[11px] leading-none font-medium">NetSplit</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="min-w-0">
                <h1 className="font-display truncate text-[18px] leading-[1.02] font-extrabold tracking-[-0.025em] text-[#07152A] sm:text-[20px] dark:text-white">
                  {activeTab === 'members'
                    ? t.members.shortTitle
                    : activeTab === 'sync'
                      ? t.sync.title
                      : t.settings.shortTitle}
                </h1>
                <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] leading-none font-medium text-[#475569] dark:text-[#94A3B8]">
                  <FontAwesomeIcon
                    icon={faWifi}
                    className="shrink-0 text-[10px] text-[#0B3D91] dark:text-[#00A3D9]"
                    aria-hidden="true"
                  />
                  {activeTab === 'members' && membersSummary ? (
                    <>
                      <span className="sm:hidden">NetSplit</span>
                      <span className="hidden truncate sm:inline">{membersSummary}</span>
                    </>
                  ) : (
                    <span>NetSplit</span>
                  )}
                </p>
              </div>
            )}
          </div>

          {/* CENTER (Desktop Only): Neutral Crystal Apple iOS Liquid Glass Pill Nav */}
          <nav
            ref={desktopNavRef}
            aria-label={t.nav.mainNavAria}
            onPointerDown={handleDesktopPointerDown}
            onPointerMove={handleDesktopPointerMove}
            onPointerUp={(e) => finishDesktopPointer(e, true)}
            onPointerCancel={(e) => finishDesktopPointer(e, false)}
            style={{ touchAction: 'none' }}
            className="relative hidden h-[42px] shrink-0 cursor-grab select-none items-center gap-1 rounded-full p-1 active:cursor-grabbing lg:flex xl:absolute xl:left-1/2 xl:-translate-x-1/2"
          >
            <span aria-hidden="true" className="ns-nav-glass-track" />

            {navItems.map((item, idx) => {
              const isIdleCovered =
                !desktopDrag && desktopIndicator.ready && desktopDisplayedTab === item.id
              return (
                <button
                  key={item.id}
                  ref={(el) => {
                    desktopBtnRefs.current[item.id] = el
                  }}
                  type="button"
                  title={`${item.label} (${idx + 1})`}
                  aria-current={highlightedTab === item.id ? 'page' : undefined}
                  onClick={() => {
                    if (suppressDesktopClickRef.current) return
                    onSelectTab(item.id)
                  }}
                  className={`relative z-[1] inline-flex h-[34px] items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium whitespace-nowrap text-[#475569] outline-none transition-colors duration-150 hover:text-[#07152A] focus-visible:ring-2 focus-visible:ring-[#0B3D91] dark:text-[#94A3B8] dark:hover:text-white dark:focus-visible:ring-[#00A3D9] ${
                    isIdleCovered ? 'opacity-0' : 'opacity-100'
                  }`}
                >
                  <FontAwesomeIcon icon={item.icon} className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              )
            })}

            {(desktopIndicator.ready || desktopDrag) &&
              (() => {
                const lensLeft = desktopDrag ? desktopDrag.left : desktopIndicator.left
                const lensWidth = desktopDrag ? desktopDrag.width : desktopIndicator.width
                const motionClass = desktopDrag
                  ? desktopDrag.mode === 'pressed'
                    ? 'ns-liquid-pill-pressed'
                    : desktopDrag.settling
                      ? 'ns-liquid-pill-dragging ns-liquid-pill-settling'
                      : 'ns-liquid-pill-dragging'
                  : 'ns-spring-pill'
                const counterMotionClass = desktopDrag
                  ? desktopDrag.mode === 'pressed'
                    ? 'ns-liquid-pill-pressed'
                    : desktopDrag.settling
                      ? 'ns-liquid-pill-settling'
                      : ''
                  : 'ns-spring-pill'

                return (
                  <span
                    aria-hidden="true"
                    className={`ns-liquid-lens pointer-events-none absolute top-1 bottom-1 left-0 z-[2] ${motionClass}`}
                    style={{
                      width: `${lensWidth}px`,
                      transform: desktopDrag
                        ? `translate3d(${lensLeft}px, 0, 0) scaleX(${(1.08 + desktopDrag.stretch).toFixed(3)}) scaleY(${(1.08 - desktopDrag.stretch * 0.15).toFixed(3)})`
                        : `translate3d(${lensLeft}px, 0, 0) scale(1, 1)`,
                    }}
                  >
                    <span className="ns-liquid-lens-rim" />
                    <span className="ns-liquid-lens-core" />
                    <span className="ns-liquid-lens-optics">
                      <span
                        className={`relative block h-full ${counterMotionClass}`}
                        style={{
                          width: `${desktopIndicator.navWidth}px`,
                          transform: `translate3d(${-lensLeft}px, 0, 0)`,
                        }}
                      >
                        {navItems.map((item) => {
                          const rect = desktopIndicator.rects[item.id]
                          if (!rect) return null
                          return (
                            <span
                              key={item.id}
                              style={{ left: `${rect.left}px`, width: `${rect.width}px` }}
                              className="absolute inset-y-0 inline-flex items-center justify-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold whitespace-nowrap text-[#07152A] dark:text-white"
                            >
                              <FontAwesomeIcon
                                icon={item.icon}
                                className="h-3.5 w-3.5 shrink-0"
                                aria-hidden="true"
                              />
                              <span>{item.label}</span>
                            </span>
                          )
                        })}
                      </span>
                    </span>
                  </span>
                )
              })()}
          </nav>

          {/* RIGHT: Compact Month Stepper + Theme + ID|EN + Solid Export (gap-1 mobile for >=16px breathing room) */}
          <div
            className={`flex shrink-0 items-center gap-1 transition-colors duration-200 sm:gap-1.5 lg:rounded-2xl lg:p-1 ${
              isScrolled ? 'lg:bg-[#F4F7FA]/95 dark:lg:bg-[#07152A]/95' : ''
            }`}
          >
            {/* Compact Month Stepper < Des '26 > (h-8 px-2 text-[11px] on Mobile / h-9 sm+) */}
            {activeTab === 'dashboard' && (
              <div ref={periodMenuRef} className="relative">
                <div className="inline-flex h-8 items-center rounded-full border border-[#07152A]/[0.08] bg-white px-2 text-[11px] shadow-2xs sm:h-9 sm:px-2.5 sm:text-xs dark:border-[#85CED1]/[0.12] dark:bg-[#0E2038]">
                  <button
                    type="button"
                    onClick={() => void handleStepPeriod(-1)}
                    title={t.header.prevMonthAria}
                    aria-label={t.header.prevMonthAria}
                    className="ns-press relative inline-flex h-6 w-4 items-center justify-center rounded-full text-[#475569] after:absolute after:-inset-y-2.5 after:inset-x-0 hover:bg-[#EEF6FF] hover:text-[#07152A] sm:h-7 sm:w-5 dark:text-[#94A3B8] dark:hover:bg-white/10 dark:hover:text-white"
                  >
                    <FontAwesomeIcon icon={faChevronLeft} className="h-2.5 w-2.5 sm:h-3 sm:w-3" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-expanded={periodMenuOpen}
                    aria-haspopup="dialog"
                    onClick={() => setPeriodMenuOpen((v) => !v)}
                    className="relative inline-flex h-6 items-center px-1 text-[11px] font-semibold whitespace-nowrap tabular-nums text-[#07152A] after:absolute after:-inset-y-2.5 after:inset-x-0 sm:h-7 sm:px-1.5 sm:text-xs dark:text-white"
                  >
                    <span
                      key={activePeriod?.id ?? 'cur'}
                      className={
                        periodDirection === 'next'
                          ? 'ns-period-next inline-block'
                          : periodDirection === 'prev'
                            ? 'ns-period-prev inline-block'
                            : 'inline-block'
                      }
                    >
                      <span className="xl:hidden">{periodLabelCompact}</span>
                      <span className="hidden xl:inline">{periodLabelShort}</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleStepPeriod(1)}
                    title={t.header.nextMonthAria}
                    aria-label={t.header.nextMonthAria}
                    className="ns-press relative inline-flex h-6 w-4 items-center justify-center rounded-full text-[#475569] after:absolute after:-inset-y-2.5 after:inset-x-0 hover:bg-[#EEF6FF] hover:text-[#07152A] sm:h-7 sm:w-5 dark:text-[#94A3B8] dark:hover:bg-white/10 dark:hover:text-white"
                  >
                    <FontAwesomeIcon icon={faChevronRight} className="h-2.5 w-2.5 sm:h-3 sm:w-3" aria-hidden="true" />
                  </button>
                </div>

                {periodMenuOpen && (
                  <div
                    role="dialog"
                    aria-label={t.header.selectMonth}
                    className="ns-card ns-modal-panel fixed inset-x-3.5 top-[calc(var(--ns-header-h,56px)+6px)] z-40 rounded-[20px] p-3.5 shadow-xl sm:absolute sm:inset-x-auto sm:top-full sm:right-0 sm:mt-2 sm:w-72"
                  >
                    <div className="mb-2 flex items-center justify-between">
                      <span className="font-display text-base font-extrabold text-[#07152A] dark:text-white">
                        {t.header.selectMonth}
                      </span>
                      <button
                        type="button"
                        onClick={() => setPeriodMenuOpen(false)}
                        aria-label={t.header.cancel}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[#475569] hover:bg-[#EEF6FF] dark:text-[#94A3B8] dark:hover:bg-white/10"
                      >
                        <FontAwesomeIcon icon={faXmark} className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                    <div className="max-h-40 space-y-1 overflow-y-auto">
                      {periods.map((p) => {
                        const selected = p.id === activePeriod?.id
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => {
                              const dir =
                                activePeriod && p.id > activePeriod.id
                                  ? 'next'
                                  : activePeriod && p.id < activePeriod.id
                                    ? 'prev'
                                    : undefined
                              onSelectPeriod(p.id, dir)
                              setPeriodMenuOpen(false)
                            }}
                            className={`flex min-h-10 w-full items-center justify-between rounded-xl px-3 text-xs font-medium ${
                              selected
                                ? 'bg-[#07152A] font-semibold text-white dark:bg-[#00A3D9] dark:font-bold dark:text-[#07152A]'
                                : 'text-[#07152A] hover:bg-[#EEF6FF] dark:text-white dark:hover:bg-[#122846]'
                            }`}
                          >
                            <span>{formatPeriodLabel(p.id, language)}</span>
                            <span className="font-mono-tech text-[11px] opacity-75">{p.id}</span>
                          </button>
                        )
                      })}
                    </div>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault()
                        if (!/^\d{4}-\d{2}$/.test(newMonthValue)) return
                        void onCreateOrOpenPeriod(newMonthValue, 'next').then(() =>
                          setPeriodMenuOpen(false),
                        )
                      }}
                      className="mt-3 border-t border-[#07152A]/8 pt-3 dark:border-[#85CED1]/12"
                    >
                      <label
                        htmlFor="header-new-month"
                        className="block text-[11px] font-medium text-[#475569] dark:text-[#94A3B8]"
                      >
                        {t.header.newPeriod}
                      </label>
                      <div className="mt-1.5 flex gap-1.5">
                        <input
                          id="header-new-month"
                          type="month"
                          required
                          value={newMonthValue}
                          onChange={(e) => setNewMonthValue(e.target.value)}
                          className="ns-well min-h-10 flex-1 rounded-xl px-2.5 text-xs font-medium text-[#07152A] dark:text-white"
                        />
                        <button
                          type="submit"
                          className="ns-press inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[#07152A] px-3 text-xs font-semibold text-white hover:bg-[#0B3D91] dark:bg-[#00A3D9] dark:font-bold dark:text-[#07152A] dark:hover:bg-[#38BDF8]"
                        >
                          <FontAwesomeIcon
                            icon={faCalendarPlus}
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                          <span>OK</span>
                        </button>
                      </div>
                    </form>
                  </div>
                )}
              </div>
            )}

            {/* Theme Icon Button (h-8 w-8 Mobile / h-9 w-9 Desktop) */}
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'light' ? t.header.darkMode : t.header.lightMode}
              className="ns-press relative inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#07152A]/[0.08] bg-white text-[#07152A] shadow-2xs after:absolute after:-inset-1.5 hover:bg-[#EEF6FF] sm:h-9 sm:w-9 dark:border-[#85CED1]/[0.12] dark:bg-[#0E2038] dark:text-[#FBBF24] dark:hover:bg-[#122846]"
            >
              <FontAwesomeIcon
                icon={theme === 'light' ? faMoon : faSun}
                className="h-3.5 w-3.5"
                aria-hidden="true"
              />
            </button>

            {/* Compact ID | EN Toggle (h-8 Mobile / h-9 Desktop) */}
            <div
              role="group"
              aria-label={language === 'en' ? 'App language' : 'Bahasa aplikasi'}
              className="relative inline-flex h-8 items-center rounded-full border border-[#07152A]/[0.08] bg-white p-0.5 shadow-2xs sm:h-9 dark:border-[#85CED1]/[0.12] dark:bg-[#0E2038]"
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-0.5 bottom-0.5 left-0.5 w-[calc(50%-2px)] rounded-full bg-[#07152A] dark:bg-[#00A3D9]"
                style={{
                  transform: language === 'en' ? 'translate3d(100%, 0, 0)' : 'translate3d(0, 0, 0)',
                  transition: 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)',
                }}
              />
              {(['id', 'en'] as const).map((code) => {
                const active = language === code
                return (
                  <button
                    key={code}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onChangeLanguage(code)}
                    className={`relative z-10 inline-flex h-7 min-w-5.5 items-center justify-center rounded-full px-1.5 text-[10px] font-semibold uppercase transition-colors after:absolute after:-inset-y-2 after:inset-x-0 sm:h-8 sm:min-w-7 sm:px-2 sm:text-[11px] ${
                      active
                        ? 'text-white dark:font-bold dark:text-[#07152A]'
                        : 'text-[#475569] hover:text-[#07152A] dark:text-[#94A3B8] dark:hover:text-white'
                    }`}
                  >
                    {code}
                  </button>
                )
              })}
            </div>

            {/* Solid High-Contrast Export Button (h-8 w-8 Mobile / h-9 Desktop) */}
            {activeTab === 'dashboard' && (
              <div ref={exportRef} className="relative">
                <button
                  type="button"
                  disabled={!activePeriod || exportingFormat !== null}
                  aria-haspopup="menu"
                  aria-expanded={exportOpen}
                  aria-label={t.header.export}
                  onClick={() => setExportOpen((v) => !v)}
                  className="ns-press ns-disabled-btn relative inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#07152A] text-xs font-semibold text-white shadow-2xs after:absolute after:-inset-1.5 hover:bg-[#0B3D91] sm:h-9 sm:w-auto sm:gap-1.5 sm:px-3.5 dark:bg-[#00A3D9] dark:font-bold dark:text-[#07152A] dark:hover:bg-[#38BDF8]"
                >
                  <FontAwesomeIcon
                    icon={faDownload}
                    className="h-3.5 w-3.5 shrink-0"
                    aria-hidden="true"
                  />
                  <span className="hidden sm:inline">
                    {exportingFormat === 'pdf'
                      ? t.header.exportingPdf
                      : exportingFormat === 'excel'
                        ? t.header.exportingExcel
                        : t.header.export}
                  </span>
                </button>

                {exportOpen && (
                  <div
                    role="menu"
                    aria-label={t.header.export}
                    className="ns-card ns-modal-panel absolute right-0 z-40 mt-2 w-68 rounded-[20px] p-2 shadow-xl"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setExportOpen(false)
                        void onExportReport('pdf')
                      }}
                      className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors hover:bg-[#EEF6FF] dark:hover:bg-[#122846]"
                    >
                      <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#0B3D91] text-white dark:bg-[#00A3D9] dark:text-[#07152A]">
                        <FontAwesomeIcon icon={faFileLines} className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-xs font-semibold text-[#07152A] dark:text-white">
                          {t.header.exportPdfTitle}
                        </span>
                        <span className="block text-[11px] font-normal text-[#475569] dark:text-[#94A3B8]">
                          {t.header.exportPdfSub}
                        </span>
                      </span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setExportOpen(false)
                        void onExportReport('excel')
                      }}
                      className="mt-1 flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors hover:bg-[#ECF5F7] dark:hover:bg-[#122846]"
                    >
                      <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#059669] text-white dark:bg-[#10B981] dark:text-[#07152A]">
                        <FontAwesomeIcon icon={faFileExcel} className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-xs font-semibold text-[#07152A] dark:text-white">
                          {t.header.exportExcelTitle}
                        </span>
                        <span className="block text-[11px] font-normal text-[#475569] dark:text-[#94A3B8]">
                          {t.header.exportExcelSub}
                        </span>
                      </span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Contextual Actions on Members / Sync / Settings */}
            {activeTab === 'members' && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onOpenImport}
                  className="ns-press hidden h-9 items-center gap-1.5 rounded-full border border-[#07152A]/[0.08] bg-white px-3 text-xs font-medium text-[#07152A] hover:bg-[#EEF6FF] sm:inline-flex dark:border-[#85CED1]/[0.12] dark:bg-[#0E2038] dark:text-white dark:hover:bg-[#122846]"
                >
                  <FontAwesomeIcon icon={faFileImport} className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t.dashboard.quickImportShort}</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenQuickAdd}
                  className="ns-press relative inline-flex h-9 items-center gap-1.5 rounded-full bg-[#07152A] px-3 text-xs font-semibold text-white after:absolute after:-inset-y-1 after:inset-x-0 hover:bg-[#0B3D91] dark:bg-[#00A3D9] dark:font-bold dark:text-[#07152A] dark:hover:bg-[#38BDF8]"
                >
                  <FontAwesomeIcon icon={faPlus} className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t.dashboard.quickAddShort}</span>
                </button>
              </div>
            )}

            {activeTab === 'sync' && deviceMeta && (
              <div className="hidden h-9 items-center gap-2 rounded-full border border-[#07152A]/[0.08] bg-white px-3 text-xs font-medium text-[#07152A] md:inline-flex dark:border-[#85CED1]/[0.12] dark:bg-[#0E2038] dark:text-white">
                <span className="h-2 w-2 rounded-full bg-[#059669] dark:bg-[#10B981]" aria-hidden="true" />
                <span className="max-w-32 truncate">{deviceMeta.name}</span>
                <span className="font-mono-tech rounded bg-[#E6ECFB] px-1.5 py-0.5 text-[10.5px] text-[#0B3D91] dark:bg-[#122846] dark:text-[#00A3D9]">
                  {deviceMeta.shortId}
                </span>
              </div>
            )}

            {activeTab === 'settings' && (
              <div
                role="status"
                className={`hidden h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors sm:inline-flex ${
                  settingsSavedPulse
                    ? 'border-[#059669]/25 bg-[#ECF5F7] text-[#059669] dark:border-[#10B981]/30 dark:bg-[#122846] dark:text-[#10B981]'
                    : 'border-[#07152A]/[0.08] bg-white text-[#475569] dark:border-[#85CED1]/[0.12] dark:bg-[#0E2038] dark:text-[#94A3B8]'
                }`}
              >
                <FontAwesomeIcon
                  icon={faCheck}
                  className={`h-3 w-3 ${
                    settingsSavedPulse ? 'text-[#059669] dark:text-[#10B981]' : 'opacity-65'
                  }`}
                  aria-hidden="true"
                />
                <span>{t.header.saved}</span>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* MOBILE FLOATING NEUTRAL LIQUID GLASS BOTTOM DOCK (createPortal to document.body) */}
      {!hideMobileDock &&
        typeof document !== 'undefined' &&
        createPortal(
          <>
            <div
              aria-hidden="true"
              className="pointer-events-none fixed inset-x-0 bottom-0 z-[25] h-14 bg-gradient-to-t from-[#F4F7FA]/90 via-[#F4F7FA]/35 to-transparent lg:hidden dark:from-[#07152A]/92 dark:via-[#07152A]/45"
            />
            <nav
              aria-label={t.nav.mobileNavAria}
              className="fixed inset-x-0 bottom-[max(0.875rem,env(safe-area-inset-bottom))] z-30 flex justify-center px-4 lg:hidden"
            >
              <div
                ref={mobileDockRef}
                onPointerDown={handleMobilePointerDown}
                onPointerMove={handleMobilePointerMove}
                onPointerUp={(e) => finishMobilePointer(e, true)}
                onPointerCancel={(e) => finishMobilePointer(e, false)}
                style={{ touchAction: 'none' }}
                className="relative flex h-[56px] w-full max-w-[332px] cursor-grab select-none items-center justify-around rounded-full px-2.5 active:cursor-grabbing"
              >
                <span aria-hidden="true" className="ns-nav-glass-track" />

                {NAV_IDS.map((navId) => {
                  const item = navItems.find((n) => n.id === navId)!
                  const isIdleCovered =
                    !mobileDrag && mobileIndicator.ready && mobileDisplayedTab === item.id
                  return (
                    <button
                      key={item.id}
                      ref={(el) => {
                        mobileBtnRefs.current[item.id] = el
                      }}
                      type="button"
                      aria-label={item.label}
                      aria-current={highlightedTab === item.id ? 'page' : undefined}
                      onClick={() => {
                        if (suppressMobileClickRef.current) return
                        onSelectTab(item.id)
                      }}
                      className={`relative z-[1] inline-flex h-11 w-[62px] items-center justify-center rounded-full text-[#475569] outline-none transition-colors duration-150 hover:text-[#07152A] focus-visible:ring-2 focus-visible:ring-[#0B3D91] dark:text-[#94A3B8] dark:hover:text-white dark:focus-visible:ring-[#00A3D9] ${
                        isIdleCovered ? 'opacity-0' : 'opacity-100'
                      }`}
                    >
                      <FontAwesomeIcon icon={item.icon} className="h-[18px] w-[18px]" aria-hidden="true" />
                    </button>
                  )
                })}

                {(mobileIndicator.ready || mobileDrag) &&
                  (() => {
                    const lensLeft = mobileDrag ? mobileDrag.left : mobileIndicator.left
                    const lensWidth = mobileDrag ? mobileDrag.width : mobileIndicator.width
                    const motionClass = mobileDrag
                      ? mobileDrag.mode === 'pressed'
                        ? 'ns-liquid-pill-pressed'
                        : mobileDrag.settling
                          ? 'ns-liquid-pill-dragging ns-liquid-pill-settling'
                          : 'ns-liquid-pill-dragging'
                      : 'ns-spring-pill'
                    const counterMotionClass = mobileDrag
                      ? mobileDrag.mode === 'pressed'
                        ? 'ns-liquid-pill-pressed'
                        : mobileDrag.settling
                          ? 'ns-liquid-pill-settling'
                          : ''
                      : 'ns-spring-pill'

                    return (
                      <span
                        aria-hidden="true"
                        className={`ns-liquid-lens pointer-events-none absolute top-1.5 bottom-1.5 left-0 z-[2] ${motionClass}`}
                        style={{
                          width: `${lensWidth}px`,
                          transform: mobileDrag
                            ? `translate3d(${lensLeft}px, 0, 0) scaleX(${(1.08 + mobileDrag.stretch).toFixed(3)}) scaleY(${(1.08 - mobileDrag.stretch * 0.15).toFixed(3)})`
                            : `translate3d(${lensLeft}px, 0, 0) scale(1, 1)`,
                        }}
                      >
                        <span className="ns-liquid-lens-rim" />
                        <span className="ns-liquid-lens-core" />
                        <span className="ns-liquid-lens-optics">
                          <span
                            className={`flex h-full items-center justify-around px-2.5 ${counterMotionClass}`}
                            style={{
                              width: `${mobileIndicator.dockWidth}px`,
                              transform: `translate3d(${-lensLeft}px, 0, 0)`,
                            }}
                          >
                            {NAV_IDS.map((navId) => {
                              const item = navItems.find((n) => n.id === navId)!
                              return (
                                <span
                                  key={item.id}
                                  className="inline-flex h-11 w-[62px] shrink-0 items-center justify-center rounded-full text-[#07152A] dark:text-white"
                                >
                                  <FontAwesomeIcon
                                    icon={item.icon}
                                    className="h-[18px] w-[18px]"
                                    aria-hidden="true"
                                  />
                                </span>
                              )
                            })}
                          </span>
                        </span>
                      </span>
                    )
                  })()}
              </div>
            </nav>
          </>,
          document.body,
        )}
    </>
  )
}
