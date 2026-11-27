import {
  DEFAULT_DUE_DAY,
  DEFAULT_WA_TEMPLATE,
  db,
  getOrCreateSettings,
} from '../db/database'
import type {
  AppSettings,
  BillingPeriod,
  CashLedgerEntry,
  Member,
  Payment,
} from '../types'
import { sanitizeDueDay } from '../utils/dueDate'
import { generateId } from '../utils/format'
import { saveOrShareFile } from '../utils/nativeBridge'

export interface NetSplitSyncPayload {
  appName: 'NetSplit'
  schemaVersion: 1
  deviceId: string
  deviceName: string
  exportedAt: number
  data: {
    members: Member[]
    billingPeriods: BillingPeriod[]
    payments: Payment[]
    cashLedger: CashLedgerEntry[]
    settings: AppSettings
  }
}

export interface TableMergeCounts {
  addedCount: number
  updatedCount: number
  unchangedCount: number
}

export interface SyncMergeSummary {
  members: TableMergeCounts
  billingPeriods: TableMergeCounts
  payments: TableMergeCounts
  cashLedger: TableMergeCounts
  settings: TableMergeCounts
  totalAdded: number
  totalUpdated: number
  totalUnchanged: number
}

export type SyncExecutionMode = 'smart_merge' | 'pull_overwrite' | 'push_overwrite'

export interface LanHostConnection {
  ip: string
  port: number
  pin: string
}

export interface LanPingResponse {
  ok: boolean
  appName: string
  deviceName: string
  deviceId: string
  exportedAt: number
  counts: {
    members: number
    billingPeriods: number
    payments: number
    cashLedger: number
  }
}

const DEVICE_ID_KEY = 'netsplit-device-id'
const DEVICE_NAME_KEY = 'netsplit-device-name'

export function isTauriRuntime(): boolean {
  return (
    typeof window !== 'undefined' &&
    ('__TAURI_INTERNALS__' in window || '__TAURI__' in window)
  )
}

export function getOrCreateDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_ID_KEY)
    if (existing && existing.trim()) return existing
    const next = generateId()
    localStorage.setItem(DEVICE_ID_KEY, next)
    return next
  } catch {
    return generateId()
  }
}

function guessDefaultDeviceName(): string {
  if (typeof navigator === 'undefined') return 'Perangkat NetSplit'
  const ua = navigator.userAgent.toLowerCase()
  if (ua.includes('android')) return 'HP Android'
  if (ua.includes('iphone') || ua.includes('ipad')) return 'Perangkat iOS'
  if (ua.includes('windows')) return 'Laptop Windows'
  if (ua.includes('macintosh')) return 'MacBook'
  if (ua.includes('linux')) return 'Komputer Linux'
  return 'Perangkat NetSplit'
}

export function getDeviceName(): string {
  try {
    const saved = localStorage.getItem(DEVICE_NAME_KEY)
    if (saved && saved.trim()) return saved.trim()
  } catch {
    // Ignore storage read errors
  }
  return guessDefaultDeviceName()
}

export function setDeviceName(name: string): string {
  const cleaned = name.trim() || guessDefaultDeviceName()
  try {
    localStorage.setItem(DEVICE_NAME_KEY, cleaned)
  } catch {
    // Ignore storage write errors
  }
  return cleaned
}

export async function buildLocalSyncPayload(): Promise<NetSplitSyncPayload> {
  const [members, billingPeriods, payments, cashLedger, settings] = await Promise.all([
    db.members.toArray(),
    db.billingPeriods.toArray(),
    db.payments.toArray(),
    db.cashLedger.toArray(),
    getOrCreateSettings(),
  ])

  return {
    appName: 'NetSplit',
    schemaVersion: 1,
    deviceId: getOrCreateDeviceId(),
    deviceName: getDeviceName(),
    exportedAt: Date.now(),
    data: {
      members,
      billingPeriods,
      payments,
      cashLedger,
      settings,
    },
  }
}

function normalizeSettingsRecord(raw: unknown): AppSettings {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Partial<AppSettings>
  return {
    id: 'default',
    adminName: String(obj.adminName ?? ''),
    paymentInfo: String(obj.paymentInfo ?? ''),
    defaultDueDay: sanitizeDueDay(obj.defaultDueDay) ?? DEFAULT_DUE_DAY,
    dueReminderEnabled:
      typeof obj.dueReminderEnabled === 'boolean' ? obj.dueReminderEnabled : true,
    waTemplate: String(obj.waTemplate ?? DEFAULT_WA_TEMPLATE),
    profilePhotoDataUrl: typeof obj.profilePhotoDataUrl === 'string' ? obj.profilePhotoDataUrl : '',
    qrisImageDataUrl: typeof obj.qrisImageDataUrl === 'string' ? obj.qrisImageDataUrl : '',
    language: obj.language === 'en' ? 'en' : 'id',
    introEnabled: typeof obj.introEnabled === 'boolean' ? obj.introEnabled : true,
    updatedAt: Number(obj.updatedAt ?? 0),
  }
}

