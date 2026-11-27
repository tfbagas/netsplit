import Dexie, { type EntityTable } from 'dexie'
import type {
  AppLanguage,
  AppSettings,
  BackupPayload,
  BillingPeriod,
  CashLedgerEntry,
  Member,
  Payment,
} from '../types'
import { sanitizeDueDay } from '../utils/dueDate'

export const DEFAULT_ADMIN_NAME = 'Bagas'
export const DEFAULT_DUE_DAY = 20

export const DEFAULT_WA_TEMPLATE =
  'Halo {nama}, izin mengingatkan untuk patungan WiFi bulan {bulan} sebesar Rp {nominal}. Batas pembayaran terakhir tanggal {jatuh_tempo} ya. Pembayaran bisa melalui: {rekening}. Terima kasih!'

class NetSplitDB extends Dexie {
  members!: EntityTable<Member, 'id'>
  billingPeriods!: EntityTable<BillingPeriod, 'id'>
  payments!: EntityTable<Payment, 'id'>
  cashLedger!: EntityTable<CashLedgerEntry, 'id'>
  settings!: EntityTable<AppSettings, 'id'>

  constructor() {
    super('NetSplitDB')
    this.version(1).stores({
      members: 'id, fullName, nickname, whatsapp, divisionOrRoom, status, updatedAt',
      billingPeriods: 'id, updatedAt',
      payments: 'id, periodId, memberId, [periodId+memberId], status, updatedAt',
      cashLedger: 'id, periodId, type, createdAt',
      settings: 'id, updatedAt',
    })
  }
}

export const db = new NetSplitDB()

function sanitizeLanguage(raw: unknown): AppLanguage {
  return raw === 'en' ? 'en' : 'id'
}

export async function getOrCreateSettings(): Promise<AppSettings> {
  const existing = await db.settings.get('default')
  if (existing) {
    const validDueDay = sanitizeDueDay(existing.defaultDueDay) ?? DEFAULT_DUE_DAY
    const validReminderEnabled =
      typeof existing.dueReminderEnabled === 'boolean' ? existing.dueReminderEnabled : true
    const validLanguage = sanitizeLanguage(existing.language)
    const validIntroEnabled =
      typeof existing.introEnabled === 'boolean' ? existing.introEnabled : true

    if (
      existing.defaultDueDay !== validDueDay ||
      existing.dueReminderEnabled !== validReminderEnabled ||
      existing.language !== validLanguage ||
      existing.introEnabled !== validIntroEnabled
    ) {
      const migrated: AppSettings = {
        ...existing,
        defaultDueDay: validDueDay,
        dueReminderEnabled: validReminderEnabled,
        language: validLanguage,
        introEnabled: validIntroEnabled,
      }
      await db.settings.put(migrated)
      return migrated
    }
    return existing
  }

  const initial: AppSettings = {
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
    updatedAt: Date.now(),
  }
  await db.settings.put(initial)
  return initial
}

export async function deleteAllMembersAndActivePayments(activePeriodId?: string): Promise<void> {
  await db.transaction('rw', [db.members, db.payments, db.cashLedger], async () => {
    await db.members.clear()
    if (activePeriodId) {
      await db.payments.where('periodId').equals(activePeriodId).delete()
      await db.cashLedger.delete(`surplus-${activePeriodId}`)
    }
  })
}

export async function factoryResetDatabase(): Promise<void> {
  await db.transaction(
    'rw',
    [db.members, db.billingPeriods, db.payments, db.cashLedger, db.settings],
    async () => {
      await Promise.all([
        db.members.clear(),
        db.billingPeriods.clear(),
        db.payments.clear(),
        db.cashLedger.clear(),
        db.settings.clear(),
      ])

      await db.settings.put({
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
        updatedAt: Date.now(),
      })
    },
  )
}

export async function exportDatabaseBackup(): Promise<BackupPayload> {
  const [members, billingPeriods, payments, cashLedger, settings] = await Promise.all([
    db.members.toArray(),
    db.billingPeriods.toArray(),
    db.payments.toArray(),
    db.cashLedger.toArray(),
    db.settings.toArray(),
  ])

  return {
    version: 1,
    app: 'NetSplit',
    exportedAt: new Date().toISOString(),
    data: {
      members,
      billingPeriods,
      payments,
      cashLedger,
      settings,
    },
  }
}

export async function importDatabaseBackup(raw: unknown): Promise<{
  members: number
  billingPeriods: number
  payments: number
  cashLedger: number
}> {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Format file backup tidak valid (bukan objek JSON).')
  }

  const payload = raw as Partial<BackupPayload>
  if (payload.app !== 'NetSplit' || !payload.data || typeof payload.data !== 'object') {
    throw new Error('File JSON ini bukan backup NetSplit yang sah.')
  }

  const { members, billingPeriods, payments, cashLedger, settings } = payload.data
  if (
    !Array.isArray(members) ||
    !Array.isArray(billingPeriods) ||
    !Array.isArray(payments) ||
    !Array.isArray(cashLedger)
  ) {
    throw new Error('Struktur data di dalam file backup tidak lengkap.')
  }

  const normalizedSettings: AppSettings[] =
    Array.isArray(settings) && settings.length > 0
      ? settings.map((item) => ({
          id: 'default',
          adminName: String(item.adminName ?? DEFAULT_ADMIN_NAME),
          paymentInfo: String(item.paymentInfo ?? ''),
          defaultDueDay: sanitizeDueDay(item.defaultDueDay) ?? DEFAULT_DUE_DAY,
          dueReminderEnabled:
            typeof item.dueReminderEnabled === 'boolean' ? item.dueReminderEnabled : true,
          waTemplate: String(item.waTemplate ?? DEFAULT_WA_TEMPLATE),
          profilePhotoDataUrl:
            typeof item.profilePhotoDataUrl === 'string' ? item.profilePhotoDataUrl : '',
          qrisImageDataUrl: typeof item.qrisImageDataUrl === 'string' ? item.qrisImageDataUrl : '',
          language: sanitizeLanguage(item.language),
          introEnabled: typeof item.introEnabled === 'boolean' ? item.introEnabled : true,
          updatedAt: Number(item.updatedAt ?? Date.now()),
        }))
      : [
          {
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
            updatedAt: Date.now(),
          },
        ]

  await db.transaction(
    'rw',
    [db.members, db.billingPeriods, db.payments, db.cashLedger, db.settings],
    async () => {
      await Promise.all([
        db.members.clear(),
        db.billingPeriods.clear(),
        db.payments.clear(),
        db.cashLedger.clear(),
        db.settings.clear(),
      ])

      if (members.length > 0) await db.members.bulkPut(members)
      if (billingPeriods.length > 0) await db.billingPeriods.bulkPut(billingPeriods)
      if (payments.length > 0) await db.payments.bulkPut(payments)
      if (cashLedger.length > 0) await db.cashLedger.bulkPut(cashLedger)
      await db.settings.bulkPut(normalizedSettings)
    },
  )

  return {
    members: members.length,
    billingPeriods: billingPeriods.length,
    payments: payments.length,
    cashLedger: cashLedger.length,
  }
}
