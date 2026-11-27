import * as pdfjsLib from 'pdfjs-dist'
import type { StagingMemberRow } from '../types'
import { generateId, normalizeWhatsapp } from './format'

const PDF_WORKER_SRC = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).toString()

const PDF_OPEN_TIMEOUT_MS = 10_000

export interface ActivePdfTaskHandle {
  destroy: () => Promise<void> | void
}

export interface ParseFileOptions {
  isCancelled?: () => boolean
  onRegisterPdfTask?: (task: ActivePdfTaskHandle | null) => void
}

export class ParseCancelledError extends Error {
  constructor() {
    super('PARSE_CANCELLED')
    this.name = 'ParseCancelledError'
  }
}

function configurePdfWorkerSrc() {
  if (typeof window !== 'undefined') {
    pdfjsLib.GlobalWorkerOptions.workerPort = null
    pdfjsLib.GlobalWorkerOptions.workerSrc = PDF_WORKER_SRC
  }
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error(message))
    }, timeoutMs)

    promise.then(
      (value) => {
        window.clearTimeout(timer)
        resolve(value)
      },
      (err) => {
        window.clearTimeout(timer)
        reject(err)
      },
    )
  })
}

function enhanceCanvasForOcr(canvas: HTMLCanvasElement): string {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) {
    throw new Error('Browser tidak mendukung HTML5 Canvas 2D.')
  }
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const data = imageData.data
  const contrastFactor = 1.65
  for (let i = 0; i < data.length; i += 4) {
    const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]
    const contrasted = Math.max(0, Math.min(255, (gray - 128) * contrastFactor + 128))
    data[i] = contrasted
    data[i + 1] = contrasted
    data[i + 2] = contrasted
  }
  ctx.putImageData(imageData, 0, 0)
  return canvas.toDataURL('image/png')
}

export interface ParseResult {
  rows: StagingMemberRow[]
  rawText?: string
  previewDataUrl?: string
  fileType: 'spreadsheet' | 'pdf' | 'image'
  warnings: string[]
}

const PHONE_REGEX = /(?:\+?62|0)[\s.-]?8[0-9]{1,3}(?:[\s.-]?[0-9]{2,5}){2,4}/g

// Comprehensive blacklist of project divisions, schedule headers, and recap labels (case-insensitive)
const BLACKLIST_NAME_REGEX =
  /\b(hse|mep|qs|qc|qa|struktur|arsitek|arsitektur|survey|surveyor|logistik|gudang|admin|engineering|eng|k3|sipil|pelaksana|lapangan|operasional|divisi|daftar|total|jumlah|shift|pagi|sore|off|no|nama|pkl|masuk|libur|keterangan|rekap|hari|tanggal)\b/i

const BLACKLIST_LINE_PREFIX_REGEX =
  /^\s*(hse\b|mep\b|qs\b|qc\b|qa\b|struktur\b|arsitek\b|arsitektur\b|survey\b|surveyor\b|logistik\b|gudang\b|admin\b|engineering\b|eng\b|k3\b|sipil\b|pelaksana\b|lapangan\b|operasional\b|divisi\b|daftar\b|total\b|jumlah\b|shift\b|pagi\b|sore\b|off\b|no\.?\b|nama\b|pkl\b|masuk\b|libur\b|keterangan\b|rekap\b|hari\b|tanggal\b|jadwal\b|periode\b|bulan\b|senin\b|selasa\b|rabu\b|kamis\b|jumat\b|sabtu\b|minggu\b)/i

// Common Indonesian school/campus prefixes for separating combined PDF/OCR lines
const INSTITUTION_START_REGEX =
  /\b(SMK\s*N?\s*\d*|SMA\s*N?\s*\d*|MAN\s*\d*|Politeknik|Polines|Polinema|Polban|Universitas|Univ\.?|Institut|STMIK|STIKOM|Akademi|UGM|UNDIP|UNNES|UDINUS|UPGRIS|USM|UNISSULA|UNS|UI|ITB|ITS|IPB|UNY|UMY|UII|UAD|UNAIR|UB|UPI|TELKOM|Binus)\b/i

