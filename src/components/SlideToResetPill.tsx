import { faAnglesRight } from '@fortawesome/free-solid-svg-icons'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { useEffect, useRef, useState } from 'react'

interface SlideToResetPillProps {
  label: string
  onTriggered: () => void
  disabled?: boolean
  compact?: boolean
}

/**
 * Tactile Slide-to-Reset capsule pill with GPU-composited scaleX fill,
 * accurate pixel-based pointer drag, spring snap-back physics, and keyboard accessibility.
 */
export function SlideToResetPill({
  label,
  onTriggered,
  disabled = false,
  compact = false,
}: SlideToResetPillProps) {
  const trackRef = useRef<HTMLDivElement | null>(null)
  const [trackWidth, setTrackWidth] = useState(0)
  const [progress, setProgress] = useState(0) // 0..1
  const [dragging, setDragging] = useState(false)

  const handleSize = compact ? 34 : 38
  const trackPadding = 4
  const maxTravelPx = Math.max(0, trackWidth - handleSize - trackPadding * 2)

  useEffect(() => {
    const el = trackRef.current
    if (!el) return
    const updateWidth = () => setTrackWidth(el.clientWidth)
    updateWidth()

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateWidth)
      ro.observe(el)
      return () => ro.disconnect()
    }
    window.addEventListener('resize', updateWidth)
    return () => window.removeEventListener('resize', updateWidth)
  }, [])

  const updateFromClientX = (clientX: number) => {
    const track = trackRef.current
    if (!track) return 0
    const rect = track.getBoundingClientRect()
    const currentWidth = rect.width
    if (currentWidth !== trackWidth) {
      setTrackWidth(currentWidth)
    }
    const maxTravel = Math.max(1, currentWidth - handleSize - trackPadding * 2)
    const raw = (clientX - rect.left - handleSize / 2 - trackPadding) / maxTravel
    const clamped = Math.max(0, Math.min(1, raw))
    setProgress(clamped)
    return clamped
  }

  const triggerWithHaptic = () => {
    try {
      navigator.vibrate?.(12)
    } catch {
      // Ignore if vibration API unavailable
    }
    onTriggered()
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled) return
    e.currentTarget.setPointerCapture(e.pointerId)
    setDragging(true)
    updateFromClientX(e.clientX)
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging || disabled) return
    updateFromClientX(e.clientX)
  }

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return
    setDragging(false)
    const finalPct = updateFromClientX(e.clientX)
    setProgress(0)
    if (finalPct >= 0.8) {
      triggerWithHaptic()
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      triggerWithHaptic()
    } else if (e.key === 'ArrowRight') {
      e.preventDefault()
      const next = Math.min(1, progress + 0.35)
      if (next >= 0.85) {
        setProgress(0)
        triggerWithHaptic()
      } else {
        setProgress(next)
      }
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault()
      setProgress(Math.max(0, progress - 0.35))
    }
  }

  const translateXPx = Math.round(progress * maxTravelPx * 10) / 10
  const fillScaleX =
    progress > 0 && trackWidth > 0
      ? Math.min(1, (translateXPx + handleSize + trackPadding * 2) / trackWidth)
      : 0
  const reachedThreshold = progress >= 0.8

  return (
    <div
      ref={trackRef}
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(progress * 100)}
      aria-disabled={disabled}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={() => {
        setDragging(false)
        setProgress(0)
      }}
      onKeyDown={handleKeyDown}
      className={`relative flex select-none items-center overflow-hidden rounded-full border border-[#B23850]/25 bg-[#FDF2F4] transition-colors dark:border-[#F4728A]/25 dark:bg-[#2B171D] ${
        compact ? 'h-11 min-w-[232px] px-1' : 'h-12 w-full px-1'
      } ${disabled ? 'opacity-50' : 'hover:border-[#B23850]/50'}`}
      style={{ touchAction: 'none' }}
    >
      {/* GPU-composited scaleX progress fill */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 origin-left rounded-full ${
          reachedThreshold ? 'bg-[#B23850]/28' : 'bg-[#B23850]/16'
        }`}
        style={{
          transform: `scaleX(${fillScaleX.toFixed(4)})`,
          transition: dragging
            ? 'background-color 120ms ease'
            : 'transform 300ms cubic-bezier(0.34, 1.56, 0.64, 1), background-color 180ms ease',
          willChange: 'transform',
        }}
      />

      {/* Draggable Crimson Handle */}
      <div
        aria-hidden="true"
        className={`relative z-10 flex shrink-0 items-center justify-center rounded-full text-white shadow-sm ${
          reachedThreshold ? 'bg-[#9F2B42]' : 'bg-[#B23850]'
        }`}
        style={{
          width: `${handleSize}px`,
          height: `${handleSize}px`,
          transform: `translate3d(${translateXPx}px, 0, 0) scale(${dragging ? 1.04 : 1})`,
          transition: dragging
            ? 'background-color 120ms ease'
            : 'transform 300ms cubic-bezier(0.34, 1.56, 0.64, 1), background-color 180ms ease',
          willChange: 'transform',
        }}
      >
        <FontAwesomeIcon icon={faAnglesRight} className="h-3.5 w-3.5" aria-hidden="true" />
      </div>

      {/* Centered Label */}
      <span
        className="pointer-events-none absolute inset-0 flex items-center justify-center pl-10 pr-4 text-xs font-semibold text-[#9F2B42] transition-opacity duration-150 dark:text-[#FDA4AF]"
        style={{ opacity: Math.max(0.2, 1 - progress * 1.4) }}
      >
        {label}
      </span>
    </div>
  )
}
