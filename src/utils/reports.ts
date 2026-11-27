import type {
  AppSettings,
  BillingPeriod,
  CashLedgerEntry,
  Member,
  Payment,
  PaymentStatus,
} from '../types'
import { calculateCashBalance } from './billing'
import { formatRupiah, formatShortDate } from './format'
import { saveOrShareFile } from './nativeBridge'

export interface PeriodReportContext {
  period: BillingPeriod
  members: Member[]
  payments: Payment[]
  cashLedger: CashLedgerEntry[]
  settings: AppSettings
}

interface ReportRowData {
  no: number
  memberName: string
  institution: string
  calculatedAmount: number
  paidAmount: number
  remainingAmount: number
  statusCode: PaymentStatus
  statusLabel: 'LUNAS' | 'CICIL' | 'BELUM BAYAR'
  paidDateLabel: string
}

function buildReportSnapshot(ctx: PeriodReportContext) {
  const memberMap = new Map(ctx.members.map((m) => [m.id, m]))
  const sortedPayments = [...ctx.payments].sort((a, b) => {
    const nameA = memberMap.get(a.memberId)?.fullName ?? ''
    const nameB = memberMap.get(b.memberId)?.fullName ?? ''
    return nameA.localeCompare(nameB, 'id')
  })

  const rows: ReportRowData[] = sortedPayments.map((payment, idx) => {
    const member = memberMap.get(payment.memberId)
    const remaining = Math.max(0, payment.calculatedAmount - payment.paidAmount)
    const statusLabel: ReportRowData['statusLabel'] =
      payment.status === 'paid'
        ? 'LUNAS'
        : payment.status === 'partial'
          ? 'CICIL'
          : 'BELUM BAYAR'

    return {
      no: idx + 1,
      memberName: member?.fullName ?? 'Anggota terhapus',
      institution: member?.divisionOrRoom.trim() || '-',
      calculatedAmount: payment.calculatedAmount,
      paidAmount: payment.paidAmount,
      remainingAmount: remaining,
      statusCode: payment.status,
      statusLabel,
      paidDateLabel: payment.paidAt ? formatShortDate(payment.paidAt) : '-',
    }
  })

  const totalTarget = rows.reduce((sum, r) => sum + r.calculatedAmount, 0)
  const totalCollected = rows.reduce((sum, r) => sum + r.paidAmount, 0)
  const totalRemaining = Math.max(0, totalTarget - totalCollected)
  const roundingSurplus = Math.max(0, totalTarget - ctx.period.totalBill)
  const cashBalance = calculateCashBalance(ctx.cashLedger)
  const printedDate = new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(new Date())

  return {
    rows,
    totalBill: ctx.period.totalBill,
    totalTarget,
    totalCollected,
    totalRemaining,
    roundingSurplus,
    cashBalance,
    printedDate,
    adminName: ctx.settings.adminName.trim() || 'Pengelola WiFi',
  }
}