// Daily shift schedule codes (single-letter or keyword markers + day numbers 1-31)
const SHIFT_CODE_TOKEN_REGEX = /^(p|s|m|l|i|a|c|h|v|x|off|pagi|sore|malam|libur|cuti|izin|sakit|masuk|survey|-|\/|\d{1,2})$/i

// Detects a sequence of daily shift codes starting in the middle or end of an institution string
const INLINE_SHIFT_SEQUENCE_REGEX =
  /(?:[,;|/]\s*|\s+)(?:(?:P|S|M|L|I|A|OFF)(?:[\s,;|/-]+(?:P|S|M|L|I|A|OFF))+).*$/i

// Detects trailing single shift letter/keyword separated by comma/pipe or space at the end
const TRAILING_SINGLE_SHIFT_REGEX = /(?:[,;|/]\s*(?:P|S|M|L|I|A|OFF)|\s+OFF|\s+[PSMLIA])$/i

// Date column headers (1..31, Tgl, Tanggal, Hari, etc.) that must never be merged into name or institution
const DATE_OR_SCHEDULE_HEADER_REGEX =
  /^(\d{1,2}|tgl\.?\s*\d*|tanggal\s*\d*|hari|senin|selasa|rabu|kamis|jumat|sabtu|minggu|shift|pagi|sore|off|libur|masuk|rekap|total|jumlah|keterangan)$/i

export function cleanLeadingNumbering(raw: string): string {
  let text = raw.replace(/\u00A0/g, ' ').trim()
  // Repeatedly strip leading ordinal numbers like "1 Nahda...", "02. Reina", "3) Budi", "1 | Nahda"
  for (let pass = 0; pass < 3; pass++) {
    const next = text
      .replace(/^\s*\d{1,3}\s*(?:[.)\]:|-]+\s*|\s+(?=[A-Za-z]))/, '')
      .replace(/^[-:|/.,\s]+/, '')
      .trim()
    if (next === text) break
    text = next
  }
  return text.replace(/\s+/g, ' ').trim()
}

