import {
  AlertTriangle,
  Camera,
  Check,
  FileUp,
  Info,
  Power,
  RefreshCw,
  Share2,
  ShieldCheck,
  Wifi,
  X,
} from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Translations } from '../i18n/translations'
import {
  buildLocalSyncPayload,
  commitPayloadToLocalDb,
  computeSmartMerge,
  executeLanSync,
  exportAndShareNetsplitFile,
  fetchHostSyncData,
  isTauriRuntime,
  parseNetsplitFile,
  parseQrSyncPayload,
  pingLanHost,
  validateSyncPayload,
  type LanPingResponse,
  type NetSplitSyncPayload,
  type SyncExecutionMode,
  type SyncMergeSummary,
} from '../services/syncEngine'
import type { AppLanguage } from '../types'
import { NetSplitLogo } from './NetSplitLogo'

interface LanSyncViewProps {
  counts: {
    members: number
    periods: number
    payments: number
    cashLedger: number
  }
  dataRevision: number
  language: AppLanguage
  t: Translations
  onDataSynced: () => Promise<void>
  onNotify: (message: string) => void
}

interface HostServerStatus {
  running: boolean
  ip: string
  port: number
  pin: string
}

function generatePin4(): string {
  return String(Math.floor(1000 + Math.random() * 9000))
}