export function validateSyncPayload(raw: unknown): NetSplitSyncPayload {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Paket sync tidak valid (format bukan objek JSON).')
  }

  const candidate = raw as Partial<NetSplitSyncPayload> & {
    app?: string
    data?: Record<string, unknown>
  }

  const appName = candidate.appName ?? candidate.app
  if (appName !== 'NetSplit' || !candidate.data || typeof candidate.data !== 'object') {
    throw new Error('Berkas atau respons ini bukan paket sinkronisasi NetSplit yang sah.')
  }

  const data = candidate.data
  if (
    !Array.isArray(data.members) ||
    !Array.isArray(data.billingPeriods) ||
    !Array.isArray(data.payments) ||
    !Array.isArray(data.cashLedger)
  ) {
    throw new Error('Struktur tabel di dalam paket sync NetSplit tidak lengkap.')
  }

  const rawSettings = Array.isArray(data.settings) ? data.settings[0] : data.settings
  const normalizedSettings = normalizeSettingsRecord(rawSettings)

  return {
    appName: 'NetSplit',
    schemaVersion: 1,
    deviceId: String(candidate.deviceId || 'unknown-device'),
    deviceName: String(candidate.deviceName || 'Perangkat Lain'),
    exportedAt: Number(candidate.exportedAt || Date.now()),
    data: {
      members: data.members as Member[],
      billingPeriods: data.billingPeriods as BillingPeriod[],
      payments: data.payments as Payment[],
      cashLedger: data.cashLedger as CashLedgerEntry[],
      settings: normalizedSettings,
    },
  }
}

function getRecordTimestamp(record: { updatedAt?: number; createdAt?: number }): number {
  if (typeof record.updatedAt === 'number' && Number.isFinite(record.updatedAt)) {
    return record.updatedAt
  }
  if (typeof record.createdAt === 'number' && Number.isFinite(record.createdAt)) {
    return record.createdAt
  }
  return 0
}

function mergeTableByTimestamp<T extends { id: string; updatedAt?: number; createdAt?: number }>(
  localRows: T[],
  remoteRows: T[],
): { merged: T[]; counts: TableMergeCounts } {
  const byId = new Map<string, T>()
  for (const row of localRows) {
    byId.set(row.id, row)
  }

  let addedCount = 0
  let updatedCount = 0
  let unchangedCount = 0

  for (const remote of remoteRows) {
    const local = byId.get(remote.id)
    if (!local) {
      byId.set(remote.id, remote)
      addedCount += 1
    } else if (getRecordTimestamp(remote) > getRecordTimestamp(local)) {
      byId.set(remote.id, remote)
      updatedCount += 1
    } else {
      unchangedCount += 1
    }
  }

  // Local-only records remain untouched and count as unchanged
  for (const local of localRows) {
    if (!remoteRows.some((r) => r.id === local.id)) {
      unchangedCount += 1
    }
  }

  return {
    merged: Array.from(byId.values()),
    counts: { addedCount, updatedCount, unchangedCount },
  }
}

export function computeSmartMerge(
  local: NetSplitSyncPayload,
  remote: NetSplitSyncPayload,
): { mergedPayload: NetSplitSyncPayload; summary: SyncMergeSummary } {
  const membersRes = mergeTableByTimestamp(local.data.members, remote.data.members)
  const periodsRes = mergeTableByTimestamp(local.data.billingPeriods, remote.data.billingPeriods)
  const paymentsRes = mergeTableByTimestamp(local.data.payments, remote.data.payments)
  const ledgerRes = mergeTableByTimestamp(local.data.cashLedger, remote.data.cashLedger)

  const remoteSettingsNewer =
    getRecordTimestamp(remote.data.settings) > getRecordTimestamp(local.data.settings)
  const mergedSettings = remoteSettingsNewer ? remote.data.settings : local.data.settings
  const settingsCounts: TableMergeCounts = {
    addedCount: 0,
    updatedCount: remoteSettingsNewer ? 1 : 0,
    unchangedCount: remoteSettingsNewer ? 0 : 1,
  }

  const totalAdded =
    membersRes.counts.addedCount +
    periodsRes.counts.addedCount +
    paymentsRes.counts.addedCount +
    ledgerRes.counts.addedCount +
    settingsCounts.addedCount

  const totalUpdated =
    membersRes.counts.updatedCount +
    periodsRes.counts.updatedCount +
    paymentsRes.counts.updatedCount +
    ledgerRes.counts.updatedCount +
    settingsCounts.updatedCount

  const totalUnchanged =
    membersRes.counts.unchangedCount +
    periodsRes.counts.unchangedCount +
    paymentsRes.counts.unchangedCount +
    ledgerRes.counts.unchangedCount +
    settingsCounts.unchangedCount

  const mergedPayload: NetSplitSyncPayload = {
    appName: 'NetSplit',
    schemaVersion: 1,
    deviceId: local.deviceId,
    deviceName: local.deviceName,
    exportedAt: Date.now(),
    data: {
      members: membersRes.merged,
      billingPeriods: periodsRes.merged,
      payments: paymentsRes.merged,
      cashLedger: ledgerRes.merged,
      settings: mergedSettings,
    },
  }

  return {
    mergedPayload,
    summary: {
      members: membersRes.counts,
      billingPeriods: periodsRes.counts,
      payments: paymentsRes.counts,
      cashLedger: ledgerRes.counts,
      settings: settingsCounts,
      totalAdded,
      totalUpdated,
      totalUnchanged,
    },
  }
}