export function stripTrailingScheduleNoise(text: string): string {
  let cleaned = text.replace(/\u00A0/g, ' ').trim()
  if (!cleaned) return ''

  // First cut off any inline multi-token shift schedule stream (e.g. ", S OFF P OFF S P...")
  cleaned = cleaned.replace(INLINE_SHIFT_SEQUENCE_REGEX, '').trim()

  // Walk backward and strip trailing shift/day tokens (e.g. "P S OFF 12 13")
  const words = cleaned.split(/\s+/)
  let end = words.length
  let strippedCount = 0
  while (end > 1 && SHIFT_CODE_TOKEN_REGEX.test(words[end - 1].replace(/^[,;|]+|[,;|]+$/g, ''))) {
    end -= 1
    strippedCount += 1
  }

  if (strippedCount >= 2) {
    cleaned = words.slice(0, end).join(' ').trim()
  } else if (
    strippedCount === 1 &&
    /^(off|libur|pagi|sore|survey|p|s|m|l|i|a|\d+)$/i.test(
      words[words.length - 1].replace(/^[,;|]+|[,;|]+$/g, ''),
    )
  ) {
    cleaned = words.slice(0, end).join(' ').trim()
  }

  // Strip lingering trailing single shift marker or punctuation
  cleaned = cleaned
    .replace(TRAILING_SINGLE_SHIFT_REGEX, '')
    .replace(/[,;|/-]+\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim()

  return cleaned
}

export function isValidPersonName(rawName: string): boolean {
  const cleaned = cleanLeadingNumbering(stripTrailingScheduleNoise(rawName))
  if (!cleaned) return false

  // Reject project divisions, schedule headers, and recap keywords
  if (BLACKLIST_NAME_REGEX.test(cleaned)) return false

  const letters = (cleaned.match(/[A-Za-z]/g) ?? []).length
  const digits = (cleaned.match(/[0-9]/g) ?? []).length
  const nonSpace = cleaned.replace(/\s/g, '').length

  // Minimum 3 alphabetic characters
  if (letters < 3) return false

  // Reject digit-dominated strings
  if (digits > 0 && digits >= letters) return false
  if (nonSpace > 0 && letters / nonSpace < 0.65) return false

  // Reject pure shift-code sequences
  const tokens = cleaned.split(/\s+/).filter(Boolean)
  if (tokens.every((t) => SHIFT_CODE_TOKEN_REGEX.test(t) || t.length <= 1)) {
    return false
  }

  // Reject non-person single-word labels
  if (
    tokens.length === 1 &&
    /^(hadir|izin|sakit|alfa|absen|catatan|bulan|tahun|ruang|proyek|kontraktor|konsultan|intern|magang)$/i.test(
      tokens[0],
    )
  ) {
    return false
  }

  return true
}

export function cleanInstitutionText(raw: string): string {
  const normalized = raw.replace(/\u00A0/g, ' ').replace(/\s+/g, ' ').trim()
  if (!normalized) return ''

  // Split by comma/semicolon/pipe and keep only the first clean school/institution part(s)
  const parts = normalized
    .split(/[,;|]+/)
    .map((part) => stripTrailingScheduleNoise(part))
    .filter((part) => {
      if (!part) return false
      const tokens = part.split(/\s+/).filter(Boolean)
      // Drop any part made solely of shift codes or numbers
      if (tokens.every((t) => SHIFT_CODE_TOKEN_REGEX.test(t))) return false
      // Drop pure project-division / schedule keyword labels
      if (BLACKLIST_NAME_REGEX.test(part) && !INSTITUTION_START_REGEX.test(part)) return false
      const letters = (part.match(/[A-Za-z]/g) ?? []).length
      return letters >= 2
    })

  if (parts.length === 0) return ''

  // Take the clean institution name (usually the first part before daily shift columns)
  const cleaned = stripTrailingScheduleNoise(parts[0])
  if (!cleaned) return ''
  return cleaned.slice(0, 80)
}

function detectColumns(headers: string[]) {
  const normalized = headers.map((h) => h.trim().toLowerCase())
  const findIdx = (patterns: RegExp[]) =>
    normalized.findIndex((h) => patterns.some((p) => p.test(h)))

  return {
    fullName: findIdx([
      /^nama(\s+lengkap|\s+peserta|\s+siswa|\s+mahasiswa|\s+pkl)?$/,
      /full\s*name/,
      /peserta/,
      /anggota/,
      /^name$/,
    ]),
    whatsapp: findIdx([
      /wa\b/,
      /whatsapp/,
      /hp\b/,
      /handphone/,
      /telp/,
      /telepon/,
      /phone/,
      /kontak/,
      /nomor\s*(hp|wa|telp)/,
    ]),
    divisionOrRoom: findIdx([
      /asal/,
      /sekolah/,
      /kampus/,
      /instansi/,
      /universitas/,
      /politeknik/,
      /smk/,
      /prodi/,
      /jurusan/,
    ]),
  }
}

function isLikelyPhone(text: string): boolean {
  const digits = text.replace(/\D/g, '')
  if (digits.length < 9 || digits.length > 15) return false
  return digits.startsWith('08') || digits.startsWith('628') || digits.startsWith('8')
}

function splitNameAndInstitution(rawText: string): { name: string; institution: string } {
  const trimmed = stripTrailingScheduleNoise(cleanLeadingNumbering(rawText))
  const match = INSTITUTION_START_REGEX.exec(trimmed)
  if (match && match.index > 2) {
    const namePart = trimmed.slice(0, match.index).replace(/[-,|/]+$/, '').trim()
    const instPart = trimmed.slice(match.index).trim()
    return {
      name: cleanLeadingNumbering(namePart),
      institution: cleanInstitutionText(instPart),
    }
  }
  return { name: trimmed, institution: '' }
}

export function parseStructuredLinesToStagingRows(lines: string[]): StagingMemberRow[] {
  const rows: StagingMemberRow[] = []

  for (const rawLine of lines) {
    const line = rawLine.replace(/\u00A0/g, ' ').replace(/\s+/g, ' ').trim()
    if (!line || line.length < 3) continue

    // Drop lines starting with blacklisted division/header/recap keywords
    if (BLACKLIST_LINE_PREFIX_REGEX.test(line)) continue

    // Drop lines dominated by digits (e.g. "13 13 12 13 14" or day headers "1 2 3 ... 31")
    const lineLetters = (line.match(/[A-Za-z]/g) ?? []).length
    const lineDigits = (line.match(/[0-9]/g) ?? []).length
    if (lineLetters < 3) continue
    if (lineDigits > lineLetters * 1.5 && !PHONE_REGEX.test(line)) {
      PHONE_REGEX.lastIndex = 0
      continue
    }
    PHONE_REGEX.lastIndex = 0

    // Extract optional phone number
    const phoneMatches = line.match(PHONE_REGEX)
    const rawPhone = phoneMatches?.[0] ?? ''
    const whatsapp = rawPhone ? normalizeWhatsapp(rawPhone) : ''

    let working = line
    if (rawPhone) {
      working = working.replace(rawPhone, ' | ')
    }
    working = working.replace(
      /\b\d{4}[-/]\d{1,2}[-/]\d{1,2}\b|\b\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}\b/g,
      ' | ',
    )

    // Cut off trailing daily shift sequences before segmenting
    working = cleanLeadingNumbering(working)

    const rawSegments = working
      .split(/[\t|;]+|\s{2,}|\s-\s/)
      .map((s) => s.replace(/^[-:|/]+|[-:|/]+$/g, '').trim())
      .filter((s) => s.length > 0 && !/^\d+$/.test(s))

    // Stop collecting segments as soon as shift-code columns start
    const meaningfulSegments: string[] = []
    for (const seg of rawSegments) {
      const cleanedSeg = stripTrailingScheduleNoise(seg)
      if (!cleanedSeg) continue
      const tokens = cleanedSeg.split(/\s+/).filter(Boolean)
      if (tokens.every((t) => SHIFT_CODE_TOKEN_REGEX.test(t))) {
        // Once we hit schedule cells after already capturing name/school, stop reading columns
        if (meaningfulSegments.length > 0) break
        continue
      }
      meaningfulSegments.push(cleanedSeg)
    }

    if (meaningfulSegments.length === 0) continue

    let fullName = ''
    let divisionOrRoom = ''

    for (let i = 0; i < meaningfulSegments.length; i++) {
      const seg = meaningfulSegments[i]
      const split = splitNameAndInstitution(seg)
      if (isValidPersonName(split.name)) {
        fullName = cleanLeadingNumbering(split.name)
        if (split.institution) {
          divisionOrRoom = split.institution
        } else {
          // Pick ONLY the next valid school/institution segment, never merge shift/date columns
          for (let j = i + 1; j < meaningfulSegments.length; j++) {
            const candidateInst = cleanInstitutionText(meaningfulSegments[j])
            if (candidateInst) {
              divisionOrRoom = candidateInst
              break
            }
          }
        }
        break
      }
    }

    if (!isValidPersonName(fullName)) continue

    rows.push({
      tempId: generateId(),
      selected: true,
      fullName: fullName.slice(0, 80),
      whatsapp,
      divisionOrRoom,
      sourceHint: line.slice(0, 90),
    })
  }

  return rows
}

