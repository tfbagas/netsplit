const INDONESIAN_MONTHS = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
]

export function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

export function normalizeWhatsapp(raw: string): string {
  const digits = raw.replace(/\D/g, '')
  if (!digits) return ''
  if (digits.startsWith('620')) {
    return `62${digits.slice(3)}`
  }
  if (digits.startsWith('62')) {
    return digits
  }
  if (digits.startsWith('0')) {
    return `62${digits.slice(1)}`
  }
  if (digits.startsWith('8')) {
    return `62${digits}`
  }
  return digits
}

export function formatNumberId(amount: number): string {
  const rounded = Math.round(amount)
  const sign = rounded < 0 ? '-' : ''
  const absFormatted = new Intl.NumberFormat('id-ID').format(Math.abs(rounded))
  return `${sign}${absFormatted}`
}

export function formatRupiah(amount: number): string {
  const rounded = Math.round(amount)
  const sign = rounded < 0 ? '-' : ''
  const absFormatted = new Intl.NumberFormat('id-ID').format(Math.abs(rounded))
  return `${sign}Rp ${absFormatted}`
}

const SHORT_MONTHS_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agt',
  'Sep',
  'Okt',
  'Nov',
  'Des',
]

const ENGLISH_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

const SHORT_MONTHS_EN = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]

export function formatPeriodLabel(periodId: string, lang: 'id' | 'en' = 'id'): string {
  const match = /^(\d{4})-(\d{2})$/.exec(periodId)
  if (!match) return periodId
  const year = Number(match[1])
  const monthIdx = Number(match[2]) - 1
  if (monthIdx < 0 || monthIdx > 11) return periodId
  const months = lang === 'en' ? ENGLISH_MONTHS : INDONESIAN_MONTHS
  return `${months[monthIdx]} ${year}`
}

export function formatShortPeriodLabel(periodId: string, lang: 'id' | 'en' = 'id'): string {
  const match = /^(\d{4})-(\d{2})$/.exec(periodId)
  if (!match) return periodId
  const yearShort = match[1].slice(2)
  const monthIdx = Number(match[2]) - 1
  if (monthIdx < 0 || monthIdx > 11) return periodId
  const months = lang === 'en' ? SHORT_MONTHS_EN : SHORT_MONTHS_ID
  return `${months[monthIdx]} '${yearShort}`
}

export function formatMonthShortOnly(periodId: string, lang: 'id' | 'en' = 'id'): string {
  const match = /^(\d{4})-(\d{2})$/.exec(periodId)
  if (!match) return periodId
  const monthIdx = Number(match[2]) - 1
  if (monthIdx < 0 || monthIdx > 11) return periodId
  const months = lang === 'en' ? SHORT_MONTHS_EN : SHORT_MONTHS_ID
  return months[monthIdx]
}

export function shiftPeriodId(periodId: string, deltaMonths: number): string {
  const match = /^(\d{4})-(\d{2})$/.exec(periodId)
  if (!match) return periodId
  const date = new Date(Number(match[1]), Number(match[2]) - 1 + deltaMonths, 1)
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  return `${y}-${m}`
}

export function formatCompactRupiah(amount: number, lang: 'id' | 'en' = 'id'): string {
  const abs = Math.abs(Math.round(amount))
  const sign = amount < 0 ? '-' : ''
  if (abs >= 1_000_000) {
    const val = (abs / 1_000_000).toFixed(abs % 1_000_000 === 0 ? 0 : 1).replace('.', ',')
    return `${sign}Rp ${val}${lang === 'en' ? 'M' : 'jt'}`
  }
  if (abs >= 1_000) {
    const val = Math.round(abs / 1_000)
    return `${sign}Rp ${val}${lang === 'en' ? 'k' : 'rb'}`
  }
  return `${sign}Rp ${abs}`
}

export function getCurrentPeriodId(): string {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  return `${year}-${month}`
}

export function formatShortDate(isoDate?: string, lang: 'id' | 'en' = 'id'): string {
  if (!isoDate) return '-'
  const parsed = new Date(isoDate)
  if (Number.isNaN(parsed.getTime())) return isoDate
  return new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : 'id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(parsed)
}

export function deriveNickname(fullName: string): string {
  const trimmed = fullName.trim()
  if (!trimmed) return ''
  return trimmed.split(/\s+/)[0]
}

export function buildWhatsAppMessage(
  template: string,
  vars: {
    nama: string
    bulan: string
    nominal: string
    jatuhTempo: string
    rekening: string
  },
  lang: 'id' | 'en' = 'id',
): string {
  const cleanNominalNumber = vars.nominal.replace(/^Rp\s*/i, '').trim()
  const withNominal = template
    .replace(/Rp\.?\s*\{nominal\}/gi, `Rp ${cleanNominalNumber}`)
    .replaceAll('{nominal}', `Rp ${cleanNominalNumber}`)

  const emptyAccountFallback =
    lang === 'en' ? '(Account not configured in Settings)' : '(Belum diatur di Pengaturan)'

  return withNominal
    .replaceAll('{nama}', vars.nama)
    .replaceAll('{bulan}', vars.bulan)
    .replaceAll('{jatuh_tempo}', vars.jatuhTempo)
    .replaceAll('{rekening}', vars.rekening || emptyAccountFallback)
}

export function buildWhatsAppUrl(
  phone: string,
  template: string,
  vars: {
    nama: string
    bulan: string
    nominal: string
    jatuhTempo: string
    rekening: string
  },
  lang: 'id' | 'en' = 'id',
): string | null {
  const normalized = normalizeWhatsapp(phone)
  if (!normalized || normalized.length < 9) return null
  const text = buildWhatsAppMessage(template, vars, lang)
  return `https://wa.me/${normalized}?text=${encodeURIComponent(text)}`
}