export async function exportPeriodReportPdf(ctx: PeriodReportContext): Promise<string> {
  const [{ jsPDF }, autoTableMod] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ])
  const autoTable = autoTableMod.default

  const snap = buildReportSnapshot(ctx)
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const pageWidth = doc.internal.pageSize.getWidth()
  const marginX = 14

  // Blue modern header banner
  doc.setFillColor(30, 58, 138) // #1E3A8A
  doc.rect(0, 0, pageWidth, 32, 'F')
  doc.setFillColor(37, 99, 235) // subtle bottom accent strip #2563EB
  doc.rect(0, 30.5, pageWidth, 1.5, 'F')

  doc.setTextColor(255, 255, 255)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(16)
  doc.text('NetSplit - Laporan Iuran WiFi', marginX, 14)

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9.5)
  doc.setTextColor(219, 234, 254)
  doc.text(`Periode Tagihan: ${ctx.period.label} (${ctx.period.id})`, marginX, 21.5)
  doc.text(`Pengelola: ${snap.adminName}`, marginX, 26.8)

  doc.setFontSize(9)
  doc.text(`Tanggal Cetak: ${snap.printedDate}`, pageWidth - marginX, 21.5, { align: 'right' })
  doc.text(`Peserta Aktif: ${snap.rows.length} orang`, pageWidth - marginX, 26.8, {
    align: 'right',
  })

  // 4 Summary Stat Cards
  const cardTop = 38
  const cardGap = 3
  const cardWidth = (pageWidth - marginX * 2 - cardGap * 3) / 4
  const cardHeight = 20

  const statCards: {
    label: string
    value: string
    rgb: [number, number, number]
  }[] = [
    {
      label: 'Total Tagihan WiFi',
      value: formatRupiah(snap.totalBill),
      rgb: [15, 23, 42],
    },
    {
      label: 'Sudah Terkumpul',
      value: formatRupiah(snap.totalCollected),
      rgb: [21, 128, 61],
    },
    {
      label: 'Sisa Tunggakan',
      value: formatRupiah(snap.totalRemaining),
      rgb: [185, 28, 28],
    },
    {
      label: 'Saldo Kas WiFi',
      value: formatRupiah(snap.cashBalance),
      rgb: [15, 118, 110],
    },
  ]

  statCards.forEach((card, idx) => {
    const x = marginX + idx * (cardWidth + cardGap)
    doc.setFillColor(248, 250, 252)
    doc.setDrawColor(203, 213, 225)
    doc.setLineWidth(0.3)
    doc.roundedRect(x, cardTop, cardWidth, cardHeight, 2, 2, 'FD')

    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7.5)
    doc.setTextColor(71, 85, 105)
    doc.text(card.label, x + 3, cardTop + 6.5)

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(10.5)
    doc.setTextColor(card.rgb[0], card.rgb[1], card.rgb[2])
    doc.text(card.value, x + 3, cardTop + 14.5)
  })

  // Participant table
  const tableBody = snap.rows.map((row) => [
    String(row.no),
    row.memberName,
    row.institution,
    formatRupiah(row.calculatedAmount),
    formatRupiah(row.paidAmount),
    row.statusLabel,
    row.paidDateLabel,
  ])

  autoTable(doc, {
    startY: cardTop + cardHeight + 7,
    margin: { left: marginX, right: marginX },
    head: [
      [
        'No',
        'Nama Anggota',
        'Asal Sekolah / Instansi',
        'Nominal Iuran',
        'Sudah Dibayar',
        'Status',
        'Tanggal Bayar',
      ],
    ],
    body:
      tableBody.length > 0
        ? tableBody
        : [['-', 'Belum ada peserta terdaftar pada periode ini', '-', '-', '-', '-', '-']],
    foot: [
      [
        '',
        'TOTAL',
        `${snap.rows.length} peserta`,
        formatRupiah(snap.totalTarget),
        formatRupiah(snap.totalCollected),
        `Sisa: ${formatRupiah(snap.totalRemaining)}`,
        '',
      ],
    ],
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: 2.6,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.25,
    },
    headStyles: {
      fillColor: [30, 58, 138],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'left',
    },
    footStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { cellWidth: 10, halign: 'center' },
      1: { cellWidth: 40 },
      2: { cellWidth: 38 },
      3: { cellWidth: 25, halign: 'right' },
      4: { cellWidth: 25, halign: 'right' },
      5: { cellWidth: 22, halign: 'center', fontStyle: 'bold' },
      6: { cellWidth: 22, halign: 'center' },
    },
    didParseCell: (hookData) => {
      if (hookData.section === 'body' && hookData.column.index === 5) {
        const val = String(hookData.cell.raw ?? '')
        if (val === 'LUNAS') {
          hookData.cell.styles.textColor = [21, 128, 61]
        } else if (val === 'CICIL') {
          hookData.cell.styles.textColor = [180, 83, 9]
        } else if (val === 'BELUM BAYAR') {
          hookData.cell.styles.textColor = [185, 28, 28]
        }
      }
    },
    didDrawPage: (data) => {
      const pageHeight = doc.internal.pageSize.getHeight()
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(7.5)
      doc.setTextColor(100, 116, 139)
      doc.text(
        `Dicetak secara offline melalui NetSplit v1.0 | Surplus pembulatan: ${formatRupiah(snap.roundingSurplus)}`,
        marginX,
        pageHeight - 8,
      )
      doc.text(
        `Halaman ${data.pageNumber}`,
        pageWidth - marginX,
        pageHeight - 8,
        { align: 'right' },
      )
    },
  })

  const fileName = `NetSplit-Laporan-${ctx.period.id}.pdf`
  const pdfBlob = doc.output('blob')
  await saveOrShareFile({
    filename: fileName,
    data: pdfBlob,
    mimeType: 'application/pdf',
    title: fileName,
    dialogTitle: fileName,
  })
  return fileName
}

