export interface DeviceItem {
  label: string
  macAddress?: string
}

export type MemberStatus = 'active' | 'leave' | 'graduated'

export interface Member {
  id: string
  fullName: string
  nickname: string
  whatsapp: string
  divisionOrRoom: string
  customDueDay?: number | null
  devices: DeviceItem[]
  weight?: number
  joinDate?: string
  endDate?: string
  status: MemberStatus
  updatedAt: number
}

export type SplitMode = 'equal' | 'weighted_prorata'
export type RoundingStep = 0 | 500 | 1000
export type AppLanguage = 'id' | 'en'

export interface BillingPeriod {
  id: string // YYYY-MM
  label: string // e.g. November 2026
  totalBill: number
  splitMode: SplitMode
  roundingStep: RoundingStep
  updatedAt: number
}

export type PaymentStatus = 'unpaid' | 'partial' | 'paid'

export interface Payment {
  id: string
  periodId: string
  memberId: string
  calculatedAmount: number
  paidAmount: number
  status: PaymentStatus
  paidAt?: string
  notes?: string
  updatedAt: number
}

export type CashLedgerType = 'rounding_surplus' | 'manual_in' | 'manual_out'

export interface CashLedgerEntry {
  id: string
  periodId: string
  type: CashLedgerType
  amount: number
  description: string
  createdAt: number
}

export interface AppSettings {
  id: 'default'
  adminName: string
  paymentInfo: string
  defaultDueDay: number
  dueReminderEnabled: boolean
  waTemplate: string
  profilePhotoDataUrl?: string
  qrisImageDataUrl?: string
  language?: AppLanguage
  introEnabled?: boolean
  updatedAt: number
}

export interface StagingMemberRow {
  tempId: string
  selected: boolean
  fullName: string
  whatsapp: string
  divisionOrRoom: string
  sourceHint?: string
}

export interface BackupPayload {
  version: 1
  app: 'NetSplit'
  exportedAt: string
  data: {
    members: Member[]
    billingPeriods: BillingPeriod[]
    payments: Payment[]
    cashLedger: CashLedgerEntry[]
    settings: AppSettings[]
  }
}

export type ActiveTab = 'dashboard' | 'members' | 'ledger' | 'sync' | 'settings'