export function computeOverwriteSummary(targetPayload: NetSplitSyncPayload): SyncMergeSummary {
  const membersCount = targetPayload.data.members.length
  const periodsCount = targetPayload.data.billingPeriods.length
  const paymentsCount = targetPayload.data.payments.length
  const ledgerCount = targetPayload.data.cashLedger.length

  return {
    members: { addedCount: membersCount, updatedCount: 0, unchangedCount: 0 },
    billingPeriods: { addedCount: periodsCount, updatedCount: 0, unchangedCount: 0 },
    payments: { addedCount: paymentsCount, updatedCount: 0, unchangedCount: 0 },
    cashLedger: { addedCount: ledgerCount, updatedCount: 0, unchangedCount: 0 },
    settings: { addedCount: 0, updatedCount: 1, unchangedCount: 0 },
    totalAdded: membersCount + periodsCount + paymentsCount + ledgerCount,
    totalUpdated: 1,
    totalUnchanged: 0,
  }
}

export async function commitPayloadToLocalDb(
  remotePayload: NetSplitSyncPayload,
  mode: 'smart_merge' | 'pull_overwrite',
): Promise<{ mergedPayload: NetSplitSyncPayload; summary: SyncMergeSummary }> {
  const localPayload = await buildLocalSyncPayload()

  if (mode === 'pull_overwrite') {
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
        if (remotePayload.data.members.length > 0) {
          await db.members.bulkPut(remotePayload.data.members)
        }
        if (remotePayload.data.billingPeriods.length > 0) {
          await db.billingPeriods.bulkPut(remotePayload.data.billingPeriods)
        }
        if (remotePayload.data.payments.length > 0) {
          await db.payments.bulkPut(remotePayload.data.payments)
        }
        if (remotePayload.data.cashLedger.length > 0) {
          await db.cashLedger.bulkPut(remotePayload.data.cashLedger)
        }
        await db.settings.put(normalizeSettingsRecord(remotePayload.data.settings))
      },
    )

    const freshLocal = await buildLocalSyncPayload()
    return {
      mergedPayload: freshLocal,
      summary: computeOverwriteSummary(remotePayload),
    }
  }

  const { mergedPayload, summary } = computeSmartMerge(localPayload, remotePayload)

  await db.transaction(
    'rw',
    [db.members, db.billingPeriods, db.payments, db.cashLedger, db.settings],
    async () => {
      if (mergedPayload.data.members.length > 0) {
        await db.members.bulkPut(mergedPayload.data.members)
      }
      if (mergedPayload.data.billingPeriods.length > 0) {
        await db.billingPeriods.bulkPut(mergedPayload.data.billingPeriods)
      }
      if (mergedPayload.data.payments.length > 0) {
        await db.payments.bulkPut(mergedPayload.data.payments)
      }
      if (mergedPayload.data.cashLedger.length > 0) {
        await db.cashLedger.bulkPut(mergedPayload.data.cashLedger)
      }
      await db.settings.put(normalizeSettingsRecord(mergedPayload.data.settings))
    },
  )

  return { mergedPayload, summary }
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 8000,
): Promise<Response> {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, { ...init, signal: controller.signal })
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error(
        'Koneksi ke Host habis waktu. Pastikan kedua perangkat berada di jaringan WiFi yang sama dan Firewall tidak memblokir port.',
      )
    }
    throw new Error(
      'Tidak dapat terhubung ke Host LAN. Pastikan server Host aktif, IP/Port benar, dan kedua perangkat berada di WiFi yang sama.',
    )
  } finally {
    window.clearTimeout(timer)
  }
}

function buildHostBaseUrl(conn: LanHostConnection): string {
  const cleanIp = conn.ip.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '')
  return `http://${cleanIp}:${conn.port}`
}