export async function parseSpreadsheetFile(file: File): Promise<ParseResult> {
  const XLSX = await import('xlsx')
  const buffer = await file.arrayBuffer()
  const workbook = XLSX.read(buffer, { type: 'array', cellDates: false })
  const firstSheetName = workbook.SheetNames[0]
  if (!firstSheetName) {
    throw new Error('File Excel/CSV tidak memiliki lembar kerja yang dapat dibaca.')
  }

  const sheet = workbook.Sheets[firstSheetName]
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    raw: false,
    defval: '',
  })

  const nonEmptyRows = matrix.filter(
    (row) => Array.isArray(row) && row.some((cell) => String(cell ?? '').trim() !== ''),
  )

  if (nonEmptyRows.length === 0) {
    return {
      rows: [],
      fileType: 'spreadsheet',
      warnings: ['Lembar kerja kosong. Anda dapat menambahkan baris secara manual di tabel staging.'],
    }
  }

  // Locate header row within first 12 rows
  let headerRowIdx = -1
  let mapping = {
    fullName: -1,
    whatsapp: -1,
    divisionOrRoom: -1,
  }
  let excludedDateColIndices = new Set<number>()

  const scanLimit = Math.min(12, nonEmptyRows.length)
  for (let i = 0; i < scanLimit; i++) {
    const candidateHeaders = nonEmptyRows[i].map((c) => String(c ?? ''))
    const detected = detectColumns(candidateHeaders)
    if (detected.fullName !== -1) {
      headerRowIdx = i
      mapping = detected
      excludedDateColIndices = new Set(
        candidateHeaders
          .map((h, idx) => (DATE_OR_SCHEDULE_HEADER_REGEX.test(h.trim()) ? idx : -1))
          .filter((idx) => idx !== -1),
      )
      break
    }
  }

  const warnings: string[] = []
  const stagingRows: StagingMemberRow[] = []

  if (headerRowIdx !== -1) {
    const dataRows = nonEmptyRows.slice(headerRowIdx + 1)
    for (const row of dataRows) {
      const cells = row.map((c) => String(c ?? '').trim())
      const rawNameCell = mapping.fullName !== -1 ? (cells[mapping.fullName] ?? '') : ''

      // Skip recap/division rows where the first non-empty cell or name cell is blacklisted
      const firstNonEmpty = cells.find((c) => c !== '') ?? ''
      if (BLACKLIST_LINE_PREFIX_REGEX.test(firstNonEmpty)) {
        continue
      }

      const split = splitNameAndInstitution(rawNameCell)
      const cleanName = cleanLeadingNumbering(split.name)
      if (!isValidPersonName(cleanName)) {
        continue
      }

      const rawWa =
        mapping.whatsapp !== -1 && !excludedDateColIndices.has(mapping.whatsapp)
          ? (cells[mapping.whatsapp] ?? '')
          : ''
      const fallbackWa =
        rawWa ||
        cells.find((c, idx) => !excludedDateColIndices.has(idx) && isLikelyPhone(c)) ||
        ''
      const normalizedWa = normalizeWhatsapp(fallbackWa)

      const rawInst =
        mapping.divisionOrRoom !== -1 && !excludedDateColIndices.has(mapping.divisionOrRoom)
          ? (cells[mapping.divisionOrRoom] ?? '')
          : ''
      const divisionOrRoom = cleanInstitutionText(rawInst) || split.institution

      stagingRows.push({
        tempId: generateId(),
        selected: true,
        fullName: cleanName.slice(0, 80),
        whatsapp: normalizedWa,
        divisionOrRoom,
      })
    }
  } else {
    warnings.push(
      'Header kolom "Nama" tidak terdeteksi otomatis. Baris diproses dengan filter jadwal PKL dan deteksi nama.',
    )
    const flattenedLines = nonEmptyRows.map((row) => {
      // Only collect non-shift, non-day cells before schedule columns start
      const kept: string[] = []
      for (const rawCell of row) {
        const cell = String(rawCell ?? '').trim()
        if (!cell) continue
        if (SHIFT_CODE_TOKEN_REGEX.test(cell)) {
          if (kept.length >= 1) break
          continue
        }
        kept.push(cell)
        if (kept.length >= 3) break
      }
      return kept.join(' | ')
    })
    stagingRows.push(...parseStructuredLinesToStagingRows(flattenedLines))
  }

  if (stagingRows.length === 0) {
    warnings.push(
      'Tidak ditemukan baris nama peserta yang valid setelah menyaring divisi proyek, header, dan rekap jadwal. Anda dapat menambah baris secara manual.',
    )
  }

  return {
    rows: stagingRows,
    fileType: 'spreadsheet',
    warnings,
  }
}

