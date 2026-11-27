import {
  ArrowLeft,
  ArrowLeftRight,
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  FileText,
  LayoutGrid,
  Moon,
  Plus,
  Settings,
  Sun,
  Upload,
  User,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Translations } from '../i18n/translations'
import type { ActiveTab, AppLanguage, AppSettings, BillingPeriod } from '../types'
import { formatPeriodLabel, getCurrentPeriodId, shiftPeriodId } from '../utils/format'
import { NetSplitLogo } from './NetSplitLogo'

interface TopHeaderProps {
  activeTab: ActiveTab
  onSelectTab: (tab: ActiveTab) => void
  settings: AppSettings
  theme: 'light' | 'dark'
  onToggleTheme: () => void
  language: AppLanguage
  onChangeLanguage: (lang: AppLanguage) => void
  t: Translations
  // Period switcher (Dashboard)
  periods: BillingPeriod[]
  activePeriod: BillingPeriod | null
  periodDirection?: 'next' | 'prev' | null
  onSelectPeriod: (periodId: string, direction?: 'next' | 'prev') => void
  onCreateOrOpenPeriod: (periodId: string, direction?: 'next' | 'prev') => Promise<void>
  // Export (Dashboard)
  exportingFormat: 'pdf' | 'excel' | null
  onExportReport: (format: 'pdf' | 'excel') => Promise<void>
  // Contextual actions for other pages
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
  iconPulls: Partial<Record<NavTabId, { scale: number; pullX: number }>>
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
  const desktopPeriodRef = useRef<HTMLDivElement | null>(null)
  const mobilePeriodRef = useRef<HTMLDivElement | null>(null)

  // Shared-layout spring indicator + velocity-driven liquid stretch for Desktop Pill Nav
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
  const desktopPointerRef = useRef<{
    pointerId: number
    startX: number
    lastX: number
    lastTime: number
    vx: number
    grabOffsetX: number
    dragging: boolean
    hoverTab: NavTabId
  } | null>(null)
  const desktopSettleTimerRef = useRef<number | null>(null)
  const desktopRafRef = useRef<number | null>(null)
  const desktopPendingFrameRef = useRef<{ clientX: number; time: number } | null>(null)
  const suppressDesktopClickRef = useRef(false)
  const suppressDesktopClickTimerRef = useRef<number | null>(null)

  // Shared-layout critically damped indicator + subtle drag stretch for Mobile Bottom Dock
  const mobileDockRef = useRef<HTMLDivElement | null>(null)
  const mobileBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({})
  const [mobileIndicator, setMobileIndicator] = useState<{
    left: number
    width: number
    dockWidth: number
    ready: boolean
  }>({ left: 0, width: 64, dockWidth: 340, ready: false })
  const [mobileDrag, setMobileDrag] = useState<PillInteractionState | null>(null)
  const mobilePointerRef = useRef<{
    pointerId: number
    startX: number
    lastX: number
    lastTime: number
    vx: number
    grabOffsetX: number
    dragging: boolean
    hoverTab: NavTabId
  } | null>(null)
  const mobileSettleTimerRef = useRef<number | null>(null)
  const mobileRafRef = useRef<number | null>(null)
  const mobilePendingFrameRef = useRef<{ clientX: number; time: number } | null>(null)
  const suppressMobileClickRef = useRef(false)
  const suppressMobileClickTimerRef = useRef<number | null>(null)

