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

const VERNIER_TICKS = Array.from({ length: 48 }, (_, i) => i)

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

  // Lock both html and body scroll while onboarding intro is mounted
  useEffect(() => {
    if (!visible) return
    const prevHtml = document.documentElement.style.overflow
    const prevBody = document.body.style.overflow
    document.documentElement.style.overflow = 'hidden'
    document.body.style.overflow = 'hidden'
    return () => {
      document.documentElement.style.overflow = prevHtml
      document.body.style.overflow = prevBody
    }
  }, [visible])

  useEffect(() => {
    if (!visible) return
    const autoTimer = window.setTimeout(beginDismiss, 1650)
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
  const periodCaption =
    language === 'en'
      ? `Shared WiFi ledger • ${periodLabel}`
      : `Pembukuan iuran WiFi • ${periodLabel}`

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${helloWord}, ${cleanName}`}
      className={`ns-intro-overlay fixed inset-0 z-[100] flex flex-col items-center justify-between overflow-hidden px-5 py-9 sm:py-12 ${
        isDark ? 'bg-[#07152A] text-white' : 'bg-[#F4F7FA] text-[#07152A]'
      } ${exiting ? 'ns-intro-overlay-exit' : ''}`}
    >
      {/* Dual-Theme Radial Stage Glow (Light #3A5FCF 10% / Dark #00A3D9 14%) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background: isDark
            ? 'radial-gradient(88% 52% at 50% 0%, rgba(0, 163, 217, 0.14) 0%, rgba(0, 163, 217, 0.05) 45%, rgba(7, 21, 42, 0) 78%)'
            : 'radial-gradient(88% 52% at 50% 0%, rgba(58, 95, 207, 0.10) 0%, rgba(31, 106, 166, 0.04) 45%, rgba(244, 247, 250, 0) 78%)',
        }}
      />

      {/* Top Brand Mark */}
      <div className="ns-curtain-upper relative z-10 flex items-center gap-2.5">
        <span className="ns-hero-gradient inline-flex h-8 w-8 items-center justify-center rounded-xl text-white shadow-xs">
          <NetSplitLogo className="h-4 w-4" strokeWidth={2.4} />
        </span>
        <span
          className={`font-display text-xl font-extrabold tracking-[-0.025em] ${
            isDark ? 'text-white' : 'text-[#07152A]'
          }`}
        >
          NetSplit
        </span>
      </div>

      {/* Center Display Greeting + Horizon Divider + 48-Tick Vernier */}
      <div className="relative z-10 flex w-full max-w-lg flex-col items-center text-center">
        <div className="ns-curtain-upper w-full overflow-hidden pb-1.5">
          <h1
            className={`ns-reveal-up font-display text-[44px] leading-[1.02] font-black tracking-[-0.025em] sm:text-[64px] ${
              isDark ? 'text-white' : 'text-[#07152A]'
            }`}
          >
            {helloWord}, {cleanName}
          </h1>
        </div>

        {/* Horizon Divider */}
        <div
          aria-hidden="true"
          className="ns-curtain-horizon relative my-4 flex w-full max-w-sm items-center justify-center"
        >
          <div
            className={`ns-horizon-rule h-px w-full ${
              isDark
                ? 'bg-gradient-to-r from-transparent via-[#00A3D9]/80 to-transparent'
                : 'bg-gradient-to-r from-transparent via-[#0B3D91]/65 to-transparent'
            }`}
          />
          <span
            className={`ns-horizon-node absolute h-2 w-2 rotate-45 border ${
              isDark ? 'border-[#00A3D9] bg-[#07152A]' : 'border-[#0B3D91] bg-[#F4F7FA]'
            }`}
          />
        </div>

        <div className="ns-curtain-lower w-full overflow-hidden pt-1">
          <p
            className={`ns-reveal-down text-xs font-normal sm:text-sm ${
              isDark ? 'text-[#94A3B8]' : 'text-[#475569]'
            }`}
          >
            {periodCaption}
          </p>
        </div>

        {/* 48-Tick Vernier Scale */}
        <div
          aria-hidden="true"
          className="ns-curtain-lower mt-7 flex h-6 w-full max-w-[312px] items-end justify-between gap-[2px] px-1"
        >
          {VERNIER_TICKS.map((idx) => {
            const isMajor = idx % 6 === 0 || idx === 47
            const isMid = !isMajor && idx % 3 === 0
            const heightClass = isMajor ? 'h-4' : isMid ? 'h-2.5' : 'h-1.5'
            return (
              <span
                key={idx}
                className={`w-[2px] rounded-full ${heightClass} ${
                  isDark ? 'ns-vernier-tick-dark' : 'ns-vernier-tick-light'
                }`}
                style={{ animationDelay: `${80 + idx * 14}ms` }}
              />
            )
          })}
        </div>
      </div>

      {/* Bottom High-Contrast Skip Pill */}
      <div className="ns-curtain-lower relative z-10">
        <button
          type="button"
          onClick={beginDismiss}
          className={`ns-press inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-6 text-xs shadow-sm transition-colors ${
            isDark
              ? 'bg-[#00A3D9] font-bold text-[#07152A] hover:bg-[#38BDF8]'
              : 'bg-[#07152A] font-semibold text-white hover:bg-[#0B3D91]'
          }`}
        >
          <span>{skipLabel}</span>
          <kbd
            className={`font-mono-tech hidden rounded px-1.5 py-0.5 text-[10px] sm:inline-flex ${
              isDark ? 'bg-[#07152A]/12 text-[#07152A]' : 'bg-white/15 text-white'
            }`}
          >
            ESC
          </kbd>
        </button>
      </div>
    </div>
  )
}