export async function pingLanHost(conn: LanHostConnection): Promise<LanPingResponse> {
  const res = await fetchWithTimeout(`${buildHostBaseUrl(conn)}/ping`, {
    method: 'GET',
    headers: {
      'X-Sync-Pin': conn.pin.trim(),
    },
  })

  if (res.status === 401) {
    throw new Error('PIN 4-digit tidak cocok dengan perangkat Host.')
  }
  if (!res.ok) {
    throw new Error(`Host mengembalikan status error HTTP ${res.status}.`)
  }
  return (await res.json()) as LanPingResponse
}

export async function fetchHostSyncData(conn: LanHostConnection): Promise<NetSplitSyncPayload> {
  const res = await fetchWithTimeout(`${buildHostBaseUrl(conn)}/sync-data`, {
    method: 'GET',
    headers: {
      'X-Sync-Pin': conn.pin.trim(),
    },
  })

  if (res.status === 401) {
    throw new Error('PIN 4-digit ditolak oleh perangkat Host.')
  }
  if (!res.ok) {
    throw new Error(`Gagal mengambil data dari Host (HTTP ${res.status}).`)
  }
  const raw: unknown = await res.json()
  return validateSyncPayload(raw)
}

export async function executeLanSync(
  conn: LanHostConnection,
  mode: SyncExecutionMode,
  remotePayload: NetSplitSyncPayload,
): Promise<{ summary: SyncMergeSummary }> {
  if (mode === 'pull_overwrite') {
    const { summary } = await commitPayloadToLocalDb(remotePayload, 'pull_overwrite')
    return { summary }
  }

  const localPayload = await buildLocalSyncPayload()

  if (mode === 'push_overwrite') {
    const res = await fetchWithTimeout(
      `${buildHostBaseUrl(conn)}/sync-merge`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Sync-Pin': conn.pin.trim(),
          'X-Sync-Mode': 'overwrite_host',
        },
        body: JSON.stringify(localPayload),
      },
      12000,
    )

    if (res.status === 401) {
      throw new Error('PIN 4-digit ditolak oleh perangkat Host.')
    }
    if (!res.ok) {
      throw new Error(`Gagal menimpa data Host (HTTP ${res.status}).`)
    }
    return { summary: computeOverwriteSummary(localPayload) }
  }

  // Two-Way Smart Merge: merge locally first, push merged result to Host, and persist Host's returned merge
  const preMerged = computeSmartMerge(localPayload, remotePayload)

  const res = await fetchWithTimeout(
    `${buildHostBaseUrl(conn)}/sync-merge`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Sync-Pin': conn.pin.trim(),
        'X-Sync-Mode': 'merge',
      },
      body: JSON.stringify(preMerged.mergedPayload),
    },
    12000,
  )

  if (res.status === 401) {
    throw new Error('PIN 4-digit ditolak oleh perangkat Host.')
  }
  if (!res.ok) {
    throw new Error(`Gagal menyinkronkan data dengan Host (HTTP ${res.status}).`)
  }

  const responseJson = (await res.json()) as {
    ok?: boolean
    mergedPayload?: unknown
  }

  const finalPayload = responseJson.mergedPayload
    ? validateSyncPayload(responseJson.mergedPayload)
    : preMerged.mergedPayload

  await commitPayloadToLocalDb(finalPayload, 'smart_merge')
  return { summary: preMerged.summary }
}

export function parseQrSyncPayload(decodedText: string): LanHostConnection | null {
  try {
    const parsed = JSON.parse(decodedText) as Partial<LanHostConnection>
    if (
      typeof parsed.ip === 'string' &&
      parsed.ip.trim() !== '' &&
      typeof parsed.pin === 'string' &&
      parsed.pin.trim() !== ''
    ) {
      return {
        ip: parsed.ip.trim(),
        port: Number(parsed.port) || 8765,
        pin: parsed.pin.trim(),
      }
    }
    return null
  } catch {
    return null
  }
}

export async function exportAndShareNetsplitFile(): Promise<{
  fileName: string
  method: 'capacitor_share' | 'web_share' | 'download'
}> {
  const payload = await buildLocalSyncPayload()
  const jsonText = JSON.stringify(payload, null, 2)
  const stamp = new Date()
    .toISOString()
    .replace(/[-:]/g, '')
    .slice(0, 13)
  const fileName = `netsplit-sync-${stamp}.netsplit`
  const method = await saveOrShareFile({
    filename: fileName,
    data: jsonText,
    mimeType: 'application/json',
    title: 'Paket Sync NetSplit',
    text: `Paket sinkronisasi NetSplit dari ${payload.deviceName}`,
    dialogTitle: 'Kirim Paket Sync NetSplit',
    preferWebShare: true,
  })
  return { fileName, method }
}

export async function parseNetsplitFile(file: File): Promise<NetSplitSyncPayload> {
  const text = await file.text()
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error('Berkas .netsplit bukan JSON yang valid.')
  }
  return validateSyncPayload(parsed)
}