export function LanSyncView({
  counts,
  dataRevision,
  language,
  t,
  onDataSynced,
  onNotify,
}: LanSyncViewProps) {
  const isTauri = isTauriRuntime()
  const isEn = language === 'en'
  const [mobileMode, setMobileMode] = useState<'scan' | 'host'>(() => (isTauri ? 'host' : 'scan'))

  // Mode A: Host (Tauri Local HTTP Server)
  const [hostPort, setHostPort] = useState('8765')
  const [hostPin, setHostPin] = useState(() => generatePin4())
  const [hostStatus, setHostStatus] = useState<HostServerStatus>({
    running: false,
    ip: '',
    port: 8765,
    pin: '',
  })
  const [hostLoading, setHostLoading] = useState(false)
  const [hostError, setHostError] = useState('')
  const [hostLogs, setHostLogs] = useState<string[]>([])

  // Mode B: Client (Connect to Host)
  const [clientHostInput, setClientHostInput] = useState('')
  const [clientPin, setClientPin] = useState('')
  const [scannerOpen, setScannerOpen] = useState(false)
  const [scannerError, setScannerError] = useState('')
  const [clientChecking, setClientChecking] = useState(false)
  const [clientError, setClientError] = useState('')
  const [clientPreview, setClientPreview] = useState<{
    ping: LanPingResponse
    remotePayload: NetSplitSyncPayload
    mergeSummary: SyncMergeSummary
  } | null>(null)
  const [clientSyncMode, setClientSyncMode] = useState<SyncExecutionMode>('smart_merge')
  const [clientSyncing, setClientSyncing] = useState(false)
  const [clientResult, setClientResult] = useState<SyncMergeSummary | null>(null)

  // Mode C: File Sync (.netsplit)
  const [fileExporting, setFileExporting] = useState(false)
  const [fileError, setFileError] = useState('')
  const [fileMessage, setFileMessage] = useState('')
  const [importedFileState, setImportedFileState] = useState<{
    fileName: string
    payload: NetSplitSyncPayload
    mergeSummary: SyncMergeSummary
  } | null>(null)
  const [fileImportMode, setFileImportMode] = useState<'smart_merge' | 'pull_overwrite'>(
    'smart_merge',
  )
  const [fileApplying, setFileApplying] = useState(false)

  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const qrScannerRef = useRef<{ stop: () => Promise<void>; clear: () => void } | null>(null)

  const appendHostLog = useCallback(
    (line: string) => {
      const time = new Intl.DateTimeFormat(isEn ? 'en-US' : 'id-ID', {
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date())
      setHostLogs((prev) => [`${time} • ${line}`, ...prev].slice(0, 4))
    },
    [isEn],
  )

  useEffect(() => {
    if (!isTauri || !hostStatus.running) return
    void (async () => {
      try {
        const [{ invoke }, payload] = await Promise.all([
          import('@tauri-apps/api/core'),
          buildLocalSyncPayload(),
        ])
        await invoke('update_lan_sync_snapshot', {
          payloadJson: JSON.stringify(payload),
        })
      } catch {
        // Ignore transient update errors
      }
    })()
  }, [isTauri, hostStatus.running, dataRevision])

  useEffect(() => {
    if (!isTauri || !hostStatus.running) return
    let unlisten: (() => void) | null = null
    void (async () => {
      try {
        const { listen } = await import('@tauri-apps/api/event')
        unlisten = await listen<unknown>('lan-sync-received', async (event) => {
          try {
            const incoming = validateSyncPayload(event.payload)
            await commitPayloadToLocalDb(incoming, 'pull_overwrite')
            await onDataSynced()
            appendHostLog(
              isEn
                ? `${incoming.deviceName} connected (Merged Latest)`
                : `${incoming.deviceName} terhubung (Gabungkan Data Terbaru)`,
            )
            onNotify(
              isEn
                ? 'Incoming LAN device changes merged successfully.'
                : 'Data baru dari perangkat LAN berhasil digabungkan.',
            )
          } catch {
            setHostError(
              isEn
                ? 'Failed to apply incoming sync data.'
                : 'Gagal menerapkan data sinkronisasi masuk.',
            )
          }
        })
      } catch {
        // Ignore outside Tauri
      }
    })()
    return () => {
      if (unlisten) unlisten()
    }
  }, [isTauri, hostStatus.running, onDataSynced, onNotify, appendHostLog, isEn])

  const stopQrScanner = useCallback(async () => {
    const instance = qrScannerRef.current
    qrScannerRef.current = null
    if (instance) {
      try {
        await instance.stop()
      } catch {
        // Ignore
      }
      try {
        instance.clear()
      } catch {
        // Ignore
      }
    }
    setScannerOpen(false)
  }, [])

  useEffect(() => {
    return () => {
      void stopQrScanner()
    }
  }, [stopQrScanner])

  const handleStartHostServer = async () => {
    if (!isTauri) return
    setHostError('')
    setHostLoading(true)
    try {
      const parsedPort = Math.max(1024, Math.min(65535, Number(hostPort) || 8765))
      const cleanPin = hostPin.trim() || generatePin4()
      setHostPin(cleanPin)

      const [{ invoke }, payload] = await Promise.all([
        import('@tauri-apps/api/core'),
        buildLocalSyncPayload(),
      ])

      const status = await invoke<HostServerStatus>('start_lan_sync_server', {
        port: parsedPort,
        pin: cleanPin,
        initialPayloadJson: JSON.stringify(payload),
      })
      setHostStatus(status)
      appendHostLog(`Host LAN ${status.ip}:${status.port}`)
      onNotify(
        isEn
          ? `LAN Host server running at ${status.ip}:${status.port}.`
          : `Server Host LAN aktif di ${status.ip}:${status.port}.`,
      )
    } catch (err) {
      setHostError(err instanceof Error ? err.message : String(err))
    } finally {
      setHostLoading(false)
    }
  }

  const handleStopHostServer = async () => {
    if (!isTauri) return
    setHostError('')
    setHostLoading(true)
    try {
      const { invoke } = await import('@tauri-apps/api/core')
      const status = await invoke<HostServerStatus>('stop_lan_sync_server')
      setHostStatus(status)
      appendHostLog(isEn ? 'LAN Host server stopped' : 'Server Host LAN dimatikan')
      onNotify(isEn ? 'LAN Host server stopped.' : 'Server Host LAN dimatikan.')
    } catch (err) {
      setHostError(err instanceof Error ? err.message : String(err))
    } finally {
      setHostLoading(false)
    }
  }

  const parseHostIpAndPort = (raw: string): { ip: string; port: number } => {
    const cleaned = raw.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '')
    const parts = cleaned.split(':')
    const ip = parts[0]?.trim() ?? ''
    const port = parts[1] ? Number(parts[1]) || 8765 : 8765
    return { ip, port }
  }

  const handleCheckConnection = useCallback(
    async (override?: { ip: string; port: number; pin: string }) => {
      const parsed = override
        ? { ip: override.ip, port: override.port }
        : parseHostIpAndPort(clientHostInput)
      const pin = (override?.pin ?? clientPin).trim()

      if (!parsed.ip) {
        setClientError(
          isEn
            ? 'Enter Host IP & Port (e.g. 192.168.1.14:8765).'
            : 'Masukkan IP & Port Host (contoh: 192.168.1.14:8765).',
        )
        return
      }
      if (!/^\d{4}$/.test(pin)) {
        setClientError(
          isEn
            ? 'Session PIN must be 4 numeric digits.'
            : 'PIN sesi harus terdiri dari 4 digit angka.',
        )
        return
      }

      setClientError('')
      setClientResult(null)
      setClientChecking(true)
      try {
        const conn = { ip: parsed.ip, port: parsed.port, pin }
        const [ping, remotePayload, localPayload] = await Promise.all([
          pingLanHost(conn),
          fetchHostSyncData(conn),
          buildLocalSyncPayload(),
        ])
        const { summary } = computeSmartMerge(localPayload, remotePayload)
        setClientPreview({ ping, remotePayload, mergeSummary: summary })
      } catch (err) {
        setClientPreview(null)
        setClientError(
          err instanceof Error
            ? err.message
            : isEn
              ? 'Unable to connect to LAN Host.'
              : 'Gagal terhubung ke Host LAN.',
        )
      } finally {
        setClientChecking(false)
      }
    },
    [clientHostInput, clientPin, isEn],
  )

  const handleOpenQrScanner = async () => {
    setScannerError('')
    setClientError('')
    setScannerOpen(true)

    window.setTimeout(async () => {
      try {
        const { Html5Qrcode } = await import('html5-qrcode')
        const scanner = new Html5Qrcode('netsplit-qr-reader')
        qrScannerRef.current = scanner

        await scanner.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 220, height: 220 } },
          (decodedText) => {
            const parsed = parseQrSyncPayload(decodedText)
            if (parsed) {
              setClientHostInput(`${parsed.ip}:${parsed.port}`)
              setClientPin(parsed.pin)
              void stopQrScanner()
              void handleCheckConnection(parsed)
            } else {
              setScannerError(
                isEn
                  ? 'QR code read, but not a NetSplit Pairing QR.'
                  : 'QR terbaca, tetapi bukan format QR Pairing NetSplit.',
              )
            }
          },
          () => {
            // Ignore per-frame decode misses
          },
        )
      } catch (err) {
        setScannerError(
          err instanceof Error
            ? isEn
              ? `Camera unavailable: ${err.message}. Use manual IP & PIN input.`
              : `Kamera tidak dapat dibuka: ${err.message}. Gunakan input IP & PIN manual.`
            : isEn
              ? 'Camera unavailable. Use manual IP & PIN input.'
              : 'Kamera tidak tersedia. Gunakan input IP & PIN manual.',
        )
        setScannerOpen(false)
      }
    }, 60)
  }

  const handleExecuteClientSync = async () => {
    if (!clientPreview) return
    setClientError('')
    setClientSyncing(true)
    try {
      const parsed = parseHostIpAndPort(clientHostInput)
      const conn = {
        ip: parsed.ip,
        port: parsed.port,
        pin: clientPin.trim(),
      }
      const { summary } = await executeLanSync(conn, clientSyncMode, clientPreview.remotePayload)
      await onDataSynced()
      setClientResult(summary)
      setClientPreview(null)
      onNotify(
        isEn ? 'WiFi LAN sync applied successfully.' : 'Sinkronisasi WiFi LAN selesai diterapkan.',
      )
    } catch (err) {
      setClientError(
        err instanceof Error
          ? err.message
          : isEn
            ? 'Failed to complete sync.'
            : 'Sinkronisasi gagal dijalankan.',
      )
    } finally {
      setClientSyncing(false)
    }
  }

  const handleExportNetsplit = async () => {
    setFileError('')
    setFileMessage('')
    setFileExporting(true)
    try {
      const res = await exportAndShareNetsplitFile()
      setFileMessage(
        isEn
          ? `Package "${res.fileName}" ready to share.`
          : `Paket "${res.fileName}" siap dibagikan.`,
      )
      onNotify(
        isEn
          ? `Sync package ${res.fileName} created.`
          : `Paket sync ${res.fileName} berhasil dibuat.`,
      )
    } catch (err) {
      setFileError(
        err instanceof Error
          ? err.message
          : isEn
            ? 'Failed to export .netsplit package.'
            : 'Gagal membuat paket sync .netsplit.',
      )
    } finally {
      setFileExporting(false)
    }
  }

  const handlePickNetsplitFile = async (file: File | undefined) => {
    if (!file) return
    setFileError('')
    setFileMessage('')
    try {
      const [payload, localPayload] = await Promise.all([
        parseNetsplitFile(file),
        buildLocalSyncPayload(),
      ])
      const { summary } = computeSmartMerge(localPayload, payload)
      setImportedFileState({
        fileName: file.name,
        payload,
        mergeSummary: summary,
      })
    } catch (err) {
      setImportedFileState(null)
      setFileError(
        err instanceof Error
          ? err.message
          : isEn
            ? 'Failed to parse .netsplit file.'
            : 'Gagal membaca berkas .netsplit.',
      )
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const handleApplyNetsplitFile = async () => {
    if (!importedFileState) return
    setFileError('')
    setFileApplying(true)
    try {
      await commitPayloadToLocalDb(importedFileState.payload, fileImportMode)
      await onDataSynced()
      setImportedFileState(null)
      setFileMessage(
        isEn
          ? 'Sync package applied to this device.'
          : 'Paket sync .netsplit berhasil diterapkan ke perangkat ini.',
      )
      onNotify(isEn ? 'Sync file imported.' : 'Impor paket sync .netsplit selesai.')
    } catch (err) {
      setFileError(
        err instanceof Error
          ? err.message
          : isEn
            ? 'Failed to apply sync package.'
            : 'Gagal menerapkan paket sync.',
      )
    } finally {
      setFileApplying(false)
    }
  }

  const qrHostJson = hostStatus.running
    ? JSON.stringify({
        ip: hostStatus.ip,
        port: hostStatus.port,
        pin: hostStatus.pin,
      })
    : ''

  const modeBCard = (
    <section className="ns-card rounded-[24px] p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="ns-well inline-flex rounded-md px-2.5 py-1 text-[11px] font-bold text-[#475569] dark:text-[#CBD5E1]">
          {t.sync.modeBBadge}
        </span>
        <span
          className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-bold ${
            clientPreview
              ? 'bg-[#ECFDF5] text-[#047857] dark:bg-[#132A22] dark:text-[#34D399]'
              : 'ns-well text-[#475569] dark:text-[#B3B4BD]'
          }`}
        >
          <span
            aria-hidden="true"
            className={`h-1.5 w-1.5 rounded-full ${
              clientPreview ? 'bg-[#10B981]' : 'bg-[#64748B]'
            }`}
          />
          {clientPreview
            ? `${t.sync.connectedTo} ${clientPreview.ping.deviceName}`
            : t.sync.readyToConnect}
        </span>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-extrabold tracking-tight text-[#141619] dark:text-white">
          {t.sync.modeBTitle}
        </h2>

        {!scannerOpen ? (
          <button
            type="button"
            onClick={() => void handleOpenQrScanner()}
            className="ns-press inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[#EEF2FF] px-4 text-xs font-bold text-[#0A21C0] hover:bg-[#E0E7FF] sm:min-h-9 sm:px-3.5 dark:bg-[#1E2952] dark:text-[#93C5FD]"
          >
            <Camera className="h-3.5 w-3.5" aria-hidden="true" />
            {t.sync.scanQr}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void stopQrScanner()}
            className="ns-press inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[#141619]/12 bg-white px-4 text-xs font-bold text-[#141619] sm:min-h-9 sm:px-3.5 dark:border-white/15 dark:bg-[#141619] dark:text-white"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            {t.sync.closeCam}
          </button>
        )}
      </div>

      {/* Dark Camera Viewfinder */}
      {scannerOpen && (
        <div className="ns-modal-panel mt-4 overflow-hidden rounded-[22px] bg-[#141619] p-4 text-center text-white">
          <div
            id="netsplit-qr-reader"
            className="mx-auto max-w-xs overflow-hidden rounded-2xl border border-[#2563EB]/60"
          />
          <p className="mt-3 text-xs font-bold text-white">{t.sync.scanGuideTitle}</p>
          <p className="mt-0.5 text-[11px] text-[#B3B4BD]">{t.sync.scanGuideSub}</p>
        </div>
      )}

      {scannerError && (
        <p
          role="alert"
          className="mt-3 rounded-xl border border-[#F59E0B]/30 bg-[#FFFBEB] px-3.5 py-2.5 text-xs font-semibold text-[#92400E] dark:border-[#FBBF24]/30 dark:bg-[#262013] dark:text-[#FCD34D]"
        >
          {scannerError}
        </p>
      )}

      {/* IP:Port & PIN Form */}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void handleCheckConnection()
        }}
        className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-12"
      >
        <div className="sm:col-span-6">
          <label
            htmlFor="sync-host-ip"
            className="block text-[10px] font-bold tracking-[0.06em] text-[#475569] uppercase dark:text-[#B3B4BD]"
          >
            {t.sync.hostIpLabel}
          </label>
          <input
            id="sync-host-ip"
            type="text"
            value={clientHostInput}
            placeholder="192.168.1.14:8765"
            onChange={(e) => setClientHostInput(e.target.value)}
            className="ns-well mt-1.5 min-h-11 w-full rounded-xl px-3.5 font-mono-tech text-sm text-[#141619] dark:text-white"
          />
        </div>

        <div className="sm:col-span-3">
          <label
            htmlFor="sync-host-pin"
            className="block text-[10px] font-bold tracking-[0.06em] text-[#475569] uppercase dark:text-[#B3B4BD]"
          >
            {t.sync.sessionPinLabel}
          </label>
          <input
            id="sync-host-pin"
            type="text"
            inputMode="numeric"
            maxLength={4}
            value={clientPin}
            placeholder="4829"
            onChange={(e) => setClientPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
            className="ns-well mt-1.5 min-h-11 w-full rounded-xl px-3.5 font-mono-tech text-sm tracking-[0.2em] text-[#141619] dark:text-white"
          />
        </div>

        <div className="flex items-end sm:col-span-3">
          <button
            type="submit"
            disabled={clientChecking}
            className="ns-press ns-disabled-btn inline-flex min-h-11 w-full items-center justify-center rounded-full bg-[#141619] px-4 text-xs font-bold text-white hover:bg-[#232730] dark:bg-white dark:text-[#141619]"
          >
            {clientChecking ? t.sync.checking : t.sync.checkConn}
          </button>
        </div>
      </form>

      {clientError && (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-xl border border-[#B23850]/30 bg-[#FDF2F4] p-3 text-xs font-bold text-[#9F2B42] dark:border-[#F4728A]/30 dark:bg-[#2B171D] dark:text-[#FDA4AF]"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{clientError}</span>
        </div>
      )}

      {/* Diff Summary & Merge Strategy */}
      {clientPreview && (
        <div className="ns-modal-panel mt-5 space-y-4 border-t border-[#141619]/[0.07] pt-4 dark:border-white/[0.08]">
          <div>
            <p className="text-[10px] font-bold tracking-[0.06em] text-[#475569] uppercase dark:text-[#B3B4BD]">
              {t.sync.diffHeader}
            </p>
            <div className="mt-2 divide-y divide-[#141619]/[0.06] overflow-hidden rounded-xl border border-[#141619]/8 dark:divide-white/[0.07] dark:border-white/10">
              <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs">
                <span className="font-bold text-[#141619] dark:text-white">
                  {t.sync.diffMembers}
                </span>
                <span className="tabular-nums text-[#475569] dark:text-[#B3B4BD]">
                  {t.sync.diffLocal}: {counts.members} → {t.sync.diffHost}:{' '}
                  {clientPreview.ping.counts.members}
                </span>
                <span className="font-bold tabular-nums text-[#0A21C0] dark:text-[#60A5FA]">
                  +{clientPreview.mergeSummary.members.addedCount} {t.sync.diffNew} •{' '}
                  {clientPreview.mergeSummary.members.updatedCount} {t.sync.diffUpdated}
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs">
                <span className="font-bold text-[#141619] dark:text-white">
                  {t.sync.diffPayments}
                </span>
                <span className="tabular-nums text-[#475569] dark:text-[#B3B4BD]">
                  {t.sync.diffLocal}: {counts.payments} → {t.sync.diffHost}:{' '}
                  {clientPreview.ping.counts.payments}
                </span>
                <span className="font-bold tabular-nums text-[#047857] dark:text-[#34D399]">
                  +{clientPreview.mergeSummary.payments.addedCount} {t.sync.diffNew} •{' '}
                  {clientPreview.mergeSummary.payments.updatedCount} {t.sync.diffUpdated}
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs">
                <span className="font-bold text-[#141619] dark:text-white">{t.sync.diffCash}</span>
                <span className="tabular-nums text-[#475569] dark:text-[#B3B4BD]">
                  {t.sync.diffLocal}: {counts.cashLedger} → {t.sync.diffHost}:{' '}
                  {clientPreview.ping.counts.cashLedger}
                </span>
                <span className="font-semibold text-[#475569] dark:text-[#B3B4BD]">
                  +{clientPreview.mergeSummary.cashLedger.addedCount} {t.sync.diffNew}
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label
              className={`flex items-start gap-2.5 rounded-xl border p-3.5 transition-colors ${
                clientSyncMode === 'smart_merge'
                  ? 'border-[#0A21C0] bg-[#EEF2FF]/60 dark:border-[#3B82F6] dark:bg-[#1E2952]/50'
                  : 'border-[#141619]/10 bg-[#EFF1F5] dark:border-white/10 dark:bg-[#151821]'
              }`}
            >
              <input
                type="radio"
                name="lan-sync-mode"
                checked={clientSyncMode === 'smart_merge'}
                onChange={() => setClientSyncMode('smart_merge')}
                className="mt-0.5 h-4 w-4 accent-[#0A21C0] dark:accent-[#2563EB]"
              />
              <span>
                <span className="block text-xs font-extrabold text-[#0A21C0] dark:text-[#93C5FD]">
                  {t.sync.mergeRecommended}
                </span>
                <span className="mt-0.5 block text-[11px] font-medium text-[#475569] dark:text-[#B3B4BD]">
                  {t.sync.mergeRecommendedSub}
                </span>
              </span>
            </label>

            <label
              className={`flex items-start gap-2.5 rounded-xl border p-3.5 transition-colors ${
                clientSyncMode === 'pull_overwrite'
                  ? 'border-[#0A21C0] bg-[#EEF2FF]/60 dark:border-[#3B82F6] dark:bg-[#1E2952]/50'
                  : 'border-[#141619]/10 bg-[#EFF1F5] dark:border-white/10 dark:bg-[#151821]'
              }`}
            >
              <input
                type="radio"
                name="lan-sync-mode"
                checked={clientSyncMode === 'pull_overwrite'}
                onChange={() => setClientSyncMode('pull_overwrite')}
                className="mt-0.5 h-4 w-4 accent-[#0A21C0] dark:accent-[#2563EB]"
              />
              <span>
                <span className="block text-xs font-extrabold text-[#141619] dark:text-white">
                  {t.sync.overwriteLocal}
                </span>
                <span className="mt-0.5 block text-[11px] font-medium text-[#475569] dark:text-[#B3B4BD]">
                  {t.sync.overwriteLocalSub}
                </span>
              </span>
            </label>
          </div>

          <button
            type="button"
            disabled={clientSyncing}
            onClick={() => void handleExecuteClientSync()}
            className="ns-press ns-disabled-btn inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-[#0A21C0] px-6 text-xs font-bold text-white shadow-sm hover:bg-[#081A99] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8]"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            {clientSyncing ? t.sync.syncing : t.sync.syncNow}
          </button>
        </div>
      )}

      {clientResult && (
        <div
          role="status"
          className="mt-4 flex items-center gap-2 rounded-xl border border-[#10B981]/30 bg-[#ECFDF5] px-4 py-3 text-xs font-bold text-[#047857] dark:border-[#34D399]/30 dark:bg-[#132A22] dark:text-[#34D399]"
        >
          <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            {t.sync.syncDonePrefix}: +{clientResult.totalAdded} {t.sync.diffNew},{' '}
            {clientResult.totalUpdated} {t.sync.diffUpdated}.
          </span>
        </div>
      )}
    </section>
  )

  const modeCCard = (
    <section className="ns-card rounded-[24px] p-6">
      <div className="flex items-center justify-between gap-2">
        <span className="ns-well inline-flex rounded-md px-2.5 py-1 text-[11px] font-bold text-[#475569] dark:text-[#CBD5E1]">
          {t.sync.modeCBadge}
        </span>
      </div>
      <h2 className="mt-3 text-base font-extrabold tracking-tight text-[#141619] dark:text-white">
        {t.sync.modeCTitle}
      </h2>
      <p className="mt-1 text-xs font-medium text-[#475569] dark:text-[#B3B4BD]">
        {t.sync.modeCSub}
      </p>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <button
          type="button"
          disabled={fileExporting}
          onClick={() => void handleExportNetsplit()}
          className="ns-press ns-disabled-btn inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-[#141619] px-5 text-xs font-bold text-white hover:bg-[#232730] dark:bg-white dark:text-[#141619]"
        >
          <Share2 className="h-4 w-4" aria-hidden="true" />
          {fileExporting ? '...' : t.sync.exportSyncFile}
        </button>

        <input
          ref={fileInputRef}
          id="netsplit-sync-file-input"
          type="file"
          accept=".netsplit,.json,application/json"
          className="sr-only"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void handlePickNetsplitFile(f)
          }}
        />
        <label
          htmlFor="netsplit-sync-file-input"
          className="ns-press ns-well inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 text-xs font-bold text-[#141619] hover:bg-[#E2E5EC] dark:text-white dark:hover:bg-[#272B36]"
        >
          <FileUp className="h-4 w-4" aria-hidden="true" />
          {t.sync.importSyncFile}
        </label>
      </div>

      {fileError && (
        <p
          role="alert"
          className="mt-3 rounded-xl border border-[#B23850]/30 bg-[#FDF2F4] px-3.5 py-2.5 text-xs font-bold text-[#9F2B42] dark:border-[#F4728A]/30 dark:bg-[#2B171D] dark:text-[#FDA4AF]"
        >
          {fileError}
        </p>
      )}

      {fileMessage && (
        <p
          role="status"
          className="mt-3 rounded-xl border border-[#10B981]/30 bg-[#ECFDF5] px-3.5 py-2.5 text-xs font-bold text-[#047857] dark:border-[#34D399]/30 dark:bg-[#132A22] dark:text-[#34D399]"
        >
          {fileMessage}
        </p>
      )}

      {importedFileState && (
        <div className="ns-modal-panel ns-well mt-4 space-y-3 rounded-2xl border border-[#0A21C0]/25 p-4 dark:border-[#60A5FA]/25">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-extrabold text-[#141619] dark:text-white">
              {importedFileState.fileName}
            </span>
            <span className="font-bold tabular-nums text-[#0A21C0] dark:text-[#60A5FA]">
              +{importedFileState.mergeSummary.totalAdded} {t.sync.diffNew} •{' '}
              {importedFileState.mergeSummary.totalUpdated} {t.sync.diffUpdated}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="flex items-center gap-2 rounded-xl bg-white p-2.5 text-xs font-bold text-[#141619] dark:bg-[#1D2028] dark:text-white">
              <input
                type="radio"
                name="file-sync-mode"
                checked={fileImportMode === 'smart_merge'}
                onChange={() => setFileImportMode('smart_merge')}
                className="h-4 w-4 accent-[#0A21C0] dark:accent-[#2563EB]"
              />
              <span>{t.sync.mergeRecommended}</span>
            </label>
            <label className="flex items-center gap-2 rounded-xl bg-white p-2.5 text-xs font-bold text-[#141619] dark:bg-[#1D2028] dark:text-white">
              <input
                type="radio"
                name="file-sync-mode"
                checked={fileImportMode === 'pull_overwrite'}
                onChange={() => setFileImportMode('pull_overwrite')}
                className="h-4 w-4 accent-[#0A21C0] dark:accent-[#2563EB]"
              />
              <span>{t.sync.overwriteLocal}</span>
            </label>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={fileApplying}
              onClick={() => setImportedFileState(null)}
              className="ns-press inline-flex min-h-10 items-center rounded-full border border-[#141619]/12 bg-white px-4 text-xs font-bold text-[#141619] dark:border-white/15 dark:bg-[#1D2028] dark:text-white"
            >
              {t.header.cancel}
            </button>
            <button
              type="button"
              disabled={fileApplying}
              onClick={() => void handleApplyNetsplitFile()}
              className="ns-press ns-disabled-btn inline-flex min-h-10 items-center gap-1.5 rounded-full bg-[#0A21C0] px-5 text-xs font-bold text-white hover:bg-[#081A99] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8]"
            >
              <Check className="h-4 w-4" aria-hidden="true" />
              {fileApplying ? '...' : t.sync.applySyncFile}
            </button>
          </div>
        </div>
      )}
    </section>
  )

  const localOverviewCard = (
    <section className="ns-card flex-1 rounded-[24px] p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-extrabold tracking-tight text-[#141619] dark:text-white">
            {t.sync.localOverviewTitle}
          </h2>
          <p className="mt-0.5 text-xs font-medium text-[#475569] dark:text-[#B3B4BD]">
            {t.sync.localOverviewSub}
          </p>
        </div>
        <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EEF2FF] text-[#0A21C0] dark:bg-[#1E2952] dark:text-[#93C5FD]">
          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
        </span>
      </div>

      {/* Hairline 4-Column Stat Strip */}
      <div className="mt-4 grid grid-cols-4 divide-x divide-[#141619]/[0.08] border-y border-[#141619]/[0.07] py-3 text-center dark:divide-white/[0.08] dark:border-white/[0.08]">
        <div>
          <p className="text-lg font-extrabold tabular-nums text-[#141619] dark:text-white">
            {counts.members}
          </p>
          <p className="text-[11px] font-semibold text-[#475569] dark:text-[#B3B4BD]">
            {t.settings.countMembers}
          </p>
        </div>
        <div>
          <p className="text-lg font-extrabold tabular-nums text-[#141619] dark:text-white">
            {counts.periods}
          </p>
          <p className="text-[11px] font-semibold text-[#475569] dark:text-[#B3B4BD]">
            {t.settings.countPeriods}
          </p>
        </div>
        <div>
          <p className="text-lg font-extrabold tabular-nums text-[#141619] dark:text-white">
            {counts.payments}
          </p>
          <p className="text-[11px] font-semibold text-[#475569] dark:text-[#B3B4BD]">
            {t.settings.countBills}
          </p>
        </div>
        <div>
          <p className="text-lg font-extrabold tabular-nums text-[#141619] dark:text-white">
            {counts.cashLedger}
          </p>
          <p className="text-[11px] font-semibold text-[#475569] dark:text-[#B3B4BD]">
            {t.settings.countCash}
          </p>
        </div>
      </div>

      <ul className="mt-4 space-y-2 text-xs font-medium text-[#475569] dark:text-[#B3B4BD]">
        <li className="flex items-start gap-2">
          <Wifi className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0A21C0] dark:text-[#60A5FA]" aria-hidden="true" />
          <span>{t.sync.tipSameWifi}</span>
        </li>
        <li className="flex items-start gap-2">
          <ShieldCheck
            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0A21C0] dark:text-[#60A5FA]"
            aria-hidden="true"
          />
          <span>{t.sync.tipFirewall}</span>
        </li>
        <li className="flex items-start gap-2">
          <Share2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0A21C0] dark:text-[#60A5FA]" aria-hidden="true" />
          <span>{t.sync.tipOfflineFile}</span>
        </li>
      </ul>
    </section>
  )

  // BROWSER RUNTIME: Compact Host Info Banner + Balanced Mode B & Mode C Grid (zero tall dead card)
  if (!isTauri) {
    return (
      <div className="space-y-5">
        <section className="ns-card flex flex-wrap items-center justify-between gap-3 rounded-[20px] px-5 py-3.5">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EEF2FF] text-[#0A21C0] dark:bg-[#1E2952] dark:text-[#93C5FD]">
              <Info className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xs font-extrabold text-[#141619] dark:text-white">
                  {t.sync.browserFallbackTitle}
                </h2>
                <span className="rounded-md bg-[#EEF2FF] px-2 py-0.5 text-[10.5px] font-bold text-[#0A21C0] dark:bg-[#1E2952] dark:text-[#93C5FD]">
                  {t.sync.modeABadge}
                </span>
              </div>
              <p className="mt-0.5 text-xs font-medium text-[#475569] dark:text-[#B3B4BD]">
                {t.sync.browserFallbackMsg}
              </p>
            </div>
          </div>
        </section>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="flex flex-col gap-5 lg:col-span-7">{modeBCard}</div>
          <div className="flex flex-col gap-5 lg:col-span-5">
            {modeCCard}
            {localOverviewCard}
          </div>
        </div>
      </div>
    )
  }

  // TAURI DESKTOP RUNTIME: Full Host Mode A (Flattened Hairline Sections) + Mode B/C
  return (
    <div className="space-y-5">
      {/* Mobile Segmented Switcher */}
      <div className="relative grid grid-cols-2 rounded-full border border-[#141619]/8 bg-white p-1 lg:hidden dark:border-white/10 dark:bg-[#1D2028]">
        <span
          aria-hidden="true"
          className="ns-spring-pill pointer-events-none absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-full bg-[#141619] dark:bg-white"
          style={{
            transform: mobileMode === 'host' ? 'translate3d(100%, 0, 0)' : 'translate3d(0, 0, 0)',
          }}
        />
        <button
          type="button"
          onClick={() => setMobileMode('scan')}
          className={`relative z-10 min-h-11 rounded-full text-xs font-bold transition-colors ${
            mobileMode === 'scan'
              ? 'text-white dark:text-[#141619]'
              : 'text-[#475569] dark:text-[#B3B4BD]'
          }`}
        >
          {t.sync.mobileTabScan}
        </button>
        <button
          type="button"
          onClick={() => {
            void stopQrScanner()
            setMobileMode('host')
          }}
          className={`relative z-10 min-h-11 rounded-full text-xs font-bold transition-colors ${
            mobileMode === 'host'
              ? 'text-white dark:text-[#141619]'
              : 'text-[#475569] dark:text-[#B3B4BD]'
          }`}
        >
          {t.sync.mobileTabHost}
        </button>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* LEFT COLUMN: MODE A (Flattened Hairline Host Card — zero 3-layer card-ception) */}
        <section
          className={`ns-card flex flex-col justify-between rounded-[24px] p-6 lg:col-span-5 ${
            mobileMode === 'host' ? 'flex' : 'hidden lg:flex'
          }`}
        >
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex rounded-md bg-[#EEF2FF] px-2.5 py-1 text-[11px] font-bold text-[#0A21C0] dark:bg-[#1E2952] dark:text-[#93C5FD]">
                {t.sync.modeABadge}
              </span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-bold ${
                  hostStatus.running
                    ? 'bg-[#ECFDF5] text-[#047857] dark:bg-[#132A22] dark:text-[#34D399]'
                    : 'ns-well text-[#475569] dark:text-[#B3B4BD]'
                }`}
              >
                <span className="relative flex h-2 w-2 items-center justify-center" aria-hidden="true">
                  {hostStatus.running && (
                    <span className="ns-host-pulse absolute inline-flex h-full w-full rounded-full bg-[#10B981]/60" />
                  )}
                  <span
                    className={`relative inline-flex h-1.5 w-1.5 rounded-full ${
                      hostStatus.running ? 'bg-[#10B981]' : 'bg-[#64748B]'
                    }`}
                  />
                </span>
                {hostStatus.running ? t.sync.serverActive : t.sync.serverIdle}
              </span>
            </div>

            <h2 className="mt-3 text-lg font-extrabold tracking-tight text-[#141619] dark:text-white">
              {t.sync.modeATitle}
            </h2>
            <p className="mt-1 text-xs font-medium text-[#475569] dark:text-[#B3B4BD]">
              {t.sync.modeASub}
            </p>

            {/* Centered QR Stage (only recessed well in Mode A) */}
            <div className="ns-well mt-5 flex flex-col items-center justify-center rounded-[20px] p-6">
              {hostStatus.running && qrHostJson ? (
                <div className="relative rounded-2xl bg-white p-4 shadow-md">
                  <QRCodeSVG value={qrHostJson} size={184} level="M" />
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#0A21C0] text-white shadow-sm ring-4 ring-white">
                      <NetSplitLogo className="h-5 w-5" strokeWidth={2.4} />
                    </span>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center py-6 text-center">
                  <span className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-[#EEF2FF] text-[#0A21C0] dark:bg-[#1E2952] dark:text-[#93C5FD]">
                    <NetSplitLogo className="h-8 w-8" strokeWidth={2.2} />
                  </span>
                  <p className="mt-3 max-w-xs text-xs font-semibold text-[#475569] dark:text-[#CBD5E1]">
                    {t.sync.tauriHostGuide}
                  </p>
                </div>
              )}
            </div>

            {/* Flat Hairline IP:Port & 4-Digit PIN Row */}
            <div className="mt-5 grid grid-cols-1 gap-4 border-t border-[#141619]/[0.07] pt-4 sm:grid-cols-12 sm:divide-x sm:divide-[#141619]/[0.07] dark:border-white/[0.08] dark:sm:divide-white/[0.08]">
              <div className="sm:col-span-7 sm:pr-4">
                <p className="text-[10px] font-bold tracking-[0.06em] text-[#475569] uppercase dark:text-[#B3B4BD]">
                  {t.sync.ipPortLabel}
                </p>
                {hostStatus.running ? (
                  <p className="font-mono-tech mt-1.5 text-base text-[#0A21C0] dark:text-[#60A5FA]">
                    {hostStatus.ip}:{hostStatus.port}
                  </p>
                ) : (
                  <div className="mt-1.5 flex items-center gap-2">
                    <span className="font-mono-tech text-xs text-[#475569] dark:text-[#94A3B8]">
                      Port:
                    </span>
                    <input
                      type="number"
                      min={1024}
                      max={65535}
                      aria-label={t.sync.portAria}
                      value={hostPort}
                      onChange={(e) => setHostPort(e.target.value)}
                      className="ns-well h-9 w-24 rounded-lg px-2.5 font-mono-tech text-xs text-[#0A21C0] dark:text-[#93C5FD]"
                    />
                  </div>
                )}
              </div>

              <div className="sm:col-span-5 sm:pl-4">
                <div className="flex items-center justify-between">
                  <p className="text-[10px] font-bold tracking-[0.06em] text-[#475569] uppercase dark:text-[#B3B4BD]">
                    {t.sync.pinLabel}
                  </p>
                  {!hostStatus.running && (
                    <button
                      type="button"
                      onClick={() => setHostPin(generatePin4())}
                      aria-label={t.sync.shufflePinAria}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[#475569] hover:bg-[#EFF1F5] hover:text-[#141619] dark:text-[#B3B4BD] dark:hover:bg-white/10"
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
                {hostStatus.running ? (
                  <p className="font-mono-tech mt-1.5 text-lg tracking-[0.2em] text-[#141619] dark:text-white">
                    {hostStatus.pin}
                  </p>
                ) : (
                  <input
                    type="text"
                    maxLength={4}
                    aria-label={t.sync.pinAria}
                    value={hostPin}
                    onChange={(e) => setHostPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    className="ns-well mt-1.5 h-9 w-full rounded-lg px-2.5 font-mono-tech text-sm tracking-[0.2em] text-[#141619] dark:text-white"
                  />
                )}
              </div>
            </div>

            {hostError && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2 rounded-xl border border-[#B23850]/30 bg-[#FDF2F4] p-3 text-xs font-bold text-[#9F2B42] dark:border-[#F4728A]/30 dark:bg-[#2B171D] dark:text-[#FDA4AF]"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{hostError}</span>
              </div>
            )}

            {/* Flat Hairline Activity Log */}
            <div className="mt-4 border-t border-[#141619]/[0.07] pt-4 dark:border-white/[0.08]">
              <p className="text-[10px] font-bold tracking-[0.06em] text-[#475569] uppercase dark:text-[#B3B4BD]">
                {t.sync.lastLogLabel}
              </p>
              {hostLogs.length === 0 ? (
                <p className="font-mono-tech mt-1.5 text-[11px] text-[#475569] dark:text-[#94A3B8]">
                  {t.sync.localPrefix}: {counts.members} {t.sync.unitMembers} • {counts.periods}{' '}
                  {t.sync.unitPeriods} • {counts.payments} {t.sync.unitBills}
                </p>
              ) : (
                <ul className="mt-1.5 space-y-1">
                  {hostLogs.map((log, i) => (
                    <li
                      key={i}
                      className={`font-mono-tech text-[11px] ${
                        i === 0
                          ? 'text-[#047857] dark:text-[#34D399]'
                          : 'text-[#475569] dark:text-[#B3B4BD]'
                      }`}
                    >
                      {log}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="mt-5">
            {!hostStatus.running ? (
              <button
                type="button"
                disabled={hostLoading}
                onClick={() => void handleStartHostServer()}
                className="ns-press ns-disabled-btn inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-[#141619] px-5 text-xs font-bold text-white hover:bg-[#232730] dark:bg-white dark:text-[#141619]"
              >
                <Power className="h-4 w-4" aria-hidden="true" />
                {hostLoading ? '...' : t.sync.startHost}
              </button>
            ) : (
              <button
                type="button"
                disabled={hostLoading}
                onClick={() => void handleStopHostServer()}
                className="ns-press ns-disabled-btn inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-[#B23850]/30 bg-[#FDF2F4] px-5 text-xs font-bold text-[#9F2B42] hover:bg-[#FCE4E9] dark:border-[#F4728A]/30 dark:bg-[#2B171D] dark:text-[#FDA4AF]"
              >
                <Power className="h-4 w-4" aria-hidden="true" />
                {t.sync.stopHost}
              </button>
            )}
          </div>
        </section>

        {/* RIGHT COLUMN: MODE B + MODE C + LOCAL OVERVIEW */}
        <div
          className={`flex flex-col gap-5 lg:col-span-7 ${
            mobileMode === 'scan' ? 'flex' : 'hidden lg:flex'
          }`}
        >
          {modeBCard}
          {modeCCard}
          {localOverviewCard}
        </div>
      </div>
    </div>
  )
}