export async function exportPeriodReportExcel(ctx: PeriodReportContext): Promise<string> {
  const excelMod = await import('exceljs')
  const WorkbookCtor =
    excelMod.Workbook ??
    (excelMod as unknown as { default?: { Workbook?: typeof excelMod.Workbook } }).default
      ?.Workbook

  if (!WorkbookCtor) {
    throw new Error('Library ExcelJS tidak dapat dimuat di browser ini.')
  }

  const snap = buildReportSnapshot(ctx)
  const workbook = new WorkbookCtor()
  workbook.creator = snap.adminName
  workbook.created = new Date()

  const sheetName = `Laporan ${ctx.period.id}`.slice(0, 31)
  const sheet = workbook.addWorksheet(sheetName, {
    pageSetup: {
      paperSize: 9, // A4
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  })

  sheet.columns = [
    { width: 6 },
    { width: 28 },
    { width: 28 },
    { width: 18 },
    { width: 18 },
    { width: 18 },
    { width: 15 },
    { width: 16 },
  ]

  const rupiahFormat = '"Rp "#,##0'
  const thinBorder = {
    top: { style: 'thin' as const, color: { argb: 'FFCBD5E1' } },
    left: { style: 'thin' as const, color: { argb: 'FFCBD5E1' } },
    bottom: { style: 'thin' as const, color: { argb: 'FFCBD5E1' } },
    right: { style: 'thin' as const, color: { argb: 'FFCBD5E1' } },
  }

  // Formal Letterhead / Kop Judul Laporan
  sheet.mergeCells('A1:H1')
  const titleCell = sheet.getCell('A1')
  titleCell.value = 'LAPORAN PEMBUKUAN IURAN WIFI PATUNGAN (NETSPLIT)'
  titleCell.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FF1E3A5F' } }
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' }
  sheet.getRow(1).height = 24

  sheet.mergeCells('A2:H2')
  const subtitleCell = sheet.getCell('A2')
  subtitleCell.value = `Periode Tagihan: ${ctx.period.label} (${ctx.period.id})`
  subtitleCell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF334155' } }
  subtitleCell.alignment = { horizontal: 'center', vertical: 'middle' }
  sheet.getRow(2).height = 20
  for (let col = 1; col <= 8; col++) {
    sheet.getCell(2, col).border = {
      bottom: { style: 'medium', color: { argb: 'FF1E3A5F' } },
    }
  }

  // Info Block (Rows 4-7)
  const infoRows: [string, string | number, string, string | number, boolean][] = [
    ['Periode Tagihan', ctx.period.label, 'Total Tagihan WiFi', snap.totalBill, true],
    ['Nama Pengelola', snap.adminName, 'Surplus Pembulatan', snap.roundingSurplus, true],
    ['Tanggal Cetak', snap.printedDate, 'Saldo Kas WiFi Terkini', snap.cashBalance, true],
    [
      'Pembulatan Otomatis',
      ctx.period.roundingStep === 0 ? 'Tanpa Pembulatan' : `Rp ${ctx.period.roundingStep}`,
      'Jumlah Peserta Aktif',
      `${snap.rows.length} orang`,
      false,
    ],
  ]

  infoRows.forEach(([leftLabel, leftVal, rightLabel, rightVal, rightIsMoney], idx) => {
    const r = 4 + idx
    sheet.getRow(r).height = 19

    sheet.mergeCells(r, 1, r, 2)
    const lLbl = sheet.getCell(r, 1)
    lLbl.value = leftLabel
    lLbl.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF334155' } }

    sheet.mergeCells(r, 3, r, 4)
    const lVal = sheet.getCell(r, 3)
    lVal.value = `: ${leftVal}`
    lVal.font = { name: 'Calibri', size: 10, color: { argb: 'FF0F172A' } }

    sheet.mergeCells(r, 5, r, 6)
    const rLbl = sheet.getCell(r, 5)
    rLbl.value = rightLabel
    rLbl.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF334155' } }

    sheet.mergeCells(r, 7, r, 8)
    const rVal = sheet.getCell(r, 7)
    rVal.value = rightVal
    rVal.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F172A' } }
    rVal.alignment = { horizontal: 'right' }
    if (rightIsMoney) {
      rVal.numFmt = rupiahFormat
    }
  })

  // Table Header Row (Row 9)
  const headerRowIdx = 9
  const headers = [
    'No',
    'Nama Anggota',
    'Asal Sekolah / Instansi',
    'Nominal Iuran',
    'Sudah Dibayar',
    'Sisa Tunggakan',
    'Status',
    'Tanggal Bayar',
  ]
  const headerRow = sheet.getRow(headerRowIdx)
  headerRow.height = 26

  headers.forEach((text, i) => {
    const cell = headerRow.getCell(i + 1)
    cell.value = text
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } }
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF1E3A5F' },
    }
    cell.alignment = {
      horizontal: i === 0 || i === 6 || i === 7 ? 'center' : i >= 3 && i <= 5 ? 'right' : 'left',
      vertical: 'middle',
    }
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF1E3A5F' } },
      bottom: { style: 'thin', color: { argb: 'FF1E3A5F' } },
      left: { style: 'thin', color: { argb: 'FF334155' } },
      right: { style: 'thin', color: { argb: 'FF334155' } },
    }
  })

  // Participant Data Rows
  const firstDataRow = headerRowIdx + 1
  const dataRows =
    snap.rows.length > 0
      ? snap.rows
      : [
          {
            no: 1,
            memberName: '(Belum ada peserta terdaftar)',
            institution: '-',
            calculatedAmount: 0,
            paidAmount: 0,
            remainingAmount: 0,
            statusCode: 'unpaid' as const,
            statusLabel: 'BELUM BAYAR' as const,
            paidDateLabel: '-',
          },
        ]

  dataRows.forEach((item, idx) => {
    const r = firstDataRow + idx
    const row = sheet.getRow(r)
    row.height = 20
    const isAlt = idx % 2 === 1

    const values: (string | number | { formula: string; result: number })[] = [
      item.no,
      item.memberName,
      item.institution,
      item.calculatedAmount,
      item.paidAmount,
      { formula: `MAX(0,D${r}-E${r})`, result: item.remainingAmount },
      item.statusLabel,
      item.paidDateLabel,
    ]

    values.forEach((val, colIdx) => {
      const cell = row.getCell(colIdx + 1)
      cell.value = val
      cell.border = thinBorder
      cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF0F172A' } }
      if (isAlt) {
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFF8FAFC' },
        }
      }

      if (colIdx === 0 || colIdx === 7) {
        cell.alignment = { horizontal: 'center', vertical: 'middle' }
      } else if (colIdx >= 3 && colIdx <= 5) {
        cell.numFmt = rupiahFormat
        cell.alignment = { horizontal: 'right', vertical: 'middle' }
      } else if (colIdx === 6) {
        cell.alignment = { horizontal: 'center', vertical: 'middle' }
        cell.font = {
          name: 'Calibri',
          size: 10,
          bold: true,
          color: {
            argb:
              item.statusCode === 'paid'
                ? 'FF15803D'
                : item.statusCode === 'partial'
                  ? 'FFB45309'
                  : 'FFB91C1C',
          },
        }
      } else {
        cell.alignment = { horizontal: 'left', vertical: 'middle' }
      }
    })
  })

  const lastDataRow = firstDataRow + dataRows.length - 1
  const totalRowIdx = lastDataRow + 1
  const totalRow = sheet.getRow(totalRowIdx)
  totalRow.height = 24

  sheet.mergeCells(totalRowIdx, 1, totalRowIdx, 3)
  const grandLabel = totalRow.getCell(1)
  grandLabel.value = 'GRAND TOTAL'
  grandLabel.alignment = { horizontal: 'right', vertical: 'middle' }

  const sumCalculatedCell = totalRow.getCell(4)
  sumCalculatedCell.value = {
    formula: `SUM(D${firstDataRow}:D${lastDataRow})`,
    result: snap.totalTarget,
  }
  sumCalculatedCell.numFmt = rupiahFormat
  sumCalculatedCell.alignment = { horizontal: 'right', vertical: 'middle' }

  const sumPaidCell = totalRow.getCell(5)
  sumPaidCell.value = {
    formula: `SUM(E${firstDataRow}:E${lastDataRow})`,
    result: snap.totalCollected,
  }
  sumPaidCell.numFmt = rupiahFormat
  sumPaidCell.alignment = { horizontal: 'right', vertical: 'middle' }

  const sumRemainingCell = totalRow.getCell(6)
  sumRemainingCell.value = {
    formula: `SUM(F${firstDataRow}:F${lastDataRow})`,
    result: snap.totalRemaining,
  }
  sumRemainingCell.numFmt = rupiahFormat
  sumRemainingCell.alignment = { horizontal: 'right', vertical: 'middle' }

  totalRow.getCell(7).value = ''
  totalRow.getCell(8).value = ''

  for (let col = 1; col <= 8; col++) {
    const cell = totalRow.getCell(col)
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F172A' } }
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFE2E8F0' },
    }
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF1E3A5F' } },
      bottom: { style: 'double', color: { argb: 'FF1E3A5F' } },
      left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    }
  }

  // Notes & Responsible Person Signature Block
  const notesStart = totalRowIdx + 2
  sheet.mergeCells(notesStart, 1, notesStart, 4)
  const noteHeading = sheet.getCell(notesStart, 1)
  noteHeading.value = 'Catatan Pembukuan:'
  noteHeading.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF1E3A5F' } }

  sheet.mergeCells(notesStart + 1, 1, notesStart + 1, 4)
  sheet.getCell(notesStart + 1, 1).value =
    `1. Pembagian iuran menggunakan metode Bagi Rata ke ${snap.rows.length} peserta aktif.`
  sheet.getCell(notesStart + 1, 1).font = { name: 'Calibri', size: 9.5, color: { argb: 'FF334155' } }

  sheet.mergeCells(notesStart + 2, 1, notesStart + 2, 4)
  sheet.getCell(notesStart + 2, 1).value =
    `2. Surplus pembulatan bulan ini sebesar ${formatRupiah(snap.roundingSurplus)} masuk ke Saldo Kas WiFi (${formatRupiah(snap.cashBalance)}).`
  sheet.getCell(notesStart + 2, 1).font = { name: 'Calibri', size: 9.5, color: { argb: 'FF334155' } }

  sheet.mergeCells(notesStart + 3, 1, notesStart + 3, 4)
  sheet.getCell(notesStart + 3, 1).value =
    '3. Laporan ini dihasilkan secara offline dari aplikasi NetSplit v1.0.'
  sheet.getCell(notesStart + 3, 1).font = {
    name: 'Calibri',
    size: 9,
    italic: true,
    color: { argb: 'FF64748B' },
  }

  // Signature block on the right (Columns F-H)
  sheet.mergeCells(notesStart, 6, notesStart, 8)
  const dateSign = sheet.getCell(notesStart, 6)
  dateSign.value = snap.printedDate
  dateSign.font = { name: 'Calibri', size: 10, color: { argb: 'FF334155' } }
  dateSign.alignment = { horizontal: 'center' }

  sheet.mergeCells(notesStart + 1, 6, notesStart + 1, 8)
  const roleSign = sheet.getCell(notesStart + 1, 6)
  roleSign.value = 'Mengetahui / Penanggung Jawab,'
  roleSign.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F172A' } }
  roleSign.alignment = { horizontal: 'center' }

  sheet.mergeCells(notesStart + 5, 6, notesStart + 5, 8)
  const nameSign = sheet.getCell(notesStart + 5, 6)
  nameSign.value = `( ${snap.adminName} )`
  nameSign.font = {
    name: 'Calibri',
    size: 10,
    bold: true,
    underline: true,
    color: { argb: 'FF0F172A' },
  }
  nameSign.alignment = { horizontal: 'center' }

  const buffer = await workbook.xlsx.writeBuffer()
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
  const fileName = `NetSplit-Laporan-${ctx.period.id}.xlsx`
  await saveOrShareFile({
    filename: fileName,
    data: blob,
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    title: fileName,
    dialogTitle: fileName,
  })
  return fileName
}