async function recognizeCanvasWithOcr(
  canvas: HTMLCanvasElement,
  onProgress?: (percent: number, label: string) => void,
  options?: ParseFileOptions,
  progressRange: { start: number; end: number } = { start: 20, end: 90 },
): Promise<string> {
  const assertActive = () => {
    if (options?.isCancelled?.()) throw new ParseCancelledError()
  }

  assertActive()
  onProgress?.(progressRange.start, 'Menyiapkan mesin OCR offline (ind+eng)...')

  const tesseractMod = await import('tesseract.js')
  assertActive()

  const createWorkerFn =
    tesseractMod.createWorker ??
    (tesseractMod as unknown as { default?: { createWorker?: typeof tesseractMod.createWorker } })
      .default?.createWorker
  if (!createWorkerFn) {
    throw new Error('Mesin OCR Tesseract tidak dapat dimuat di browser ini.')
  }

  const span = Math.max(5, progressRange.end - progressRange.start)
  const worker = await createWorkerFn('ind+eng', 1, {
    logger: (msg) => {
      if (options?.isCancelled?.()) return
      if (typeof msg.progress === 'number') {
        const mapped = Math.min(
          progressRange.end,
          progressRange.start + Math.round(msg.progress * span),
        )
        const statusText =
          msg.status === 'recognizing text'
            ? 'Membaca teks dari gambar...'
            : msg.status === 'loading language traineddata'
              ? 'Memuat kamus bahasa Indonesia & Inggris...'
              : 'Menjalankan proses OCR offline...'
        onProgress?.(mapped, statusText)
      }
    },
  })

  if (options?.isCancelled?.()) {
    await worker.terminate().catch(() => {})
    throw new ParseCancelledError()
  }

  options?.onRegisterPdfTask?.({
    destroy: () => {
      void worker.terminate().catch(() => {})
    },
  })

  try {
    const { data } = await worker.recognize(canvas)
    assertActive()
    return data.text ?? ''
  } finally {
    options?.onRegisterPdfTask?.(null)
    await worker.terminate().catch(() => {})
  }
}

