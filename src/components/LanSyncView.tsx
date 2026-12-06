import {
  faArrowsRotate,
  faCamera,
  faCheck,
  faCircleInfo,
  faFileImport,
  faPowerOff,
  faQrcode,
  faShareNodes,
  faShieldHalved,
  faTriangleExclamation,
  faWifi,
  faXmark,
} from '@fortawesome/free-solid-svg-icons'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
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
                ? `${incoming.deviceName} connected (Merged)`
                : `${incoming.deviceName} terhubung (Digabung)`,
            )
            onNotify(
              isEn
                ? 'Incoming LAN device changes merged.'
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
          ? `LAN Host active at ${status.ip}:${status.port}.`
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
      appendHostLog(isEn ? 'LAN Host stopped' : 'Server Host LAN dimatikan')
      onNotify(isEn ? 'LAN Host stopped.' : 'Server Host LAN dimatikan.')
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
      onNotify(isEn ? 'WiFi LAN sync applied.' : 'Sinkronisasi WiFi LAN selesai diterapkan.')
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

  /* Top 4 Riviera Local Data Summary Strip */
  const summaryStrip = (
    <section
      aria-label={t.sync.localOverviewTitle}
      className="grid grid-cols-4 gap-2 sm:gap-2.5"
    >
      <div className="ns-card-riviera rounded-[18px] p-3">
        <p className="truncate text-[11px] font-medium text-[#0B3D91] dark:text-[#00A3D9]">
          {t.settings.countMembers}
        </p>
        <p className="font-display mt-1.5 text-2xl leading-none font-black tabular-nums text-[#07152A] sm:text-3xl dark:text-white">
          {counts.members}
        </p>
      </div>
      <div className="ns-card-riviera rounded-[18px] p-3">
        <p className="truncate text-[11px] font-medium text-[#1F6AA6] dark:text-[#00A3D9]">
          {t.settings.countPeriods}
        </p>
        <p className="font-display mt-1.5 text-2xl leading-none font-black tabular-nums text-[#07152A] sm:text-3xl dark:text-white">
          {counts.periods}
        </p>
      </div>
      <div className="ns-card-riviera rounded-[18px] p-3">
        <p className="truncate text-[11px] font-medium text-[#059669] dark:text-[#10B981]">
          {t.settings.countBills}
        </p>
        <p className="font-display mt-1.5 text-2xl leading-none font-black tabular-nums text-[#07152A] sm:text-3xl dark:text-white">
          {counts.payments}
        </p>
      </div>
      <div className="ns-card-riviera rounded-[18px] p-3">
        <p className="truncate text-[11px] font-medium text-[#1F6AA6] dark:text-[#00A3D9]">
          {t.settings.countCash}
        </p>
        <p className="font-display mt-1.5 text-2xl leading-none font-black tabular-nums text-[#07152A] sm:text-3xl dark:text-white">
          {counts.cashLedger}
        </p>
      </div>
    </section>
  )

  const modeBCard = (
    <section className="ns-card rounded-[22px] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#E6ECFB] text-[#0B3D91] dark:bg-[#122846] dark:text-[#00A3D9]">
            <FontAwesomeIcon icon={faWifi} className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h2 className="font-display text-xl font-extrabold text-[#07152A] dark:text-white">
              {t.sync.modeBTitle}
            </h2>
            <p className="text-xs font-normal text-[#475569] dark:text-[#94A3B8]">
              {clientPreview
                ? `${t.sync.connectedTo} ${clientPreview.ping.deviceName}`
                : t.sync.readyToConnect}
            </p>
          </div>
        </div>

        {!scannerOpen ? (
          <button
            type="button"
            onClick={() => void handleOpenQrScanner()}
            className="ns-press inline-flex h-9 items-center gap-1.5 rounded-full bg-[#E6ECFB] px-3.5 text-xs font-semibold text-[#0B3D91] hover:bg-[#D5E1FA] dark:bg-[#122846] dark:text-[#00A3D9] dark:hover:bg-[#173256]"
          >
            <FontAwesomeIcon icon={faCamera} className="h-3.5 w-3.5" aria-hidden="true" />
            {t.sync.scanQr}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void stopQrScanner()}
            className="ns-press inline-flex h-9 items-center gap-1.5 rounded-full border border-[#07152A]/12 bg-white px-3.5 text-xs font-medium text-[#07152A] dark:border-[#85CED1]/15 dark:bg-[#0A1A30] dark:text-white"
          >
            <FontAwesomeIcon icon={faXmark} className="h-3.5 w-3.5" aria-hidden="true" />
            {t.sync.closeCam}
          </button>
        )}
      </div>

      {/* Capture Viewfinder Frame */}
      {scannerOpen && (
        <div className="ns-modal-panel relative mt-3.5 overflow-hidden rounded-[18px] bg-[#07152A] p-4 text-center text-white">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-3 left-3 h-4 w-4 rounded-tl-sm border-t-2 border-l-2 border-[#00A3D9]"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-3 right-3 h-4 w-4 rounded-tr-sm border-t-2 border-r-2 border-[#00A3D9]"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-3 left-3 h-4 w-4 rounded-bl-sm border-b-2 border-l-2 border-[#00A3D9]"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute right-3 bottom-3 h-4 w-4 rounded-br-sm border-r-2 border-b-2 border-[#00A3D9]"
          />
          <div
            id="netsplit-qr-reader"
            className="mx-auto max-w-xs overflow-hidden rounded-xl border border-white/15"
          />
          <p className="mt-2.5 text-xs font-semibold text-white">{t.sync.scanGuideTitle}</p>
          <p className="mt-0.5 text-[11px] font-normal text-[#94A3B8]">{t.sync.scanGuideSub}</p>
        </div>
      )}

      {scannerError && (
        <p
          role="alert"
          className="ns-alert-amber mt-3 rounded-xl px-3.5 py-2.5 text-xs font-medium text-[#B45309] dark:text-[#FBBF24]"
        >
          {scannerError}
        </p>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault()
          void handleCheckConnection()
        }}
        className="mt-3.5 grid grid-cols-1 gap-2.5 sm:grid-cols-12 sm:items-end"
      >
        <div className="sm:col-span-6">
          <label
            htmlFor="sync-host-ip"
            className="block text-[10.5px] font-medium tracking-[0.05em] text-[#475569] uppercase dark:text-[#94A3B8]"
          >
            {t.sync.hostIpLabel}
          </label>
          <input
            id="sync-host-ip"
            type="text"
            value={clientHostInput}
            placeholder="192.168.1.14:8765"
            onChange={(e) => setClientHostInput(e.target.value)}
            className="ns-well mt-1 h-10 w-full rounded-xl px-3 font-mono-tech text-xs text-[#07152A] sm:text-sm dark:text-white"
          />
        </div>

        <div className="sm:col-span-3">
          <label
            htmlFor="sync-host-pin"
            className="block text-[10.5px] font-medium tracking-[0.05em] text-[#475569] uppercase dark:text-[#94A3B8]"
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
            className="ns-well mt-1 h-10 w-full rounded-xl px-3 font-mono-tech text-sm tracking-[0.2em] text-[#07152A] dark:text-white"
          />
        </div>

        <div className="sm:col-span-3">
          <button
            type="submit"
            disabled={clientChecking}
            className="ns-press ns-disabled-btn inline-flex h-10 w-full items-center justify-center rounded-full bg-[#07152A] px-4 text-xs font-semibold text-white hover:bg-[#0B3D91] dark:bg-[#00A3D9] dark:font-bold dark:text-[#07152A] dark:hover:bg-[#38BDF8]"
          >
            {clientChecking ? t.sync.checking : t.sync.checkConn}
          </button>
        </div>
      </form>

      {clientError && (
        <div
          role="alert"
          className="ns-alert-danger mt-3 flex items-start gap-2 rounded-xl p-3 text-xs font-medium text-[#B91C1C] dark:text-[#FCA5A5]"
        >
          <FontAwesomeIcon
            icon={faTriangleExclamation}
            className="mt-0.5 h-3.5 w-3.5 shrink-0"
            aria-hidden="true"
          />
          <span>{clientError}</span>
        </div>
      )}

      {clientPreview && (
        <div className="ns-modal-panel mt-4 space-y-3 border-t border-[#07152A]/[0.07] pt-3.5 dark:border-[#85CED1]/[0.10]">
          <p className="text-[10.5px] font-medium tracking-[0.05em] text-[#475569] uppercase dark:text-[#94A3B8]">
            {t.sync.diffHeader}
          </p>
          <div className="ns-well divide-y divide-[#07152A]/[0.06] rounded-xl px-3 dark:divide-[#85CED1]/[0.08]">
            <div className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs">
              <span className="font-semibold text-[#07152A] dark:text-white">
                {t.sync.diffMembers}
              </span>
              <span className="font-normal tabular-nums text-[#475569] dark:text-[#94A3B8]">
                {t.sync.diffLocal}: {counts.members} / {t.sync.diffHost}:{' '}
                {clientPreview.ping.counts.members}
              </span>
              <span className="font-semibold tabular-nums text-[#0B3D91] dark:text-[#00A3D9]">
                +{clientPreview.mergeSummary.members.addedCount} {t.sync.diffNew} •{' '}
                {clientPreview.mergeSummary.members.updatedCount} {t.sync.diffUpdated}
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs">
              <span className="font-semibold text-[#07152A] dark:text-white">
                {t.sync.diffPayments}
              </span>
              <span className="font-normal tabular-nums text-[#475569] dark:text-[#94A3B8]">
                {t.sync.diffLocal}: {counts.payments} / {t.sync.diffHost}:{' '}
                {clientPreview.ping.counts.payments}
              </span>
              <span className="font-semibold tabular-nums text-[#059669] dark:text-[#10B981]">
                +{clientPreview.mergeSummary.payments.addedCount} {t.sync.diffNew} •{' '}
                {clientPreview.mergeSummary.payments.updatedCount} {t.sync.diffUpdated}
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs">
              <span className="font-semibold text-[#07152A] dark:text-white">
                {t.sync.diffCash}
              </span>
              <span className="font-normal tabular-nums text-[#475569] dark:text-[#94A3B8]">
                {t.sync.diffLocal}: {counts.cashLedger} / {t.sync.diffHost}:{' '}
                {clientPreview.ping.counts.cashLedger}
              </span>
              <span className="font-medium text-[#475569] dark:text-[#94A3B8]">
                +{clientPreview.mergeSummary.cashLedger.addedCount} {t.sync.diffNew}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label
              className={`flex items-start gap-2.5 rounded-xl border p-3 transition-colors ${
                clientSyncMode === 'smart_merge'
                  ? 'border-[#0B3D91] bg-[#ECF5F7] dark:border-[#00A3D9] dark:bg-[#122846]'
                  : 'border-[#07152A]/10 bg-[#EEF6FF] dark:border-[#85CED1]/12 dark:bg-[#0A1A30]'
              }`}
            >
              <input
                type="radio"
                name="lan-sync-mode"
                checked={clientSyncMode === 'smart_merge'}
                onChange={() => setClientSyncMode('smart_merge')}
                className="mt-0.5 h-4 w-4 accent-[#0B3D91] dark:accent-[#00A3D9]"
              />
              <span>
                <span className="block text-xs font-semibold text-[#0B3D91] dark:text-[#00A3D9]">
                  {t.sync.mergeRecommended}
                </span>
                <span className="mt-0.5 block text-[11px] font-normal text-[#475569] dark:text-[#94A3B8]">
                  {t.sync.mergeRecommendedSub}
                </span>
              </span>
            </label>

            <label
              className={`flex items-start gap-2.5 rounded-xl border p-3 transition-colors ${
                clientSyncMode === 'pull_overwrite'
                  ? 'border-[#0B3D91] bg-[#ECF5F7] dark:border-[#00A3D9] dark:bg-[#122846]'
                  : 'border-[#07152A]/10 bg-[#EEF6FF] dark:border-[#85CED1]/12 dark:bg-[#0A1A30]'
              }`}
            >
              <input
                type="radio"
                name="lan-sync-mode"
                checked={clientSyncMode === 'pull_overwrite'}
                onChange={() => setClientSyncMode('pull_overwrite')}
                className="mt-0.5 h-4 w-4 accent-[#0B3D91] dark:accent-[#00A3D9]"
              />
              <span>
                <span className="block text-xs font-semibold text-[#07152A] dark:text-white">
                  {t.sync.overwriteLocal}
                </span>
                <span className="mt-0.5 block text-[11px] font-normal text-[#475569] dark:text-[#94A3B8]">
                  {t.sync.overwriteLocalSub}
                </span>
              </span>
            </label>
          </div>

          <button
            type="button"
            disabled={clientSyncing}
            onClick={() => void handleExecuteClientSync()}
            className="ns-press ns-disabled-btn inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-full bg-[#07152A] px-6 text-xs font-semibold text-white hover:bg-[#0B3D91] dark:bg-[#00A3D9] dark:font-bold dark:text-[#07152A] dark:hover:bg-[#38BDF8]"
          >
            <FontAwesomeIcon icon={faArrowsRotate} className="h-3.5 w-3.5" aria-hidden="true" />
            {clientSyncing ? t.sync.syncing : t.sync.syncNow}
          </button>
        </div>
      )}

      {clientResult && (
        <div
          role="status"
          className="ns-alert-emerald mt-3.5 flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-medium text-[#059669] dark:text-[#10B981]"
        >
          <FontAwesomeIcon icon={faCheck} className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            {t.sync.syncDonePrefix}: +{clientResult.totalAdded} {t.sync.diffNew},{' '}
            {clientResult.totalUpdated} {t.sync.diffUpdated}.
          </span>
        </div>
      )}
    </section>
  )

  const modeCCard = (
    <section className="ns-card-riviera rounded-[22px] p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/85 text-[#0B3D91] dark:bg-[#0E2038] dark:text-[#00A3D9]">
          <FontAwesomeIcon icon={faShareNodes} className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 className="font-display text-xl font-extrabold text-[#07152A] dark:text-white">
            {t.sync.modeCTitle}
          </h2>
          <p className="mt-0.5 text-xs font-normal text-[#475569] dark:text-[#94A3B8]">
            {t.sync.modeCSub}
          </p>
        </div>
      </div>

      <div className="mt-3.5 grid grid-cols-2 gap-2.5">
        <button
          type="button"
          disabled={fileExporting}
          onClick={() => void handleExportNetsplit()}
          className="ns-press ns-disabled-btn inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-[#07152A] px-4 text-xs font-semibold text-white hover:bg-[#0B3D91] dark:bg-[#00A3D9] dark:font-bold dark:text-[#07152A] dark:hover:bg-[#38BDF8]"
        >
          <FontAwesomeIcon icon={faShareNodes} className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="truncate">{fileExporting ? '...' : t.sync.exportSyncFile}</span>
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
          className="ns-press inline-flex h-10 items-center justify-center gap-1.5 rounded-full border border-[#07152A]/10 bg-white px-4 text-xs font-medium text-[#07152A] hover:bg-[#EEF6FF] dark:border-[#85CED1]/15 dark:bg-[#0E2038] dark:text-white dark:hover:bg-[#173256]"
        >
          <FontAwesomeIcon icon={faFileImport} className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="truncate">{t.sync.importSyncFile}</span>
        </label>
      </div>

      {fileError && (
        <p
          role="alert"
          className="ns-alert-danger mt-3 rounded-xl px-3.5 py-2.5 text-xs font-medium text-[#B91C1C] dark:text-[#FCA5A5]"
        >
          {fileError}
        </p>
      )}

      {fileMessage && (
        <p
          role="status"
          className="ns-alert-emerald mt-3 rounded-xl px-3.5 py-2.5 text-xs font-medium text-[#059669] dark:text-[#10B981]"
        >
          {fileMessage}
        </p>
      )}

      {importedFileState && (
        <div className="ns-modal-panel mt-3.5 space-y-2.5 rounded-2xl bg-white/90 p-3.5 dark:bg-[#0E2038]/85">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="truncate font-semibold text-[#07152A] dark:text-white">
              {importedFileState.fileName}
            </span>
            <span className="font-semibold tabular-nums text-[#0B3D91] dark:text-[#00A3D9]">
              +{importedFileState.mergeSummary.totalAdded} {t.sync.diffNew} •{' '}
              {importedFileState.mergeSummary.totalUpdated} {t.sync.diffUpdated}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="flex items-center gap-2 rounded-xl bg-[#EEF6FF] p-2.5 text-xs font-medium text-[#07152A] dark:bg-[#0A1A30] dark:text-white">
              <input
                type="radio"
                name="file-sync-mode"
                checked={fileImportMode === 'smart_merge'}
                onChange={() => setFileImportMode('smart_merge')}
                className="h-4 w-4 accent-[#0B3D91] dark:accent-[#00A3D9]"
              />
              <span>{t.sync.mergeRecommended}</span>
            </label>
            <label className="flex items-center gap-2 rounded-xl bg-[#EEF6FF] p-2.5 text-xs font-medium text-[#07152A] dark:bg-[#0A1A30] dark:text-white">
              <input
                type="radio"
                name="file-sync-mode"
                checked={fileImportMode === 'pull_overwrite'}
                onChange={() => setFileImportMode('pull_overwrite')}
                className="h-4 w-4 accent-[#0B3D91] dark:accent-[#00A3D9]"
              />
              <span>{t.sync.overwriteLocal}</span>
            </label>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={fileApplying}
              onClick={() => setImportedFileState(null)}
              className="ns-press inline-flex h-9 items-center rounded-full border border-[#07152A]/12 bg-white px-3.5 text-xs font-medium text-[#07152A] dark:border-[#85CED1]/15 dark:bg-[#0E2038] dark:text-white"
            >
              {t.header.cancel}
            </button>
            <button
              type="button"
              disabled={fileApplying}
              onClick={() => void handleApplyNetsplitFile()}
              className="ns-press ns-disabled-btn inline-flex h-9 items-center gap-1.5 rounded-full bg-[#07152A] px-4 text-xs font-semibold text-white hover:bg-[#0B3D91] dark:bg-[#00A3D9] dark:font-bold dark:text-[#07152A] dark:hover:bg-[#38BDF8]"
            >
              <FontAwesomeIcon icon={faCheck} className="h-3.5 w-3.5" aria-hidden="true" />
              {fileApplying ? '...' : t.sync.applySyncFile}
            </button>
          </div>
        </div>
      )}
    </section>
  )

  const tipsCard = (
    <section className="ns-card rounded-[22px] p-4 sm:p-5">
      <div className="flex items-center gap-2.5">
        <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#ECF5F7] text-[#1F6AA6] dark:bg-[#122846] dark:text-[#00A3D9]">
          <FontAwesomeIcon icon={faShieldHalved} className="h-4 w-4" aria-hidden="true" />
        </span>
        <div>
          <h2 className="font-display text-lg font-extrabold text-[#07152A] dark:text-white">
            {t.sync.localOverviewTitle}
          </h2>
          <p className="text-[11px] font-normal text-[#475569] dark:text-[#94A3B8]">
            {t.sync.localOverviewSub}
          </p>
        </div>
      </div>

      <ul className="mt-3 space-y-2 text-xs font-normal text-[#475569] dark:text-[#94A3B8]">
        <li className="flex items-start gap-2.5">
          <FontAwesomeIcon
            icon={faWifi}
            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0B3D91] dark:text-[#00A3D9]"
            aria-hidden="true"
          />
          <span>{t.sync.tipSameWifi}</span>
        </li>
        <li className="flex items-start gap-2.5">
          <FontAwesomeIcon
            icon={faShieldHalved}
            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0B3D91] dark:text-[#00A3D9]"
            aria-hidden="true"
          />
          <span>{t.sync.tipFirewall}</span>
        </li>
        <li className="flex items-start gap-2.5">
          <FontAwesomeIcon
            icon={faShareNodes}
            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0B3D91] dark:text-[#00A3D9]"
            aria-hidden="true"
          />
          <span>{t.sync.tipOfflineFile}</span>
        </li>
      </ul>
    </section>
  )

  if (!isTauri) {
    return (
      <div className="space-y-3.5 pb-28 lg:space-y-4 lg:pb-10">
        {summaryStrip}

        <section className="ns-card flex items-center gap-3 rounded-[18px] px-4 py-3">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#E6ECFB] text-[#0B3D91] dark:bg-[#122846] dark:text-[#00A3D9]">
            <FontAwesomeIcon icon={faCircleInfo} className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-base font-extrabold text-[#07152A] dark:text-white">
                {t.sync.browserFallbackTitle}
              </h2>
              <span className="rounded-full bg-[#E6ECFB] px-2 py-0.5 text-[10px] font-semibold text-[#0B3D91] dark:bg-[#122846] dark:text-[#00A3D9]">
                {t.sync.modeABadge}
              </span>
            </div>
            <p className="mt-0.5 text-xs font-normal text-[#475569] dark:text-[#94A3B8]">
              {t.sync.browserFallbackMsg}
            </p>
          </div>
        </section>

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
          <div className="lg:col-span-7">{modeBCard}</div>
          <div className="space-y-3 lg:col-span-5">
            {modeCCard}
            {tipsCard}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-3.5 pb-28 lg:space-y-4 lg:pb-10">
      {summaryStrip}

      {/* Mobile Segmented Switcher */}
      <div className="ns-card relative grid grid-cols-2 rounded-full p-1 lg:hidden">
        <span
          aria-hidden="true"
          className="ns-spring-pill pointer-events-none absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-full bg-[#07152A] dark:bg-[#00A3D9]"
          style={{
            transform: mobileMode === 'host' ? 'translate3d(100%, 0, 0)' : 'translate3d(0, 0, 0)',
          }}
        />
        <button
          type="button"
          onClick={() => setMobileMode('scan')}
          className={`relative z-10 min-h-10 rounded-full text-xs transition-colors ${
            mobileMode === 'scan'
              ? 'font-semibold text-white dark:font-bold dark:text-[#07152A]'
              : 'font-medium text-[#475569] dark:text-[#94A3B8]'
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
          className={`relative z-10 min-h-10 rounded-full text-xs transition-colors ${
            mobileMode === 'host'
              ? 'font-semibold text-white dark:font-bold dark:text-[#07152A]'
              : 'font-medium text-[#475569] dark:text-[#94A3B8]'
          }`}
        >
          {t.sync.mobileTabHost}
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        {/* Tauri Host Mode A */}
        <section
          className={`ns-card flex-col justify-between rounded-[22px] p-4 sm:p-5 lg:col-span-5 ${
            mobileMode === 'host' ? 'flex' : 'hidden lg:flex'
          }`}
        >
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E6ECFB] px-2.5 py-0.5 text-[11px] font-semibold text-[#0B3D91] dark:bg-[#122846] dark:text-[#00A3D9]">
                <FontAwesomeIcon icon={faQrcode} className="h-3 w-3" aria-hidden="true" />
                {t.sync.modeABadge}
              </span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  hostStatus.running
                    ? 'bg-[#059669]/12 text-[#059669] dark:bg-[#10B981]/15 dark:text-[#10B981]'
                    : 'ns-well text-[#475569] dark:text-[#94A3B8]'
                }`}
              >
                <span
                  className="relative flex h-2 w-2 items-center justify-center"
                  aria-hidden="true"
                >
                  {hostStatus.running && (
                    <span className="ns-host-pulse absolute inline-flex h-full w-full rounded-full bg-[#10B981]/60" />
                  )}
                  <span
                    className={`relative inline-flex h-1.5 w-1.5 rounded-full ${
                      hostStatus.running ? 'bg-[#059669] dark:bg-[#10B981]' : 'bg-[#64748B]'
                    }`}
                  />
                </span>
                {hostStatus.running ? t.sync.serverActive : t.sync.serverIdle}
              </span>
            </div>

            <h2 className="font-display mt-2.5 text-xl font-extrabold text-[#07152A] dark:text-white">
              {t.sync.modeATitle}
            </h2>
            <p className="mt-0.5 text-xs font-normal text-[#475569] dark:text-[#94A3B8]">
              {t.sync.modeASub}
            </p>

            {/* Dark Viewfinder QR Stage */}
            <div className="relative mt-4 flex flex-col items-center justify-center rounded-[18px] bg-[#07152A] p-5 text-white">
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-3 left-3 h-4 w-4 rounded-tl-sm border-t-2 border-l-2 border-[#00A3D9]"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-3 right-3 h-4 w-4 rounded-tr-sm border-t-2 border-r-2 border-[#00A3D9]"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute bottom-3 left-3 h-4 w-4 rounded-bl-sm border-b-2 border-l-2 border-[#00A3D9]"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute right-3 bottom-3 h-4 w-4 rounded-br-sm border-r-2 border-b-2 border-[#00A3D9]"
              />

              {hostStatus.running && qrHostJson ? (
                <div className="relative rounded-2xl bg-white p-3.5 shadow-md">
                  <QRCodeSVG value={qrHostJson} size={172} level="M" />
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#0B3D91] text-white ring-4 ring-white">
                      <NetSplitLogo className="h-4 w-4" strokeWidth={2.4} />
                    </span>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center py-5 text-center">
                  <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10 text-[#00A3D9]">
                    <NetSplitLogo className="h-6 w-6" strokeWidth={2.2} />
                  </span>
                  <p className="mt-2.5 max-w-xs text-xs font-normal text-[#CBD5E1]">
                    {t.sync.tauriHostGuide}
                  </p>
                </div>
              )}
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 border-t border-[#07152A]/[0.07] pt-3.5 sm:grid-cols-12 sm:divide-x sm:divide-[#07152A]/[0.07] dark:border-[#85CED1]/[0.10] dark:sm:divide-[#85CED1]/[0.10]">
              <div className="sm:col-span-7 sm:pr-3">
                <p className="text-[10px] font-medium tracking-[0.06em] text-[#475569] uppercase dark:text-[#94A3B8]">
                  {t.sync.ipPortLabel}
                </p>
                {hostStatus.running ? (
                  <p className="font-mono-tech mt-1 text-sm text-[#0B3D91] dark:text-[#00A3D9]">
                    {hostStatus.ip}:{hostStatus.port}
                  </p>
                ) : (
                  <div className="mt-1 flex items-center gap-2">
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
                      className="ns-well h-8 w-24 rounded-lg px-2.5 font-mono-tech text-xs text-[#0B3D91] dark:text-[#00A3D9]"
                    />
                  </div>
                )}
              </div>

              <div className="sm:col-span-5 sm:pl-3">
                <div className="flex items-center justify-between">
                  <p className="text-[10px] font-medium tracking-[0.06em] text-[#475569] uppercase dark:text-[#94A3B8]">
                    {t.sync.pinLabel}
                  </p>
                  {!hostStatus.running && (
                    <button
                      type="button"
                      onClick={() => setHostPin(generatePin4())}
                      aria-label={t.sync.shufflePinAria}
                      className="inline-flex h-6 w-6 items-center justify-center rounded-full text-[#475569] hover:bg-[#EEF6FF] dark:text-[#94A3B8] dark:hover:bg-[#122846]"
                    >
                      <FontAwesomeIcon icon={faArrowsRotate} className="h-3 w-3" aria-hidden="true" />
                    </button>
                  )}
                </div>
                {hostStatus.running ? (
                  <p className="font-mono-tech mt-1 text-base tracking-[0.2em] text-[#07152A] dark:text-white">
                    {hostStatus.pin}
                  </p>
                ) : (
                  <input
                    type="text"
                    maxLength={4}
                    aria-label={t.sync.pinAria}
                    value={hostPin}
                    onChange={(e) => setHostPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    className="ns-well mt-1 h-8 w-full rounded-lg px-2.5 font-mono-tech text-sm tracking-[0.2em] text-[#07152A] dark:text-white"
                  />
                )}
              </div>
            </div>

            {hostError && (
              <div
                role="alert"
                className="ns-alert-danger mt-3 flex items-start gap-2 rounded-xl p-3 text-xs font-medium text-[#B91C1C] dark:text-[#FCA5A5]"
              >
                <FontAwesomeIcon
                  icon={faTriangleExclamation}
                  className="mt-0.5 h-3.5 w-3.5 shrink-0"
                  aria-hidden="true"
                />
                <span>{hostError}</span>
              </div>
            )}

            <div className="mt-3.5 border-t border-[#07152A]/[0.07] pt-3 dark:border-[#85CED1]/[0.10]">
              <p className="text-[10px] font-medium tracking-[0.06em] text-[#475569] uppercase dark:text-[#94A3B8]">
                {t.sync.lastLogLabel}
              </p>
              {hostLogs.length === 0 ? (
                <p className="font-mono-tech mt-1 text-[11px] text-[#475569] dark:text-[#94A3B8]">
                  {t.sync.localPrefix}: {counts.members} {t.sync.unitMembers} • {counts.periods}{' '}
                  {t.sync.unitPeriods}
                </p>
              ) : (
                <ul className="mt-1 space-y-0.5">
                  {hostLogs.map((log, i) => (
                    <li
                      key={i}
                      className={`font-mono-tech text-[11px] ${
                        i === 0
                          ? 'text-[#059669] dark:text-[#10B981]'
                          : 'text-[#475569] dark:text-[#94A3B8]'
                      }`}
                    >
                      {log}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="mt-4">
            {!hostStatus.running ? (
              <button
                type="button"
                disabled={hostLoading}
                onClick={() => void handleStartHostServer()}
                className="ns-press ns-disabled-btn inline-flex h-10 w-full items-center justify-center gap-2 rounded-full bg-[#07152A] px-5 text-xs font-semibold text-white hover:bg-[#0B3D91] dark:bg-[#00A3D9] dark:font-bold dark:text-[#07152A] dark:hover:bg-[#38BDF8]"
              >
                <FontAwesomeIcon icon={faPowerOff} className="h-3.5 w-3.5" aria-hidden="true" />
                {hostLoading ? '...' : t.sync.startHost}
              </button>
            ) : (
              <button
                type="button"
                disabled={hostLoading}
                onClick={() => void handleStopHostServer()}
                className="ns-press ns-disabled-btn ns-alert-danger inline-flex h-10 w-full items-center justify-center gap-2 rounded-full px-5 text-xs font-semibold text-[#B91C1C] dark:text-[#FCA5A5]"
              >
                <FontAwesomeIcon icon={faPowerOff} className="h-3.5 w-3.5" aria-hidden="true" />
                {t.sync.stopHost}
              </button>
            )}
          </div>
        </section>

        <div
          className={`flex-col gap-3 lg:col-span-7 ${
            mobileMode === 'scan' ? 'flex' : 'hidden lg:flex'
          }`}
        >
          {modeBCard}
          {modeCCard}
          {tipsCard}
        </div>
      </div>
    </div>
  )
}
