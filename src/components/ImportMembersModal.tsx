import {
  faFileImport,
  faPlus,
  faTrash,
  faTriangleExclamation,
  faXmark,
} from '@fortawesome/free-solid-svg-icons'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useDialogFocus } from '../hooks/useDialogFocus'
import type { Translations } from '../i18n/translations'
import type { AppLanguage, Member, StagingMemberRow } from '../types'
import { generateId, normalizeWhatsapp } from '../utils/format'
import {
  ParseCancelledError,
  parseMembersFromFile,
  type ActivePdfTaskHandle,
  type ParseResult,
} from '../utils/parsers'

interface ImportMembersModalProps {
  open: boolean
  existingMembers: Member[]
  language: AppLanguage
  t: Translations
  onClose: () => void
  onCommitImport: (rows: StagingMemberRow[]) => Promise<void>
}

export function ImportMembersModal({
  open,
  existingMembers,
  language,
  t,
  onClose,
  onCommitImport,
}: ImportMembersModalProps) {
  const [rows, setRows] = useState<StagingMemberRow[]>([])
  const [fileName, setFileName] = useState<string>('')
  const [parseResult, setParseResult] = useState<ParseResult | null>(null)
  const [isParsing, setIsParsing] = useState(false)
  const [progress, setProgress] = useState(0)
  const [progressLabel, setProgressLabel] = useState('')
  const [errorMsg, setErrorMsg] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const [showRawPreview, setShowRawPreview] = useState(false)
  const [includeInstitution, setIncludeInstitution] = useState(true)

  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const dialogRef = useRef<HTMLDivElement | null>(null)
  const parseSessionRef = useRef(0)
  const activePdfTaskRef = useRef<ActivePdfTaskHandle | null>(null)

  useDialogFocus(open, dialogRef)

  const cancelActiveParsing = useCallback(
    (closeAfter: boolean) => {
      parseSessionRef.current += 1
      const activeTask = activePdfTaskRef.current
      activePdfTaskRef.current = null
      if (activeTask) {
        try {
          void activeTask.destroy()
        } catch {
          // Ignore task destroy errors during instant abort
        }
      }
      setIsParsing(false)
      setProgress(0)
      setProgressLabel('')
      setFileName('')
      setErrorMsg('')
      setParseResult(null)
      setRows([])
      setShowRawPreview(false)
      setIncludeInstitution(true)
      if (fileInputRef.current) fileInputRef.current.value = ''
      if (closeAfter) {
        onClose()
      }
    },
    [onClose],
  )

  // Ensure any in-flight PDF/OCR task is destroyed if modal closes or unmounts
  useEffect(() => {
    if (open) return
    parseSessionRef.current += 1
    const activeTask = activePdfTaskRef.current
    activePdfTaskRef.current = null
    if (activeTask) {
      try {
        void activeTask.destroy()
      } catch {
        // Ignore
      }
    }
  }, [open])

  useEffect(() => {
    return () => {
      parseSessionRef.current += 1
      const activeTask = activePdfTaskRef.current
      activePdfTaskRef.current = null
      if (activeTask) {
        try {
          void activeTask.destroy()
        } catch {
          // Ignore
        }
      }
    }
  }, [])

  useEffect(() => {
    if (!open) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) {
        e.preventDefault()
        if (isParsing) {
          cancelActiveParsing(false)
        } else {
          onClose()
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, isParsing, isSaving, onClose, cancelActiveParsing])

  const existingLookup = useMemo(() => {
    const phones = new Set<string>()
    const names = new Set<string>()
    for (const m of existingMembers) {
      if (m.whatsapp) phones.add(normalizeWhatsapp(m.whatsapp))
      if (m.fullName.trim()) names.add(m.fullName.trim().toLowerCase())
    }
    return { phones, names }
  }, [existingMembers])

  const duplicateReasons = useMemo(() => {
    const map = new Map<string, string>()
    const seenPhones = new Set<string>()
    const seenNames = new Set<string>()

    for (const row of rows) {
      const reasons: string[] = []
      const normPhone = normalizeWhatsapp(row.whatsapp)
      const normName = row.fullName.trim().toLowerCase()

      if (normPhone && existingLookup.phones.has(normPhone)) {
        reasons.push(t.importModal.dupWaExists)
      } else if (normPhone && seenPhones.has(normPhone)) {
        reasons.push(t.importModal.dupWaRepeat)
      }

      if (normName && existingLookup.names.has(normName)) {
        reasons.push(t.importModal.dupNameExists)
      } else if (normName && seenNames.has(normName)) {
        reasons.push(t.importModal.dupNameRepeat)
      }

      if (normPhone) seenPhones.add(normPhone)
      if (normName) seenNames.add(normName)

      if (reasons.length > 0) {
        map.set(row.tempId, reasons.join(', '))
      }
    }
    return map
  }, [rows, existingLookup, t.importModal])

  const selectedRows = useMemo(() => rows.filter((r) => r.selected), [rows])
  const selectedInvalidCount = useMemo(
    () => selectedRows.filter((r) => r.fullName.trim() === '').length,
    [selectedRows],
  )
  const duplicateCount = duplicateReasons.size
  const allSelected = rows.length > 0 && selectedRows.length === rows.length

  if (!open) return null

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return
    const sessionId = ++parseSessionRef.current

    const previousTask = activePdfTaskRef.current
    activePdfTaskRef.current = null
    if (previousTask) {
      try {
        void previousTask.destroy()
      } catch {
        // Ignore
      }
    }

    setErrorMsg('')
    setIsParsing(true)
    setProgress(5)
    setProgressLabel(t.importModal.checkingFile)
    setFileName(file.name)
    setShowRawPreview(false)

    try {
      const result = await parseMembersFromFile(
        file,
        (pct, lbl) => {
          if (sessionId !== parseSessionRef.current) return
          setProgress(pct)
          setProgressLabel(lbl)
        },
        {
          isCancelled: () => sessionId !== parseSessionRef.current,
          onRegisterPdfTask: (task) => {
            if (sessionId === parseSessionRef.current) {
              activePdfTaskRef.current = task
            } else if (task) {
              try {
                void task.destroy()
              } catch {
                // Ignore
              }
            }
          },
        },
      )

      if (sessionId !== parseSessionRef.current) return

      setParseResult(result)
      setRows(result.rows)
      setIncludeInstitution(result.rows.some((r) => r.divisionOrRoom.trim() !== ''))
    } catch (err) {
      if (sessionId !== parseSessionRef.current || err instanceof ParseCancelledError) {
        return
      }
      const message = err instanceof Error ? err.message : t.importModal.parseErrorFallback
      setErrorMsg(message)
      setParseResult(null)
      setRows([])
    } finally {
      if (sessionId === parseSessionRef.current) {
        activePdfTaskRef.current = null
        setIsParsing(false)
      }
    }
  }

  const updateRow = (tempId: string, patch: Partial<StagingMemberRow>) => {
    setRows((prev) => prev.map((row) => (row.tempId === tempId ? { ...row, ...patch } : row)))
  }

  const addManualRow = () => {
    setRows((prev) => [
      ...prev,
      {
        tempId: generateId(),
        selected: true,
        fullName: '',
        whatsapp: '',
        divisionOrRoom: '',
      },
    ])
  }

  const removeRow = (tempId: string) => {
    setRows((prev) => prev.filter((r) => r.tempId !== tempId))
  }

  const toggleSelectAll = () => {
    const next = !allSelected
    setRows((prev) => prev.map((r) => ({ ...r, selected: next })))
  }

  const resetUploader = () => {
    setRows([])
    setParseResult(null)
    setFileName('')
    setErrorMsg('')
    setShowRawPreview(false)
    setIncludeInstitution(true)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const handleSaveSelected = async () => {
    if (selectedRows.length === 0 || selectedInvalidCount > 0) return
    setIsSaving(true)
    setErrorMsg('')
    try {
      const payload = selectedRows.map((row) => ({
        ...row,
        divisionOrRoom: includeInstitution ? row.divisionOrRoom.trim() : '',
      }))
      await onCommitImport(payload)
      resetUploader()
      onClose()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.importModal.saveErrorFallback)
    } finally {
      setIsSaving(false)
    }
  }

  const inStagingView = parseResult !== null || rows.length > 0
  const gridColsClass = includeInstitution
    ? 'md:grid-cols-[36px_1.4fr_1.1fr_1fr_140px_36px]'
    : 'md:grid-cols-[36px_1.8fr_1.2fr_140px_36px]'

  return createPortal(
    <div
      className="ns-modal-backdrop fixed inset-0 z-[70] flex items-center justify-center bg-[#07152A]/85 p-2.5 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSaving) {
          if (isParsing) {
            cancelActiveParsing(true)
          } else {
            onClose()
          }
        }
      }}
    >
      <div
        ref={dialogRef}
        className="ns-card ns-modal-panel flex max-h-[94vh] w-full max-w-[1100px] flex-col overflow-hidden rounded-[28px] shadow-2xl"
      >
        {/* Header (No eyebrow pill above H2) */}
        <div className="flex items-start justify-between gap-4 border-b border-[#0F172A]/[0.06] px-5 pt-5 pb-4 sm:px-7 sm:pt-6 dark:border-white/[0.08]">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2
                id="import-modal-title"
                className="font-display text-2xl font-extrabold text-[#0F172A] sm:text-3xl dark:text-white"
              >
                {t.importModal.title}
              </h2>
              {fileName && (
                <span className="ns-well inline-flex max-w-xs items-center truncate rounded-md px-2.5 py-0.5 font-mono-tech text-[11px] text-[#475569] dark:text-[#CBD5E1]">
                  {fileName}
                </span>
              )}
            </div>
            <p className="mt-1 text-xs font-medium text-[#475569] dark:text-[#B3B4BD]">
              {inStagingView ? `${rows.length} ${t.importModal.rowsDetectedPrefix} ` : ''}
              {t.importModal.subtitle}
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              if (isParsing) {
                cancelActiveParsing(true)
              } else {
                onClose()
              }
            }}
            disabled={isSaving}
            aria-label={t.importModal.closeAria}
            className="ns-press inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#EEF2F6] text-[#475569] hover:bg-[#E2E5EC] hover:text-[#0F172A] disabled:opacity-50 sm:h-10 sm:w-10 dark:bg-[#0F131B] dark:text-[#B3B4BD] dark:hover:text-white"
          >
            <FontAwesomeIcon icon={faXmark} className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 sm:px-7">
          {errorMsg && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2.5 rounded-2xl border border-[#B23850]/30 bg-[#FDF2F4] px-4 py-3 text-xs font-bold text-[#9F2B42] dark:border-[#F4728A]/30 dark:bg-[#2B171D] dark:text-[#FDA4AF]"
            >
              <FontAwesomeIcon
                icon={faTriangleExclamation}
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              <span>{errorMsg}</span>
            </div>
          )}

          {isParsing ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <div className="w-full max-w-md">
                <p className="text-sm font-bold text-[#0F172A] dark:text-white">
                  {progressLabel || t.importModal.processingFile}
                </p>
                <p className="mt-1 font-mono-tech text-xs text-[#475569] dark:text-[#B3B4BD]">
                  {fileName}
                </p>
                <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-[#DCE6F2] dark:bg-[#122846]">
                  <div
                    className="h-full rounded-full bg-[#0B3D91] transition-all dark:bg-[#00A3D9]"
                    style={{ width: `${Math.max(6, progress)}%` }}
                  />
                </div>
                <p className="mt-2 text-xs font-semibold tabular-nums text-[#475569] dark:text-[#B3B4BD]">
                  {progress}% • {t.importModal.offlineProgressSuffix}
                </p>
              </div>
            </div>
          ) : !inStagingView ? (
            <div className="space-y-4">
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault()
                  const dropped = e.dataTransfer.files?.[0]
                  if (dropped) void handleFileChange(dropped)
                }}
                className="ns-well flex flex-col items-center justify-center rounded-[24px] border-2 border-dashed border-[#0B3D91]/25 px-6 py-12 text-center dark:border-[#00A3D9]/30"
              >
                <div className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-[#E6ECFB] text-[#0B3D91] dark:bg-[#122846] dark:text-[#00A3D9]">
                  <FontAwesomeIcon icon={faFileImport} className="h-6 w-6" aria-hidden="true" />
                </div>
                <p className="font-display mt-4 text-xl font-extrabold text-[#07152A] dark:text-white">
                  {t.importModal.dropTitle}
                </p>
                <p className="mt-1 text-xs font-medium text-[#475569] dark:text-[#94A3B8]">
                  {t.importModal.dropSub}
                </p>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv,.pdf,.jpg,.jpeg,.png,.webp"
                  className="sr-only"
                  id="netsplit-import-file"
                  onChange={(e) => {
                    const picked = e.target.files?.[0]
                    if (picked) void handleFileChange(picked)
                  }}
                />
                <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                  <label
                    htmlFor="netsplit-import-file"
                    className="ns-press inline-flex min-h-11 items-center gap-2 rounded-full bg-[#07152A] px-6 text-xs font-bold text-white hover:bg-[#0B3D91] dark:bg-[#00A3D9] dark:text-[#07152A] dark:hover:bg-[#38BDF8]"
                  >
                    <FontAwesomeIcon icon={faFileImport} className="h-3.5 w-3.5" aria-hidden="true" />
                    {t.importModal.pickFile}
                  </label>
                  <button
                    type="button"
                    onClick={addManualRow}
                    className="ns-press inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[#07152A]/12 bg-white px-5 text-xs font-semibold text-[#07152A] hover:bg-[#EEF6FF] dark:border-[#85CED1]/16 dark:bg-[#0E2038] dark:text-white"
                  >
                    <FontAwesomeIcon icon={faPlus} className="h-3.5 w-3.5" aria-hidden="true" />
                    {t.importModal.manualTable}
                  </button>
                </div>
              </div>

              {/* Single crisp format hint line (replaces 3 technical OCR boxes) */}
              <p className="text-center text-xs font-medium text-[#475569] dark:text-[#B3B4BD]">
                {t.importModal.formatHintLine}
              </p>
            </div>
          ) : (
            <div className="space-y-3.5">
              {parseResult?.warnings && parseResult.warnings.length > 0 && (
                <div className="rounded-2xl border border-[#F59E0B]/30 bg-[#FFFBEB] px-4 py-3 text-xs font-semibold text-[#92400E] dark:border-[#FBBF24]/30 dark:bg-[#262013] dark:text-[#FCD34D]">
                  {parseResult.warnings.map((w, i) => (
                    <p key={i}>{w}</p>
                  ))}
                </div>
              )}

              {/* Staging Control Strip */}
              <div className="ns-well flex flex-col gap-3 rounded-2xl px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex min-h-9 items-center gap-2.5 text-xs font-bold text-[#0F172A] dark:text-white">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={toggleSelectAll}
                      className="h-4.5 w-4.5 rounded accent-[#0F172A] dark:accent-[#2563EB]"
                    />
                    <span>
                      {t.importModal.selectAll} ({selectedRows.length} / {rows.length}{' '}
                      {t.importModal.selectedOf})
                    </span>
                  </label>

                  {duplicateCount > 0 && (
                    <span className="inline-flex items-center gap-1.5 rounded-md border border-[#B23850]/25 bg-[#FDF2F4] px-2.5 py-0.5 text-[11px] font-bold text-[#B23850] dark:border-[#F4728A]/25 dark:bg-[#2B171D] dark:text-[#FDA4AF]">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#B23850]" aria-hidden="true" />
                      {duplicateCount} {t.importModal.duplicatesFound}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={includeInstitution}
                    onClick={() => setIncludeInstitution((v) => !v)}
                    className="inline-flex items-center gap-3 text-right"
                  >
                    <span className="text-left sm:text-right">
                      <span className="block text-xs font-bold text-[#0F172A] dark:text-white">
                        {t.importModal.includeInstTitle}
                      </span>
                      <span className="block text-[10.5px] font-medium text-[#475569] dark:text-[#B3B4BD]">
                        {t.importModal.includeInstSub}
                      </span>
                    </span>
                    <span
                      aria-hidden="true"
                      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
                        includeInstitution
                          ? 'bg-[#0B3D91] dark:bg-[#00A3D9]'
                          : 'bg-[#CBD5E1] dark:bg-[#1B3556]'
                      }`}
                    >
                      <span
                        className={`inline-block h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                          includeInstitution ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </span>
                  </button>

                  <div className="flex items-center gap-1.5">
                    {(parseResult?.rawText || parseResult?.previewDataUrl) && (
                      <button
                        type="button"
                        onClick={() => setShowRawPreview((v) => !v)}
                        className="inline-flex h-9 items-center rounded-full border border-[#0F172A]/10 bg-white px-3 text-[11px] font-bold text-[#475569] hover:text-[#0F172A] dark:border-white/12 dark:bg-[#151A23] dark:text-[#CBD5E1]"
                      >
                        {showRawPreview ? t.importModal.hideRaw : t.importModal.showRaw}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={resetUploader}
                      className="inline-flex h-9 items-center rounded-full border border-[#0F172A]/10 bg-white px-3 text-[11px] font-bold text-[#475569] hover:text-[#0F172A] dark:border-white/12 dark:bg-[#151A23] dark:text-[#CBD5E1]"
                    >
                      {t.importModal.changeFile}
                    </button>
                  </div>
                </div>
              </div>

              {showRawPreview && parseResult && (
                <div className="ns-well grid grid-cols-1 gap-4 rounded-2xl p-3.5 md:grid-cols-2">
                  {parseResult.previewDataUrl && (
                    <div>
                      <p className="mb-1.5 text-xs font-bold text-[#0F172A] dark:text-white">
                        {t.importModal.rawImageTitle}
                      </p>
                      <img
                        src={parseResult.previewDataUrl}
                        alt={t.importModal.rawImageTitle}
                        width={600}
                        height={400}
                        className="max-h-48 w-auto rounded-xl border border-[#0F172A]/10 object-contain"
                      />
                    </div>
                  )}
                  {parseResult.rawText && (
                    <div>
                      <p className="mb-1.5 text-xs font-bold text-[#0F172A] dark:text-white">
                        {t.importModal.rawTextTitle}
                      </p>
                      <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded-xl bg-white p-3 font-mono-tech text-[11px] text-[#0F172A] dark:bg-[#151A23] dark:text-[#CBD5E1]">
                        {parseResult.rawText}
                      </pre>
                    </div>
                  )}
                </div>
              )}

              {/* Single Hairline Spreadsheet Table Container */}
              <div className="overflow-hidden rounded-2xl border border-[#0F172A]/10 dark:border-white/10">
                {/* Desktop Column Headers */}
                <div
                  className={`hidden gap-2.5 border-b border-[#0F172A]/[0.06] bg-[#F8FAFC] px-3 py-2 text-[10.5px] font-bold tracking-[0.05em] text-[#475569] uppercase md:grid dark:border-white/[0.08] dark:bg-white/[0.02] dark:text-[#94A3B8] ${gridColsClass}`}
                >
                  <span className="text-center">{t.importModal.colSelect}</span>
                  <span>{t.importModal.colName}</span>
                  {includeInstitution && <span>{t.importModal.colInst}</span>}
                  <span>{t.importModal.colWa}</span>
                  <span>{t.importModal.colStatus}</span>
                  <span className="sr-only">{t.importModal.removeRowAria}</span>
                </div>

                {/* Hairline Divided Staging Rows */}
                <div className="divide-y divide-[#0F172A]/[0.06] dark:divide-white/[0.07]">
                  {rows.map((row) => {
                    const dupReason = duplicateReasons.get(row.tempId)
                    const isDup = Boolean(dupReason)
                    return (
                      <div
                        key={row.tempId}
                        className={`grid grid-cols-1 items-center gap-2 px-3 py-2 transition-colors ${
                          isDup
                            ? 'bg-[#FDF2F4]/65 dark:bg-[#2B171D]/45'
                            : row.selected
                              ? 'bg-white dark:bg-[#151A23]'
                              : 'bg-[#F8FAFC] opacity-65 dark:bg-[#0F131B]/60'
                        } ${gridColsClass}`}
                      >
                        <div className="flex items-center justify-between md:justify-center">
                          <input
                            type="checkbox"
                            checked={row.selected}
                            onChange={(e) => updateRow(row.tempId, { selected: e.target.checked })}
                            aria-label={`${language === 'en' ? 'Select' : 'Pilih'} ${row.fullName || ''}`}
                            className="h-4.5 w-4.5 rounded accent-[#0F172A] dark:accent-[#2563EB]"
                          />
                          <span className="md:hidden">
                            {isDup ? (
                              <span className="inline-flex items-center gap-1 rounded-md bg-[#FDF2F4] px-2 py-0.5 text-[11px] font-bold text-[#B23850] dark:bg-[#2B171D] dark:text-[#FDA4AF]">
                                • {dupReason}
                              </span>
                            ) : row.selected ? (
                              <span className="inline-flex items-center gap-1 rounded-md bg-[#ECFDF5] px-2 py-0.5 text-[11px] font-bold text-[#047857] dark:bg-[#132A22] dark:text-[#34D399]">
                                • {t.importModal.statusReady}
                              </span>
                            ) : (
                              <span className="inline-flex rounded-md bg-[#EEF2F6] px-2 py-0.5 text-[11px] font-semibold text-[#475569] dark:bg-[#1E2634] dark:text-[#94A3B8]">
                                {t.importModal.statusSkipped}
                              </span>
                            )}
                          </span>
                        </div>

                        <input
                          type="text"
                          value={row.fullName}
                          placeholder={t.importModal.placeholderName}
                          aria-label={t.importModal.colName}
                          onChange={(e) => updateRow(row.tempId, { fullName: e.target.value })}
                          className="h-9 w-full rounded-lg border border-[#0F172A]/8 bg-[#F8FAFC] px-2.5 text-sm font-bold text-[#0F172A] focus:bg-white dark:border-white/10 dark:bg-[#0F131B] dark:text-white dark:focus:bg-[#151A23]"
                        />

                        {includeInstitution && (
                          <input
                            type="text"
                            value={row.divisionOrRoom}
                            placeholder={t.importModal.placeholderInst}
                            aria-label={t.importModal.colInst}
                            onChange={(e) =>
                              updateRow(row.tempId, { divisionOrRoom: e.target.value })
                            }
                            className="h-9 w-full rounded-lg border border-[#0F172A]/8 bg-[#F8FAFC] px-2.5 text-xs font-medium text-[#475569] focus:bg-white dark:border-white/10 dark:bg-[#0F131B] dark:text-[#CBD5E1] dark:focus:bg-[#151A23]"
                          />
                        )}

                        <input
                          type="text"
                          value={row.whatsapp}
                          placeholder={t.importModal.placeholderWa}
                          aria-label={t.importModal.colWa}
                          onChange={(e) => updateRow(row.tempId, { whatsapp: e.target.value })}
                          onBlur={(e) =>
                            updateRow(row.tempId, { whatsapp: normalizeWhatsapp(e.target.value) })
                          }
                          className="h-9 w-full rounded-lg border border-[#0F172A]/8 bg-[#F8FAFC] px-2.5 font-mono-tech text-xs text-[#0F172A] focus:bg-white dark:border-white/10 dark:bg-[#0F131B] dark:text-white dark:focus:bg-[#151A23]"
                        />

                        <div className="hidden md:block">
                          {isDup ? (
                            <span
                              title={dupReason}
                              className="inline-flex max-w-full items-center gap-1.5 truncate rounded-md border border-[#B23850]/25 bg-[#FDF2F4] px-2 py-0.5 text-[11px] font-bold text-[#B23850] dark:border-[#F4728A]/25 dark:bg-[#2B171D] dark:text-[#FDA4AF]"
                            >
                              <span
                                className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#B23850]"
                                aria-hidden="true"
                              />
                              <span className="truncate">{t.importModal.statusDuplicate}</span>
                            </span>
                          ) : row.selected ? (
                            <span className="inline-flex items-center gap-1.5 rounded-md bg-[#ECFDF5] px-2 py-0.5 text-[11px] font-bold text-[#047857] dark:bg-[#132A22] dark:text-[#34D399]">
                              <span
                                className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#10B981]"
                                aria-hidden="true"
                              />
                              {t.importModal.statusReady}
                            </span>
                          ) : (
                            <span className="inline-flex rounded-md bg-[#EEF2F6] px-2 py-0.5 text-[11px] font-semibold text-[#475569] dark:bg-[#1E2634] dark:text-[#94A3B8]">
                              {t.importModal.statusSkipped}
                            </span>
                          )}
                        </div>

                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={() => removeRow(row.tempId)}
                            aria-label={`${t.importModal.removeRowAria} ${row.fullName || ''}`}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-full text-[#475569] hover:bg-[#FDF2F4] hover:text-[#B23850] dark:text-[#94A3B8] dark:hover:bg-[#2B171D] dark:hover:text-[#FDA4AF]"
                          >
                            <FontAwesomeIcon icon={faTrash} className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>

                {/* Integrated Add Row Footer Strip */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#0F172A]/[0.06] bg-[#F8FAFC] px-3 py-2.5 dark:border-white/[0.08] dark:bg-white/[0.02]">
                  <button
                    type="button"
                    onClick={addManualRow}
                    className="ns-press inline-flex min-h-9 items-center gap-1.5 rounded-full bg-[#E6ECFB] px-3.5 text-xs font-bold text-[#0B3D91] hover:bg-[#D5E1FA] dark:bg-[#122846] dark:text-[#00A3D9]"
                  >
                    {t.importModal.addManualRow}
                  </button>
                  <span className="text-[11px] font-medium text-[#475569] dark:text-[#B3B4BD]">
                    {t.importModal.formatHintLine}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#0F172A]/[0.06] px-5 py-4 sm:px-7 dark:border-white/[0.08]">
          <p className="text-xs font-medium text-[#475569] dark:text-[#B3B4BD]">
            {selectedInvalidCount > 0 ? (
              <span className="font-bold text-[#B23850] dark:text-[#FDA4AF]">
                {t.importModal.invalidNamesPrefix} {selectedInvalidCount}{' '}
                {t.importModal.invalidNamesSuffix}
              </span>
            ) : (
              <span>
                {selectedRows.length} {t.importModal.readyToSaveNote}
              </span>
            )}
          </p>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                if (isParsing) {
                  cancelActiveParsing(false)
                } else {
                  onClose()
                }
              }}
              disabled={isSaving}
              className="ns-press inline-flex min-h-11 items-center rounded-full border border-[#07152A]/12 bg-white px-5 text-xs font-bold text-[#07152A] hover:bg-[#EEF6FF] disabled:opacity-50 dark:border-[#85CED1]/16 dark:bg-[#0A1A30] dark:text-white"
            >
              {t.importModal.cancel}
            </button>
            <button
              type="button"
              onClick={() => void handleSaveSelected()}
              disabled={
                isParsing || isSaving || selectedRows.length === 0 || selectedInvalidCount > 0
              }
              className="ns-press ns-disabled-btn inline-flex min-h-11 items-center rounded-full bg-[#07152A] px-6 text-xs font-bold text-white hover:bg-[#0B3D91] dark:bg-[#00A3D9] dark:text-[#07152A] dark:hover:bg-[#38BDF8]"
            >
              {isSaving
                ? t.importModal.saving
                : `${t.importModal.saveSelected} (${selectedRows.length})`}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}