async function openPdfDocumentResilient(
  rawBytes: Uint8Array,
  options?: ParseFileOptions,
): Promise<{ pdf: pdfjsLib.PDFDocumentProxy; loadingTask: pdfjsLib.PDFDocumentLoadingTask }> {
  const assertActive = () => {
    if (options?.isCancelled?.()) throw new ParseCancelledError()
  }

  const attemptOpen = async (
    useFakeMainThreadWorker: boolean,
  ): Promise<{ pdf: pdfjsLib.PDFDocumentProxy; loadingTask: pdfjsLib.PDFDocumentLoadingTask }> => {
    assertActive()
    if (useFakeMainThreadWorker) {
      await import('pdfjs-dist/build/pdf.worker.min.mjs')
      assertActive()
      pdfjsLib.GlobalWorkerOptions.workerPort = null
      pdfjsLib.GlobalWorkerOptions.workerSrc = ''
    } else {
      configurePdfWorkerSrc()
    }

    const loadingTask = pdfjsLib.getDocument({
      data: rawBytes.slice(),
      disableAutoFetch: true,
      disableStream: true,
    })

    options?.onRegisterPdfTask?.({
      destroy: () => {
        void loadingTask.destroy().catch(() => {})
      },
    })

    try {
      const pdf = await withTimeout(
        loadingTask.promise,
        PDF_OPEN_TIMEOUT_MS,
        'Waktu membuka PDF melebihi 10 detik. Pastikan berkas tidak rusak atau terkunci kata sandi.',
      )
      assertActive()
      return { pdf, loadingTask }
    } catch (err) {
      await loadingTask.destroy().catch(() => {})
      throw err
    }
  }

  try {
    return await attemptOpen(false)
  } catch (primaryErr) {
    if (options?.isCancelled?.() || primaryErr instanceof ParseCancelledError) {
      throw new ParseCancelledError()
    }

    // Automatic main-thread fallback if Web Worker initialization failed or timed out
    try {
      return await attemptOpen(true)
    } catch (fallbackErr) {
      if (options?.isCancelled?.() || fallbackErr instanceof ParseCancelledError) {
        throw new ParseCancelledError()
      }
      const baseMsg =
        primaryErr instanceof Error
          ? primaryErr.message
          : fallbackErr instanceof Error
            ? fallbackErr.message
            : 'Dokumen PDF gagal dibuka.'
      throw new Error(
        `${baseMsg} Jika PDF berupa hasil scan atau terproteksi, coba unggah screenshot halaman PDF.`,
      )
    }
  }
}

