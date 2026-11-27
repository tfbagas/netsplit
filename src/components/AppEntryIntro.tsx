import { useCallback, useEffect, useRef, useState } from 'react'
import type { AppLanguage } from '../types'
import { NetSplitLogo } from './NetSplitLogo'

interface AppEntryIntroProps {
  visible: boolean
  greetingName: string
  periodLabel: string
  skipLabel: string
  helloWord: string
  theme: 'light' | 'dark'
  language?: AppLanguage
  onDismiss: () => void
}

const VERNIER_TICKS = 48

function CornerCross({ className, isDark }: { className: string; isDark: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none absolute font-mono-tech text-sm leading-none font-normal select-none ${
        isDark ? 'text-white/25' : 'text-[#141619]/25'
      } ${className}`}
    >
      +
    </span>
  )
}

export function AppEntryIntro({
  visible,
  greetingName,
  periodLabel,
  skipLabel,
  helloWord,
  theme,
  language = 'id',
  onDismiss,
}: AppEntryIntroProps) {
  const [exiting, setExiting] = useState(false)
  const exitTimerRef = useRef<number | null>(null)

  const beginDismiss = useCallback(() => {
    setExiting((prev) => {
      if (prev) return prev
      exitTimerRef.current = window.setTimeout(() => {
        onDismiss()
        setExiting(false)
      }, 320)
      return true
    })
  }, [onDismiss])

  // Lock both html and body scroll while intro dialog is open (prevents scrollbar leak)
  useEffect(() => {
    if (!visible) return
    const prevHtmlOverflow = document.documentElement.style.overflow
    const prevBodyOverflow = document.body.style.overflow
    document.documentElement.style.overflow = 'hidden'
    document.body.style.overflow = 'hidden'
    return () => {
      document.documentElement.style.overflow = prevHtmlOverflow
      document.body.style.overflow = prevBodyOverflow
    }
  }, [visible])

  useEffect(() => {
    if (!visible) return
    const autoTimer = window.setTimeout(beginDismiss, 1550)
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        beginDismiss()
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => {
      window.clearTimeout(autoTimer)
      window.removeEventListener('keydown', handleKey)
      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current)
        exitTimerRef.current = null
      }
    }
  }, [visible, beginDismiss])

  if (!visible) return null

  const isDark = theme === 'dark'
  const cleanName = greetingName.trim() || 'Bagas'
  const periodPrefix = language === 'en' ? 'PERIOD' : 'PERIODE'
  const technicalPeriodLine = `NETSPLIT // ${periodPrefix} ${periodLabel.toUpperCase()}`

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${helloWord}, ${cleanName}`}
      className={`ns-intro-overlay fixed inset-0 z-[100] flex flex-col items-center justify-center overflow-hidden px-6 ${
        isDark
          ? 'ns-intro-grid-dark bg-[#141619] text-white'
          : 'ns-intro-grid-light bg-[#F4F5F7] text-[#141619]'
      } ${exiting ? 'ns-intro-overlay-exit' : ''}`}
    >
      {/* Subtle Cobalt Ambient Radial Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background: isDark
            ? 'radial-gradient(60% 45% at 50% 48%, rgba(37, 99, 235, 0.14) 0%, rgba(20, 22, 25, 0) 70%)'
            : 'radial-gradient(60% 45% at 50% 48%, rgba(10, 33, 192, 0.08) 0%, rgba(244, 245, 247, 0) 70%)',
        }}
      />

      {/* Precision + Corner Crosshairs (All 4 Corners on All Viewports) */}
      <CornerCross isDark={isDark} className="top-6 left-6 sm:top-8 sm:left-8" />
      <CornerCross isDark={isDark} className="top-6 right-6 sm:top-8 sm:right-8" />
      <CornerCross isDark={isDark} className="bottom-6 left-6 sm:bottom-8 sm:left-8" />
      <CornerCross isDark={isDark} className="right-6 bottom-6 sm:right-8 sm:bottom-8" />

      {/* Top Micro-Telemetry Line */}
      <div className="ns-curtain-upper pointer-events-none absolute top-6 inset-x-0 z-10 flex justify-center sm:top-8">
        <span
          className={`font-mono-tech text-[10px] tracking-[0.18em] uppercase ${
            isDark ? 'text-white/40' : 'text-[#475569]/70'
          }`}
        >
          SYS // OFFLINE-READY
        </span>
      </div>

      {/* Subtle Giant NETSPLIT Watermark at 3% opacity */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden select-none"
      >
        <span
          className={`text-[22vw] leading-none font-extrabold tracking-[0.06em] opacity-[0.03] ${
            isDark ? 'text-white' : 'text-[#141619]'
          }`}
        >
          NETSPLIT
        </span>
      </div>

      {/* Full-Bleed Split-Horizon Mechanical Composition */}
      <div className="relative z-10 flex w-full max-w-[740px] flex-col items-center text-center">
        {/* UPPER PLANE: Masked Kinetic Reveal Upward */}
        <div className="ns-curtain-upper w-full overflow-hidden pb-4 sm:pb-5">
          <div className="ns-reveal-up flex flex-col items-center">
            <NetSplitLogo
              className={`mb-3 h-8 w-8 sm:mb-4 sm:h-10 sm:w-10 ${
                isDark ? 'text-[#60A5FA]' : 'text-[#0A21C0]'
              }`}
              strokeWidth={2.2}
            />
            <h1
              className={`text-[42px] leading-[1.03] font-extrabold tracking-[-0.04em] sm:text-[72px] ${
                isDark ? 'text-white' : 'text-[#141619]'
              }`}
            >
              {helloWord}, {cleanName}
            </h1>
          </div>
        </div>

        {/* SPLIT-HORIZON RULE + Center Diamond Anchor */}
        <div className="ns-curtain-horizon relative flex w-full items-center justify-center">
          <div
            aria-hidden="true"
            className="ns-horizon-rule h-[1.5px] w-full"
            style={{
              background: isDark
                ? 'linear-gradient(90deg, rgba(10,33,192,0) 0%, #2563EB 22%, #60A5FA 50%, #2563EB 78%, rgba(10,33,192,0) 100%)'
                : 'linear-gradient(90deg, rgba(10,33,192,0) 0%, #0A21C0 22%, #2563EB 50%, #0A21C0 78%, rgba(10,33,192,0) 100%)',
            }}
          />
          <span
            aria-hidden="true"
            className={`ns-horizon-node absolute h-1.5 w-1.5 rotate-45 ${
              isDark ? 'bg-[#60A5FA]' : 'bg-[#0A21C0]'
            }`}
          />
        </div>

        {/* LOWER PLANE: Masked Technical Geist Mono Reveal Downward */}
        <div className="ns-curtain-lower w-full overflow-hidden pt-4 sm:pt-5">
          <p
            className={`ns-reveal-down font-mono-tech text-[11px] tracking-[0.2em] uppercase sm:text-[13px] ${
              isDark ? 'text-[#CBD5E1]' : 'text-[#475569]'
            }`}
          >
            {technicalPeriodLine}
          </p>
        </div>
      </div>

      {/* Bottom 48-Tick Precision Vernier Scale + Skip Capsule */}
      <div className="ns-curtain-lower absolute inset-x-0 bottom-7 z-10 mx-auto flex w-full max-w-6xl flex-col items-center gap-4 px-6 sm:bottom-10 sm:flex-row sm:justify-center">
        <div
          aria-hidden="true"
          className="flex h-3.5 w-52 items-end justify-between gap-[2px] sm:w-72"
        >
          {Array.from({ length: VERNIER_TICKS }).map((_, idx) => {
            const isMajor = idx % 8 === 0 || idx === VERNIER_TICKS - 1
            return (
              <span
                key={idx}
                className={`w-[1.5px] rounded-full ${
                  isDark ? 'ns-vernier-tick-dark' : 'ns-vernier-tick-light'
                } ${isMajor ? 'h-3.5' : 'h-2'}`}
                style={{ animationDelay: `${120 + idx * 16}ms` }}
              />
            )
          })}
        </div>

        <button
          type="button"
          onClick={beginDismiss}
          className={`ns-press inline-flex min-h-11 items-center justify-center gap-2 rounded-full border px-5 text-xs font-semibold transition-colors sm:absolute sm:right-6 ${
            isDark
              ? 'border-white/15 bg-white/[0.04] text-[#CBD5E1] hover:border-white/35 hover:text-white'
              : 'border-[#141619]/15 bg-white/80 text-[#475569] hover:border-[#141619]/30 hover:text-[#141619]'
          }`}
        >
          <span>{skipLabel}</span>
          <kbd
            className={`font-mono-tech hidden rounded px-1.5 py-0.5 text-[10px] font-semibold sm:inline-flex ${
              isDark
                ? 'border border-white/15 bg-white/10 text-white/75'
                : 'border border-[#141619]/12 bg-[#F4F5F7] text-[#475569]'
            }`}
          >
            ESC
          </kbd>
        </button>
      </div>
    </div>
  )
}
