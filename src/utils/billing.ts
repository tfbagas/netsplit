import { db } from '../db/database'
import type {
  BillingPeriod,
  CashLedgerEntry,
  Member,
  Payment,
  PaymentStatus,
  RoundingStep,
} from '../types'
import { generateId } from './format'

export interface MemberShareBreakdown {
  memberId: string
  rawAmount: number
  calculatedAmount: number
}

export interface PeriodCalculationResult {
  shares: MemberShareBreakdown[]
  totalCalculated: number
  roundingSurplus: number
}

export function roundUpToStep(amount: number, step: RoundingStep): number {
  if (amount <= 0) return 0
  if (step === 0) return Math.ceil(amount)
  return Math.ceil(amount / step) * step
}

export function calculatePeriodShares(
  period: BillingPeriod,
  members: Member[],
): PeriodCalculationResult {
  const activeMembers = members.filter((m) => m.status === 'active')
  if (activeMembers.length === 0 || period.totalBill <= 0) {
    return {
      shares: activeMembers.map((m) => ({
        memberId: m.id,
        rawAmount: 0,
        calculatedAmount: 0,
      })),
      totalCalculated: 0,
      roundingSurplus: 0,
    }
  }

  // Equal Split across all active members with upward rounding
  const rawPerMember = period.totalBill / activeMembers.length
  const calculatedPerMember = roundUpToStep(rawPerMember, period.roundingStep)

  const shares: MemberShareBreakdown[] = activeMembers.map((member) => ({
    memberId: member.id,
    rawAmount: rawPerMember,
    calculatedAmount: calculatedPerMember,
  }))

  const totalCalculated = shares.reduce((acc, item) => acc + item.calculatedAmount, 0)
  const roundingSurplus = Math.max(0, totalCalculated - period.totalBill)

  return {
    shares,
    totalCalculated,
    roundingSurplus,
  }
}

export function derivePaymentStatus(calculatedAmount: number, paidAmount: number): PaymentStatus {
  if (paidAmount <= 0) return 'unpaid'
  if (calculatedAmount > 0 && paidAmount >= calculatedAmount) return 'paid'
  return 'partial'
}

export async function syncPeriodPaymentsAndSurplus(
  period: BillingPeriod,
): Promise<PeriodCalculationResult> {
  const members = await db.members.toArray()
  const result = calculatePeriodShares(period, members)
  const now = Date.now()

  await db.transaction('rw', [db.payments, db.cashLedger], async () => {
    const existingPayments = await db.payments.where('periodId').equals(period.id).toArray()
    const existingByMember = new Map(existingPayments.map((p) => [p.memberId, p]))
    const activeMemberIds = new Set(result.shares.map((s) => s.memberId))

    const toPut: Payment[] = []
    for (const share of result.shares) {
      const existing = existingByMember.get(share.memberId)
      if (existing) {
        const nextStatus = derivePaymentStatus(share.calculatedAmount, existing.paidAmount)
        const nextPaidAt =
          nextStatus === 'paid' ? (existing.paidAt ?? new Date().toISOString()) : existing.paidAt
        toPut.push({
          ...existing,
          calculatedAmount: share.calculatedAmount,
          status: nextStatus,
          paidAt: nextStatus === 'unpaid' ? undefined : nextPaidAt,
          updatedAt: now,
        })
      } else {
        toPut.push({
          id: generateId(),
          periodId: period.id,
          memberId: share.memberId,
          calculatedAmount: share.calculatedAmount,
          paidAmount: 0,
          status: 'unpaid',
          updatedAt: now,
        })
      }
    }

    if (toPut.length > 0) {
      await db.payments.bulkPut(toPut)
    }

    // Remove unpaid rows for members who are no longer active, preserving paid history
    const idsToDelete = existingPayments
      .filter((p) => !activeMemberIds.has(p.memberId) && p.paidAmount <= 0)
      .map((p) => p.id)

    if (idsToDelete.length > 0) {
      await db.payments.bulkDelete(idsToDelete)
    }

    // Automatically record or update rounding surplus in cashLedger
    const surplusId = `surplus-${period.id}`
    if (result.roundingSurplus > 0) {
      const existingSurplus = await db.cashLedger.get(surplusId)
      const surplusEntry: CashLedgerEntry = {
        id: surplusId,
        periodId: period.id,
        type: 'rounding_surplus',
        amount: result.roundingSurplus,
        description: `Selisih pembulatan tagihan ${period.label}`,
        createdAt: existingSurplus?.createdAt ?? now,
      }
      await db.cashLedger.put(surplusEntry)
    } else {
      await db.cashLedger.delete(surplusId)
    }
  })

  return result
}

export function calculateCashBalance(entries: CashLedgerEntry[]): number {
  return entries.reduce((sum, entry) => {
    if (entry.type === 'manual_out') return sum - entry.amount
    return sum + entry.amount
  }, 0)
}