export async function parsePdfFile(
  file: File,
  onProgress?: (percent: number, label: string) => void,
  options?: ParseFileOptions,
): Promise<ParseResult> {
  const assertActive = () => {
    if (options?.isCancelled?.()) throw new ParseCancelledError()
  }

  assertActive()
  onProgress?.(10, 'Membaca buffer dokumen PDF...')
  const buffer = await file.arrayBuffer()
  assertActive()

  const bytes = new Uint8Array(buffer)
  onProgress?.(20, 'Membuka dokumen PDF...')
  const { pdf, loadingTask } = await openPdfDocumentResilient(bytes, options)

  options?.onRegisterPdfTask?.({
    destroy: () => {
      void loadingTask.destroy().catch(() => {})
    },
  })

  try {
    assertActive()
    const allLines: string[] = []
    const totalPages = pdf.numPages

    onProgress?.(25, `Membaca ${totalPages} halaman PDF...`)

    for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
      assertActive()
      const pagePct = 25 + Math.round((pageNum / Math.max(1, totalPages)) * 55)
      onProgress?.(pagePct, `Mengekstrak teks halaman ${pageNum} dari ${totalPages}...`)

      const page = await pdf.getPage(pageNum)
      assertActive()
      const textContent = await page.getTextContent()
      assertActive()

      interface PositionedText {
        str: string
        x: number
        y: number
      }

      const positioned: PositionedText[] = []
      for (const item of textContent.items) {
        if ('str' in item && item.str.trim() !== '') {
          const transform = item.transform as number[]
          positioned.push({
            str: item.str,
            x: transform[4] ?? 0,
            y: transform[5] ?? 0,
          })
        }
      }

      positioned.sort((a, b) => b.y - a.y || a.x - b.x)
      const lineGroups: PositionedText[][] = []
      for (const item of positioned) {
        const lastGroup = lineGroups[lineGroups.length - 1]
        if (lastGroup && Math.abs(lastGroup[0].y - item.y) <= 4.5) {
          lastGroup.push(item)
        } else {
          lineGroups.push([item])
        }
      }

      for (const group of lineGroups) {
        group.sort((a, b) => a.x - b.x)
        let lineText = ''
        for (let i = 0; i < group.length; i++) {
          if (i > 0) {
            const gap = group[i].x - group[i - 1].x
            lineText += gap > 40 ? '  |  ' : ' '
          }
          lineText += group[i].str
        }
        if (lineText.trim()) {
          allLines.push(lineText.trim())
        }
      }
    }

    assertActive()

    // Automatic OCR fallback when PDF has no text layer (scanned image PDF)
    if (allLines.length === 0 && totalPages >= 1) {
      onProgress?.(45, 'PDF tanpa lapisan teks, merender halaman 1 untuk OCR offline...')
      const firstPage = await pdf.getPage(1)
      assertActive()

      const baseViewport = firstPage.getViewport({ scale: 1 })
      const scale = Math.min(2.2, 1800 / Math.max(1, baseViewport.width))
      const viewport = firstPage.getViewport({ scale })

      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(viewport.width))
      canvas.height = Math.max(1, Math.round(viewport.height))

      const renderTask = firstPage.render({ canvas, viewport })
      options?.onRegisterPdfTask?.({
        destroy: () => {
          renderTask.cancel()
          void loadingTask.destroy().catch(() => {})
        },
      })

      await renderTask.promise
      assertActive()

      const previewDataUrl = enhanceCanvasForOcr(canvas)
      const ocrRawText = await recognizeCanvasWithOcr(
        canvas,
        onProgress,
        options,
        { start: 55, end: 88 },
      )
      assertActive()

      onProgress?.(90, 'Membersihkan nama & nomor WhatsApp...')
      const ocrLines = ocrRawText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
      const ocrRows = parseStructuredLinesToStagingRows(ocrLines)
      const warnings: string[] = []
      if (totalPages > 1) {
        warnings.push(
          'PDF hasil scan diproses otomatis menggunakan OCR pada halaman pertama. Jika peserta berada di halaman lain, unggah screenshot halaman tersebut.',
        )
      }
      if (ocrRows.length === 0) {
        warnings.push(
          'PDF hasil scan telah dibaca OCR, namun belum ditemukan nama peserta yang valid. Periksa teks mentah atau tambahkan baris manual.',
        )
      }

      onProgress?.(100, 'Selesai')
      return {
        rows: ocrRows,
        rawText: ocrRawText,
        previewDataUrl,
        fileType: 'pdf',
        warnings,
      }
    }

    onProgress?.(90, 'Membersihkan nama & nomor WhatsApp...')
    const rawText = allLines.join('\n')
    const rows = parseStructuredLinesToStagingRows(allLines)
    const warnings: string[] = []

    if (rows.length === 0) {
      warnings.push(
        'Teks PDF berhasil dibaca, tetapi tidak ditemukan baris nama peserta yang lolos filter. Periksa teks mentah atau tambah baris manual.',
      )
    }

    onProgress?.(100, 'Selesai')
    return {
      rows,
      rawText,
      fileType: 'pdf',
      warnings,
    }
  } finally {
    options?.onRegisterPdfTask?.(null)
    await loadingTask.destroy().catch(() => {})
  }
}