  useEffect(() => {
    const onScroll = () => setIsScrolled(window.scrollY > 12)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  // Sync actual <header> height to --ns-header-h so Mobile sticky summary bar never clips underneath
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
          const h = entry.borderBoxSize?.[0]?.blockSize ?? el.getBoundingClientRect().height
          syncHeight(h)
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

  const highlightedTab: NavTabId = activeTab === 'ledger' ? 'dashboard' : activeTab

  const measureDesktopIndicator = useCallback(() => {
    const navEl = desktopNavRef.current
    const btnEl = desktopBtnRefs.current[highlightedTab]
    if (!navEl || !btnEl || btnEl.offsetWidth === 0) return
    const rects: Partial<Record<NavTabId, { left: number; width: number }>> = {}
    for (const id of NAV_IDS) {
      const b = desktopBtnRefs.current[id]
      if (b) {
        rects[id] = { left: b.offsetLeft, width: b.offsetWidth }
      }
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
      measureDesktopIndicator()
      measureMobileIndicator()
    }
    window.addEventListener('resize', onResize)
    if (document.fonts?.ready) {
      void document.fonts.ready.then(onResize)
    }
    return () => window.removeEventListener('resize', onResize)
  }, [measureDesktopIndicator, measureMobileIndicator])

  useEffect(() => {
    if (!exportOpen && !periodMenuOpen) return
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node
      if (exportRef.current && !exportRef.current.contains(target)) {
        setExportOpen(false)
      }
      const inDesktopPeriod = desktopPeriodRef.current?.contains(target) ?? false
      const inMobilePeriod = mobilePeriodRef.current?.contains(target) ?? false
      if (!inDesktopPeriod && !inMobilePeriod) {
        setPeriodMenuOpen(false)
      }
    }
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setExportOpen(false)
        setPeriodMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    window.addEventListener('keydown', handleEsc)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      window.removeEventListener('keydown', handleEsc)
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

  const computeIconPulls = (
    btnMap: Record<string, HTMLButtonElement | null>,
    lensCenterX: number,
  ): Partial<Record<NavTabId, { scale: number; pullX: number }>> => {
    const pulls: Partial<Record<NavTabId, { scale: number; pullX: number }>> = {}
    for (const id of NAV_IDS) {
      const btn = btnMap[id]
      if (!btn) continue
      const btnCenter = btn.offsetLeft + btn.offsetWidth / 2
      const reach = Math.max(btn.offsetWidth * 0.9, 52)
      const dist = Math.abs(btnCenter - lensCenterX)
      const proximity = Math.max(0, 1 - dist / reach)
      if (proximity > 0.01) {
        const eased = proximity * proximity * (3 - 2 * proximity)
        const scale = Number((1 + eased * 0.06).toFixed(3))
        const pullX = Number(Math.max(-2, Math.min(2, (lensCenterX - btnCenter) * 0.08 * eased)).toFixed(2))
        pulls[id] = { scale, pullX }
      }
    }
    return pulls
  }

  const handleDesktopPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return
    const nav = desktopNavRef.current
    if (!nav) return
    const rect = nav.getBoundingClientRect()
    const localX = e.clientX - rect.left
    const withinPill =
      localX >= desktopIndicator.left && localX <= desktopIndicator.left + desktopIndicator.width
    const grabOffsetX = withinPill
      ? localX - desktopIndicator.left
      : desktopIndicator.width / 2

    if (desktopSettleTimerRef.current !== null) {
      window.clearTimeout(desktopSettleTimerRef.current)
      desktopSettleTimerRef.current = null
    }
    if (desktopRafRef.current !== null) {
      window.cancelAnimationFrame(desktopRafRef.current)
      desktopRafRef.current = null
    }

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
      const center = desktopIndicator.left + desktopIndicator.width / 2
      setDesktopDrag({
        mode: 'pressed',
        left: desktopIndicator.left,
        width: desktopIndicator.width,
        hoverTab: highlightedTab,
        stretch: 0,
        settling: false,
        iconPulls: computeIconPulls(desktopBtnRefs.current, center),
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
    const rawVx = dx / dt
    const smoothVx = state.vx * 0.42 + rawVx * 0.58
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
    const lensCenterX = metrics.left + metrics.width / 2

    setDesktopDrag({
      mode: 'dragging',
      left: metrics.left,
      width: metrics.width,
      hoverTab: metrics.nearestTab,
      stretch,
      settling: false,
      iconPulls: computeIconPulls(desktopBtnRefs.current, lensCenterX),
    })

    if (desktopSettleTimerRef.current !== null) {
      window.clearTimeout(desktopSettleTimerRef.current)
    }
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
        // Ignore if capture unsupported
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

    if (desktopRafRef.current !== null) {
      window.cancelAnimationFrame(desktopRafRef.current)
      desktopRafRef.current = null
    }
    if (desktopSettleTimerRef.current !== null) {
      window.clearTimeout(desktopSettleTimerRef.current)
      desktopSettleTimerRef.current = null
    }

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
      if (commit) {
        onSelectTab(targetTab)
      }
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
    const grabOffsetX = withinPill
      ? localX - mobileIndicator.left
      : mobileIndicator.width / 2

    if (mobileSettleTimerRef.current !== null) {
      window.clearTimeout(mobileSettleTimerRef.current)
      mobileSettleTimerRef.current = null
    }
    if (mobileRafRef.current !== null) {
      window.cancelAnimationFrame(mobileRafRef.current)
      mobileRafRef.current = null
    }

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
      const center = mobileIndicator.left + mobileIndicator.width / 2
      setMobileDrag({
        mode: 'pressed',
        left: mobileIndicator.left,
        width: mobileIndicator.width,
        hoverTab: highlightedTab,
        stretch: 0,
        settling: false,
        iconPulls: computeIconPulls(mobileBtnRefs.current, center),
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
    const rawVx = dx / dt
    const smoothVx = state.vx * 0.42 + rawVx * 0.58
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
    const lensCenterX = metrics.left + metrics.width / 2

    setMobileDrag({
      mode: 'dragging',
      left: metrics.left,
      width: metrics.width,
      hoverTab: metrics.nearestTab,
      stretch,
      settling: false,
      iconPulls: computeIconPulls(mobileBtnRefs.current, lensCenterX),
    })

    if (mobileSettleTimerRef.current !== null) {
      window.clearTimeout(mobileSettleTimerRef.current)
    }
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

    if (mobileRafRef.current !== null) {
      window.cancelAnimationFrame(mobileRafRef.current)
      mobileRafRef.current = null
    }
    if (mobileSettleTimerRef.current !== null) {
      window.clearTimeout(mobileSettleTimerRef.current)
      mobileSettleTimerRef.current = null
    }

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

  const navItems: {
    id: NavTabId
    label: string
    icon: typeof LayoutGrid
  }[] = [
    { id: 'dashboard', label: t.nav.dashboard, icon: LayoutGrid },
    { id: 'members', label: t.nav.members, icon: User },
    { id: 'sync', label: t.nav.sync, icon: ArrowLeftRight },
    { id: 'settings', label: t.nav.settings, icon: Settings },
  ]

  const displayName = settings.adminName.trim() || 'Bagas'
  const profilePhoto = settings.profilePhotoDataUrl?.trim() ?? ''
  const hasPhoto = Boolean(profilePhoto)
  const periodLabelFull = activePeriod
    ? formatPeriodLabel(activePeriod.id, language)
    : formatPeriodLabel(getCurrentPeriodId(), language)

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

  const renderPeriodDropdown = (alignFullMobile = false) => (
    <div
      role="dialog"
      aria-label={t.header.selectMonth}
      className={`ns-card ns-modal-panel absolute z-40 mt-2 rounded-xl p-3.5 shadow-xl ${
        alignFullMobile ? 'inset-x-0 w-full' : 'right-0 w-72'
      }`}
    >
      <div className="mb-2 flex items-center justify-between">
        <span className="text-xs font-bold text-[#141619] dark:text-white">
          {t.header.selectMonth}
        </span>
        <button
          type="button"
          onClick={() => setPeriodMenuOpen(false)}
          aria-label={t.header.cancel}
          className="inline-flex h-9 w-9 items-center justify-center rounded-full text-[#475569] hover:bg-[#F4F5F7] dark:text-[#B3B4BD] dark:hover:bg-white/10"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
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
              className={`flex min-h-10 w-full items-center justify-between rounded-lg px-3 text-xs font-semibold ${
                selected
                  ? 'bg-[#141619] text-white dark:bg-white dark:text-[#141619]'
                  : 'text-[#141619] hover:bg-[#F4F5F7] dark:text-white dark:hover:bg-white/10'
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
          void onCreateOrOpenPeriod(newMonthValue, 'next').then(() => setPeriodMenuOpen(false))
        }}
        className="mt-3 border-t border-[#141619]/8 pt-3 dark:border-white/10"
      >
        <label
          htmlFor={alignFullMobile ? 'header-new-month-mobile' : 'header-new-month'}
          className="block text-[11px] font-semibold text-[#475569] dark:text-[#B3B4BD]"
        >
          {t.header.newPeriod}
        </label>
        <div className="mt-1.5 flex gap-1.5">
          <input
            id={alignFullMobile ? 'header-new-month-mobile' : 'header-new-month'}
            type="month"
            required
            value={newMonthValue}
            onChange={(e) => setNewMonthValue(e.target.value)}
            className="ns-well min-h-11 flex-1 rounded-xl px-2.5 text-xs font-semibold text-[#141619] dark:text-white"
          />
          <button
            type="submit"
            className="ns-press inline-flex min-h-11 items-center gap-1 rounded-xl bg-[#0A21C0] px-3 text-xs font-semibold text-white hover:bg-[#081A99] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8]"
          >
            <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>OK</span>
          </button>
        </div>
      </form>
    </div>
  )

  const desktopDisplayedTab = desktopDrag ? desktopDrag.hoverTab : highlightedTab
  const mobileDisplayedTab = mobileDrag ? mobileDrag.hoverTab : highlightedTab

  return (
    <>
      {/* Mobile (<lg): clean solid bar; Desktop (lg+): 100% open & Backdrop-Root-free so center Liquid Glass nav directly blurs <main> */}
      <header
        ref={headerRef}
        className="sticky top-0 z-30 border-b border-[#141619]/[0.06] bg-[#F4F5F7]/96 transition-colors lg:border-b-0 lg:bg-transparent dark:border-white/[0.06] dark:bg-[#141619]/96 dark:lg:bg-transparent"
      >
        <div className="mx-auto max-w-[1360px] px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 sm:px-6 sm:py-3.5 lg:px-10">
          {/* ROW 1: Clean Left Identity + Center Liquid Glass Pill Nav + Clean Solid Right Controls */}
          <div className="flex items-center justify-between gap-2 sm:gap-3">
            {/* LEFT: Clean Editorial Identity (zero glass capsule; soft solid mask on desktop scroll) */}
            <div
              className={`flex min-w-0 shrink-0 items-center gap-3 transition-colors duration-200 lg:rounded-xl lg:px-2.5 lg:py-1 ${
                isScrolled ? 'lg:bg-[#F4F5F7]/96 dark:lg:bg-[#141619]/96' : ''
              }`}
            >
              {activeTab === 'dashboard' ? (
                <>
                  {hasPhoto && (
                    <img
                      src={profilePhoto}
                      alt={displayName}
                      width={40}
                      height={40}
                      className="h-9 w-9 shrink-0 rounded-full object-cover ring-1 ring-[#141619]/10 sm:h-10 sm:w-10 dark:ring-white/15"
                    />
                  )}
                  <div className="flex min-w-0 shrink-0 flex-col items-start">
                    <h1 className="whitespace-nowrap text-[18px] leading-tight font-extrabold tracking-[-0.025em] text-[#141619] sm:text-[21px] dark:text-white">
                      {t.header.hello}, {displayName}
                    </h1>
                    <div className="mt-0.5 flex items-center gap-1 text-[#0A21C0] dark:text-[#93C5FD]">
                      <NetSplitLogo
                        className="h-[13px] w-[13px] shrink-0"
                        strokeWidth={2.4}
                      />
                      <span className="text-[12px] leading-none font-bold tracking-[-0.01em]">
                        NetSplit
                      </span>
                    </div>
                  </div>
                </>
              ) : activeTab === 'ledger' ? (
                <div className="flex items-center gap-2.5 sm:gap-3">
                  <button
                    type="button"
                    onClick={() => onSelectTab('dashboard')}
                    aria-label={t.nav.backToDashboard}
                    className="ns-press inline-flex h-11 w-11 items-center justify-center rounded-full border border-[#141619]/10 bg-white text-[#141619] hover:bg-[#ECEEF2] sm:h-10 sm:w-10 dark:border-white/10 dark:bg-[#1D2028] dark:text-white dark:hover:bg-[#272B36]"
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <div className="min-w-0">
                    <h1 className="whitespace-nowrap text-[18px] leading-tight font-extrabold tracking-[-0.025em] text-[#141619] sm:text-[21px] dark:text-white">
                      {t.ledger.title}
                    </h1>
                    <p className="hidden text-xs font-medium text-[#475569] md:block dark:text-[#B3B4BD]">
                      {t.ledger.subtitle}
                    </p>
                  </div>
                </div>
              ) : activeTab === 'members' ? (
                <div className="min-w-0">
                  <h1 className="whitespace-nowrap text-[19px] leading-tight font-extrabold tracking-[-0.025em] text-[#141619] sm:text-[21px] dark:text-white">
                    <span className="sm:hidden">{t.members.shortTitle}</span>
                    <span className="hidden sm:inline">{t.members.title}</span>
                  </h1>
                  {membersSummary && (
                    <p className="hidden text-[11.5px] font-medium text-[#475569] sm:block dark:text-[#B3B4BD]">
                      {membersSummary}
                    </p>
                  )}
                </div>
              ) : activeTab === 'sync' ? (
                <div className="min-w-0">
                  <h1 className="whitespace-nowrap text-[19px] leading-tight font-extrabold tracking-[-0.025em] text-[#141619] sm:text-[21px] dark:text-white">
                    {t.sync.title}
                  </h1>
                  <p className="hidden text-[11.5px] font-medium text-[#475569] sm:block dark:text-[#B3B4BD]">
                    {t.sync.subtitle}
                  </p>
                </div>
              ) : (
                <div className="min-w-0">
                  <h1 className="whitespace-nowrap text-[19px] leading-tight font-extrabold tracking-[-0.025em] text-[#141619] sm:text-[21px] dark:text-white">
                    <span className="sm:hidden">{t.settings.shortTitle}</span>
                    <span className="hidden sm:inline">{t.settings.title}</span>
                  </h1>
                </div>
              )}
            </div>

            {/* CENTER (Desktop Only): 3-Layer Liquid Glass Nav with Synchronized Typography */}
            <nav
              ref={desktopNavRef}
              aria-label={t.nav.mainNavAria}
              onPointerDown={handleDesktopPointerDown}
              onPointerMove={handleDesktopPointerMove}
              onPointerUp={(e) => finishDesktopPointer(e, true)}
              onPointerCancel={(e) => finishDesktopPointer(e, false)}
              style={{ touchAction: 'none' }}
              className="relative hidden h-[46px] shrink-0 cursor-grab select-none items-center gap-1 rounded-full p-1 active:cursor-grabbing lg:flex"
            >
              {/* Layer 1: Independent blurred glass capsule track */}
              <span aria-hidden="true" className="ns-nav-glass-track" />

              {/* Layer 2: Real interactive tab buttons (identical weight/stroke to Layer 3 to prevent clipping) */}
              {navItems.map((item, idx) => {
                const Icon = item.icon
                const isIdleCovered = !desktopDrag && desktopIndicator.ready && desktopDisplayedTab === item.id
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
                    className={`relative z-[1] inline-flex h-[36px] items-center gap-2 rounded-full px-3.5 text-[13px] font-semibold whitespace-nowrap text-[#475569] outline-none transition-colors duration-150 hover:text-[#141619] focus:outline-none focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-black/20 dark:text-[#94A3B8] dark:hover:text-white dark:focus-visible:ring-white/25 ${
                      isIdleCovered ? 'opacity-0' : 'opacity-100'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                )
              })}

              {/* Layer 3: Moving Liquid Glass Lens */}
              {(desktopIndicator.ready || desktopDrag) && (() => {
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
                          const Icon = item.icon
                          const rect = desktopIndicator.rects[item.id]
                          if (!rect) return null
                          return (
                            <span
                              key={item.id}
                              style={{
                                left: `${rect.left}px`,
                                width: `${rect.width}px`,
                              }}
                              className="absolute inset-y-0 inline-flex items-center justify-center gap-2 rounded-full px-3.5 text-[13px] font-semibold whitespace-nowrap text-[#141619] dark:text-white"
                            >
                              <Icon
                                className="h-4 w-4 shrink-0"
                                strokeWidth={1.9}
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

            {/* RIGHT: Clean Solid Controls (soft solid mask on desktop scroll, zero glass) */}
            <div
              className={`flex shrink-0 items-center gap-1.5 transition-colors duration-200 sm:gap-2 lg:rounded-xl lg:p-1 ${
                isScrolled ? 'lg:bg-[#F4F5F7]/96 dark:lg:bg-[#141619]/96' : ''
              }`}
            >
              {activeTab === 'dashboard' && (
                <div ref={desktopPeriodRef} className="relative hidden md:block">
                  <div className="inline-flex h-10 items-center rounded-full border border-[#141619]/[0.08] bg-white px-1 shadow-2xs dark:border-white/[0.08] dark:bg-[#1D2028]">
                    <button
                      type="button"
                      onClick={() => void handleStepPeriod(-1)}
                      title={t.header.prevMonthAria}
                      aria-label={t.header.prevMonthAria}
                      className="ns-press inline-flex h-8 w-8 items-center justify-center rounded-full text-[#475569] hover:bg-[#F4F5F7] hover:text-[#141619] dark:text-[#B3B4BD] dark:hover:bg-white/10 dark:hover:text-white"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-expanded={periodMenuOpen}
                      aria-haspopup="dialog"
                      onClick={() => setPeriodMenuOpen((v) => !v)}
                      className="inline-flex min-h-8 items-center overflow-hidden px-2 text-[13px] font-bold whitespace-nowrap text-[#141619] dark:text-white"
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
                        {periodLabelFull}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleStepPeriod(1)}
                      title={t.header.nextMonthAria}
                      aria-label={t.header.nextMonthAria}
                      className="ns-press inline-flex h-8 w-8 items-center justify-center rounded-full text-[#475569] hover:bg-[#F4F5F7] hover:text-[#141619] dark:text-[#B3B4BD] dark:hover:bg-white/10 dark:hover:text-white"
                    >
                      <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>

                  {periodMenuOpen && renderPeriodDropdown(false)}
                </div>
              )}

              {/* Theme Toggle (Clean Solid Surface) */}
              <button
                type="button"
                onClick={onToggleTheme}
                aria-label={theme === 'light' ? t.header.darkMode : t.header.lightMode}
                className="ns-press inline-flex h-11 w-11 items-center justify-center rounded-full border border-[#141619]/[0.08] bg-white text-[#141619] shadow-2xs hover:bg-[#ECEEF2] sm:h-10 sm:w-10 dark:border-white/[0.08] dark:bg-[#1D2028] dark:text-[#FBBF24] dark:hover:bg-[#272B36]"
              >
                {theme === 'light' ? (
                  <Moon className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                ) : (
                  <Sun className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                )}
              </button>

              {/* Standard Solid Language Toggle ID | EN */}
              <div
                role="group"
                aria-label="Language switcher"
                className="relative inline-flex h-11 items-center rounded-full border border-[#141619]/[0.08] bg-white p-1 shadow-2xs sm:h-10 dark:border-white/[0.08] dark:bg-[#1D2028]"
              >
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-full bg-[#141619] dark:bg-white"
                  style={{
                    transform:
                      language === 'en' ? 'translate3d(100%, 0, 0)' : 'translate3d(0, 0, 0)',
                    transition: 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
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
                      className={`relative z-10 inline-flex h-9 min-w-8 items-center justify-center rounded-full px-1.5 text-[10.5px] font-bold uppercase transition-colors sm:h-8 sm:min-w-8 sm:px-2 sm:text-[11px] ${
                        active
                          ? 'text-white dark:text-[#141619]'
                          : 'text-[#475569] hover:text-[#141619] dark:text-[#94A3B8] dark:hover:text-white'
                      }`}
                    >
                      {code}
                    </button>
                  )
                })}
              </div>

              {/* Contextual Right CTA (High-Contrast Export Pill: #141619 Light / #FFFFFF Dark) */}
              {activeTab === 'dashboard' && (
                <div ref={exportRef} className="relative">
                  <button
                    type="button"
                    disabled={!activePeriod || exportingFormat !== null}
                    aria-haspopup="menu"
                    aria-expanded={exportOpen}
                    aria-label={t.header.export}
                    onClick={() => setExportOpen((v) => !v)}
                    className="ns-press ns-disabled-btn inline-flex h-11 w-11 items-center justify-center rounded-full bg-[#141619] text-xs font-bold text-white shadow-xs hover:bg-[#232730] sm:h-10 sm:w-auto sm:gap-2 sm:pr-1.5 sm:pl-4 dark:bg-white dark:text-[#141619] dark:hover:bg-[#E2E8F0]"
                  >
                    <span className="hidden sm:inline">
                      {exportingFormat === 'pdf'
                        ? t.header.exportingPdf
                        : exportingFormat === 'excel'
                          ? t.header.exportingExcel
                          : t.header.export}
                    </span>
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-full text-white sm:bg-white sm:text-[#141619] dark:text-[#141619] sm:dark:bg-[#141619] sm:dark:text-white">
                      <Download className="h-4 w-4 sm:h-3.5 sm:w-3.5" strokeWidth={2.2} aria-hidden="true" />
                    </span>
                  </button>

                  {exportOpen && (
                    <div
                      role="menu"
                      aria-label={t.header.export}
                      className="ns-card ns-modal-panel absolute right-0 z-40 mt-2 w-72 rounded-xl p-2 shadow-xl"
                    >
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setExportOpen(false)
                          void onExportReport('pdf')
                        }}
                        className="flex min-h-12 w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-[#EEF2FF] dark:hover:bg-[#1E2952]/70"
                      >
                        <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#0A21C0] text-white dark:bg-[#2563EB]">
                          <FileText className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-xs font-bold text-[#141619] dark:text-white">
                            {t.header.exportPdfTitle}
                          </span>
                          <span className="block text-[11px] text-[#475569] dark:text-[#B3B4BD]">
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
                        className="mt-1 flex min-h-12 w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-[#F4F5F7] dark:hover:bg-white/8"
                      >
                        <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#141619] text-white dark:bg-[#2A2F3B]">
                          <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-xs font-bold text-[#141619] dark:text-white">
                            {t.header.exportExcelTitle}
                          </span>
                          <span className="block text-[11px] text-[#475569] dark:text-[#B3B4BD]">
                            {t.header.exportExcelSub}
                          </span>
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'members' && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onOpenImport}
                    className="ns-press hidden h-10 items-center gap-1.5 rounded-full border border-[#141619]/[0.08] bg-white px-4 text-xs font-bold text-[#141619] hover:bg-[#ECEEF2] sm:inline-flex dark:border-white/[0.08] dark:bg-[#1D2028] dark:text-white dark:hover:bg-[#272B36]"
                  >
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t.dashboard.importFile}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenQuickAdd}
                    className="ns-press inline-flex h-11 items-center gap-1.5 rounded-full bg-[#141619] px-3.5 text-xs font-bold text-white hover:bg-[#232730] sm:h-10 sm:px-4 dark:bg-white dark:text-[#141619] dark:hover:bg-[#E2E8F0]"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">
                      {language === 'en' ? 'Add Manual' : 'Tambah Manual'}
                    </span>
                    <span className="sm:hidden">{language === 'en' ? 'Add' : 'Tambah'}</span>
                  </button>
                </div>
              )}

              {activeTab === 'sync' && deviceMeta && (
                <div className="hidden h-10 items-center gap-2 rounded-full border border-[#141619]/[0.08] bg-white px-3.5 text-xs font-semibold text-[#141619] md:inline-flex dark:border-white/[0.08] dark:bg-[#1D2028] dark:text-white">
                  <span className="h-2 w-2 rounded-full bg-[#10B981]" aria-hidden="true" />
                  <span className="max-w-36 truncate">{deviceMeta.name}</span>
                  <span className="font-mono-tech rounded-md bg-[#EEF2FF] px-2 py-0.5 text-[11px] text-[#0A21C0] dark:bg-[#1E2952] dark:text-[#93C5FD]">
                    ID: {deviceMeta.shortId}
                  </span>
                </div>
              )}

              {activeTab === 'settings' && (
                <div
                  role="status"
                  className={`hidden h-10 items-center gap-1.5 rounded-md border px-3 text-xs font-semibold transition-colors sm:inline-flex ${
                    settingsSavedPulse
                      ? 'border-[#059669]/25 bg-[#ECFDF5] text-[#047857] dark:border-[#34D399]/30 dark:bg-[#102E24] dark:text-[#34D399]'
                      : 'border-[#141619]/[0.08] bg-white text-[#475569] dark:border-white/[0.08] dark:bg-[#1D2028] dark:text-[#B3B4BD]'
                  }`}
                >
                  <Check
                    className={`h-3.5 w-3.5 ${
                      settingsSavedPulse ? 'text-[#059669] dark:text-[#34D399]' : 'opacity-65'
                    }`}
                    aria-hidden="true"
                  />
                  <span>{t.header.saved}</span>
                </div>
              )}
            </div>
          </div>

          {/* ROW 2 (Mobile < 768px Only, Dashboard): Full-Width Period Switcher Capsule */}
          {activeTab === 'dashboard' && (
            <div ref={mobilePeriodRef} className="relative mt-2.5 md:hidden">
              <div className="flex h-11 w-full items-center justify-between rounded-full border border-[#141619]/8 bg-white/92 px-1 shadow-2xs dark:border-white/10 dark:bg-[#1D2028]/92">
                <button
                  type="button"
                  onClick={() => void handleStepPeriod(-1)}
                  aria-label={t.header.prevMonthAria}
                  className="ns-press inline-flex h-9 w-11 items-center justify-center rounded-full text-[#475569] hover:bg-[#F4F5F7] hover:text-[#141619] dark:text-[#B3B4BD] dark:hover:bg-white/10 dark:hover:text-white"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-expanded={periodMenuOpen}
                  aria-haspopup="dialog"
                  onClick={() => setPeriodMenuOpen((v) => !v)}
                  className="inline-flex min-h-9 flex-1 items-center justify-center overflow-hidden px-2 text-[13px] font-bold whitespace-nowrap text-[#141619] dark:text-white"
                >
                  <span
                    key={activePeriod?.id ?? 'cur-mobile'}
                    className={
                      periodDirection === 'next'
                        ? 'ns-period-next inline-block'
                        : periodDirection === 'prev'
                          ? 'ns-period-prev inline-block'
                          : 'inline-block'
                    }
                  >
                    {periodLabelFull}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleStepPeriod(1)}
                  aria-label={t.header.nextMonthAria}
                  className="ns-press inline-flex h-9 w-11 items-center justify-center rounded-full text-[#475569] hover:bg-[#F4F5F7] hover:text-[#141619] dark:text-[#B3B4BD] dark:hover:bg-white/10 dark:hover:text-white"
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              {periodMenuOpen && renderPeriodDropdown(true)}
            </div>
          )}
        </div>
      </header>

      {/* MOBILE FLOATING 3-LAYER LIQUID GLASS BOTTOM DOCK (Portaled to document.body to avoid any ancestor Backdrop Root) */}
      {!hideMobileDock &&
        typeof document !== 'undefined' &&
        createPortal(
          <>
            <div
              aria-hidden="true"
              className="pointer-events-none fixed inset-x-0 bottom-0 z-[25] h-12 bg-gradient-to-t from-[#F4F5F7]/80 via-[#F4F5F7]/30 to-transparent lg:hidden dark:from-[#141619]/85 dark:via-[#141619]/35"
            />
            <nav
              aria-label={t.nav.mobileNavAria}
              className="fixed inset-x-0 bottom-[max(1rem,env(safe-area-inset-bottom))] z-30 flex justify-center px-4 lg:hidden"
            >
              <div
                ref={mobileDockRef}
                onPointerDown={handleMobilePointerDown}
                onPointerMove={handleMobilePointerMove}
                onPointerUp={(e) => finishMobilePointer(e, true)}
                onPointerCancel={(e) => finishMobilePointer(e, false)}
                style={{ touchAction: 'none' }}
                className="relative flex h-[58px] w-full max-w-[340px] cursor-grab select-none items-center justify-around rounded-full px-2.5 active:cursor-grabbing"
              >
                {/* Layer 1: Independent blurred glass capsule track */}
                <span aria-hidden="true" className="ns-nav-glass-track" />

                {/* Layer 2: Real interactive tab icon buttons */}
                {NAV_IDS.map((navId) => {
                  const item = navItems.find((n) => n.id === navId)!
                  const Icon = item.icon
                  const isIdleCovered = !mobileDrag && mobileIndicator.ready && mobileDisplayedTab === item.id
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
                      className={`relative z-[1] inline-flex h-11 w-[64px] items-center justify-center rounded-full text-[#475569] outline-none transition-colors duration-150 hover:text-[#141619] focus:outline-none focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-black/20 dark:text-[#94A3B8] dark:hover:text-white dark:focus-visible:ring-white/25 ${
                        isIdleCovered ? 'opacity-0' : 'opacity-100'
                      }`}
                    >
                      <Icon className="h-5 w-5" strokeWidth={1.95} aria-hidden="true" />
                    </button>
                  )
                })}

                {/* Layer 3: Moving Liquid Glass Lens */}
                {(mobileIndicator.ready || mobileDrag) && (() => {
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
                            const Icon = item.icon
                            return (
                              <span
                                key={item.id}
                                className="inline-flex h-11 w-[64px] shrink-0 items-center justify-center rounded-full text-[#141619] dark:text-white"
                              >
                                <Icon className="h-5 w-5" strokeWidth={1.95} aria-hidden="true" />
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
