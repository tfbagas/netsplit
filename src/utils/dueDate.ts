import type { AppLanguage, Member } from '../types'
import { formatPeriodLabel } from './format'

export type DueCategory = 'paid' | 'safe' | 'soon' | 'today' | 'overdue'

export interface MemberDueEvaluation {
  effectiveDay: number
  clampedDay: number
  isCustom: boolean
  formattedDueDate: string
  category: DueCategory
  daysRemaining: number
  badgeLabel: string
}

export function sanitizeDueDay(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null
  const num = Math.floor(Number(raw))
  if (!Number.isFinite(num) || num < 1 || num > 31) return null
  return num
}

export function clampDueDayForPeriod(periodId: string, day: number): {
  year: number
  monthIdx: number
  clampedDay: number
} {
  const match = /^(\d{4})-(\d{2})$/.exec(periodId)
  const now = new Date()
  const year = match ? Number(match[1]) : now.getFullYear()
  const monthIdx = match ? Number(match[2]) - 1 : now.getMonth()
  const daysInMonth = new Date(year, monthIdx + 1, 0).getDate()
  const safeDay = Math.max(1, Math.min(daysInMonth, Math.floor(day || 20)))
  return { year, monthIdx, clampedDay: safeDay }
}

export function getEffectiveDueDay(
  member: Pick<Member, 'customDueDay'> | undefined,
  defaultDueDay: number,
): { day: number; isCustom: boolean } {
  const custom = sanitizeDueDay(member?.customDueDay)
  if (custom !== null) {
    return { day: custom, isCustom: true }
  }
  const fallback = sanitizeDueDay(defaultDueDay) ?? 20
  return { day: fallback, isCustom: false }
}

export function formatDueDateForPeriod(
  periodId: string,
  day: number,
  language: AppLanguage = 'id',
): string {
  const { clampedDay } = clampDueDayForPeriod(periodId, day)
  return `${clampedDay} ${formatPeriodLabel(periodId, language)}`
}

export function evaluateMemberDueStatus(
  periodId: string,
  member: Pick<Member, 'customDueDay'> | undefined,
  defaultDueDay: number,
  isPaid: boolean,
  referenceDate: Date = new Date(),
  language: AppLanguage = 'id',
): MemberDueEvaluation {
  const { day: effectiveDay, isCustom } = getEffectiveDueDay(member, defaultDueDay)
  const { year, monthIdx, clampedDay } = clampDueDayForPeriod(periodId, effectiveDay)
  const formattedDueDate = `${clampedDay} ${formatPeriodLabel(periodId, language)}`

  const todayMidnight = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
  )
  const dueMidnight = new Date(year, monthIdx, clampedDay)
  const daysRemaining = Math.round(
    (dueMidnight.getTime() - todayMidnight.getTime()) / 86_400_000,
  )

  if (isPaid) {
    return {
      effectiveDay,
      clampedDay,
      isCustom,
      formattedDueDate,
      category: 'paid',
      daysRemaining,
      badgeLabel: language === 'en' ? 'Paid' : 'Lunas',
    }
  }

  if (daysRemaining > 3) {
    return {
      effectiveDay,
      clampedDay,
      isCustom,
      formattedDueDate,
      category: 'safe',
      daysRemaining,
      badgeLabel: language === 'en' ? `Due in ${daysRemaining}d` : `Aman (H-${daysRemaining})`,
    }
  }

  if (daysRemaining >= 1) {
    return {
      effectiveDay,
      clampedDay,
      isCustom,
      formattedDueDate,
      category: 'soon',
      daysRemaining,
      badgeLabel: language === 'en' ? `In ${daysRemaining}d` : `H-${daysRemaining}`,
    }
  }

  if (daysRemaining === 0) {
    return {
      effectiveDay,
      clampedDay,
      isCustom,
      formattedDueDate,
      category: 'today',
      daysRemaining: 0,
      badgeLabel: language === 'en' ? 'Due Today' : 'Hari Ini',
    }
  }

  const overdueDays = Math.abs(daysRemaining)
  return {
    effectiveDay,
    clampedDay,
    isCustom,
    formattedDueDate,
    category: 'overdue',
    daysRemaining,
    badgeLabel: language === 'en' ? `Late ${overdueDays}d` : `Telat ${overdueDays} Hari`,
  }
}