async function preprocessImageForOcr(file: File): Promise<{
  canvas: HTMLCanvasElement
  previewDataUrl: string
}> {
  const objectUrl = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error('Gagal memuat gambar untuk diproses OCR.'))
      el.src = objectUrl
    })

    const targetScale = img.width < 1100 ? Math.min(2, 1400 / Math.max(1, img.width)) : 1
    const width = Math.min(2400, Math.round(img.width * targetScale))
    const height = Math.min(3200, Math.round(img.height * targetScale))

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) {
      throw new Error('Browser tidak mendukung HTML5 Canvas 2D.')
    }

    ctx.drawImage(img, 0, 0, width, height)
    const previewDataUrl = enhanceCanvasForOcr(canvas)
    return { canvas, previewDataUrl }
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}

export async function parseImageWithOcr(
  file: File,
  onProgress?: (percent: number, label: string) => void,
  options?: ParseFileOptions,
): Promise<ParseResult> {
  if (options?.isCancelled?.()) throw new ParseCancelledError()
  onProgress?.(8, 'Memproses gambar (grayscale dan peningkatan kontras)...')
  const { canvas, previewDataUrl } = await preprocessImageForOcr(file)
  if (options?.isCancelled?.()) throw new ParseCancelledError()

  const rawText = await recognizeCanvasWithOcr(canvas, onProgress, options, {
    start: 20,
    end: 88,
  })
  if (options?.isCancelled?.()) throw new ParseCancelledError()

  onProgress?.(92, 'Membersihkan nama & nomor WhatsApp...')
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)

  const rows = parseStructuredLinesToStagingRows(lines)
  const warnings: string[] = []
  if (rows.length === 0) {
    warnings.push(
      'OCR tidak menemukan baris nama peserta yang valid setelah penyaringan jadwal. Periksa pratinjau teks mentah atau tambahkan baris manual.',
    )
  }

  onProgress?.(100, 'Selesai')
  return {
    rows,
    rawText,
    previewDataUrl,
    fileType: 'image',
    warnings,
  }
}

export async function parseMembersFromFile(
  file: File,
  onProgress?: (percent: number, label: string) => void,
  options?: ParseFileOptions,
): Promise<ParseResult> {
  if (options?.isCancelled?.()) throw new ParseCancelledError()
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''

  if (['xlsx', 'xls', 'csv'].includes(ext)) {
    onProgress?.(35, 'Membaca tabel Excel/CSV dan menyaring baris jadwal...')
    const result = await parseSpreadsheetFile(file)
    if (options?.isCancelled?.()) throw new ParseCancelledError()
    onProgress?.(100, 'Selesai')
    return result
  }

  if (ext === 'pdf') {
    return parsePdfFile(file, onProgress, options)
  }

  if (['jpg', 'jpeg', 'png', 'webp'].includes(ext)) {
    return parseImageWithOcr(file, onProgress, options)
  }

  throw new Error(
    'Format berkas belum didukung. Gunakan Excel (.xlsx, .xls, .csv), PDF (.pdf), atau gambar (.jpg, .png, .webp).',
  )
}
