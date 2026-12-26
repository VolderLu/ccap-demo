// 本檔所有廠商、車號、單據與數字皆為虛構，只供展示。

export type DocKind = 'monthly' | 'count' | 'ticket' | 'invoice' | 'power' | 'cert'

export interface Field {
  key: string
  label: string
  /** 單據影像上實際印的值 */
  printed: number
  /** 系統辨識出的值；與 printed 不同代表辨識錯誤 */
  ocr: number
  confidence: number
  unit: string
  x: number
  y: number
  w: number
  h: number
  handwritten?: boolean
}

export interface Voucher {
  id: string
  kind: DocKind
  title: string
  no: string
  date: string
  month: number
  file: string
  page: number
  width: number
  height: number
  fields: Field[]
}

export const KIND_LABEL: Record<DocKind, string> = {
  monthly: '處理量月報表',
  count: '庫存盤點表',
  ticket: '進廠磅單',
  invoice: '進貨發票',
  power: '電費單',
  cert: '認證量證明單',
}

export const VENDOR = '鉛電示範一廠'
export const PERIOD = '115 年上半年'
export const MONTHS = [1, 2, 3, 4, 5, 6]

const inbound = [412360, 368920, 455180, 438640, 471250, 449730]
const processed = [405800, 371450, 448900, 441200, 463700, 452300]
const FIRST_OPENING = 86420
/** 5 月盤點表未收到 */
const counted: (number | null)[] = [92940, 90480, 96690, 94170, null, 99110]
const leadOut = [236110, 214790, 261040, 254930, 270120, 261480]
const leadShipped = [228500, 219800, 254600, 259200, 262100, 265400]
const kwh = [191400, 176100, 211750, 208900, 218650, 214300]
const deducted = [1240, 980, 1560, 1320, 1410, 1380]
const deferred = [0, 0, 3200, 0, 0, 0]

interface Sample { m: number; d: number; car: string; gross: number; tare: number; ocrNet?: number; invoice?: number }
const samples: Sample[] = [
  { m: 1, d: 14, car: '示-101', gross: 29870, tare: 10420 },
  { m: 2, d: 11, car: '示-108', gross: 27310, tare: 10180 },
  { m: 3, d: 18, car: '示-102', gross: 28960, tare: 10320, ocrNet: 13640 },
  { m: 4, d: 9, car: '示-115', gross: 31920, tare: 10440, invoice: 21840 },
  { m: 4, d: 22, car: '示-101', gross: 30150, tare: 10260 },
  { m: 5, d: 13, car: '示-120', gross: 32480, tare: 10510 },
  { m: 6, d: 5, car: '示-108', gross: 28740, tare: 10390 },
  { m: 6, d: 24, car: '示-102', gross: 30660, tare: 10350 },
]

const two = (n: number) => String(n).padStart(2, '0')

function field(key: string, label: string, printed: number, x: number, y: number, unit = 'kg', extra: Partial<Field> = {}): Field {
  return { key, label, printed, ocr: printed, confidence: 0.98, unit, x, y, w: 150, h: 34, ...extra }
}

function column(rows: [string, string, number, string?][], top: number, gap = 52): Field[] {
  return rows.map(([key, label, value, unit], i) => field(key, label, value, 390, top + i * gap, unit))
}

function build(): Voucher[] {
  const out: Voucher[] = []
  let opening = FIRST_OPENING
  MONTHS.forEach((m, i) => {
    const closing = opening + inbound[i] - processed[i]
    const lastDay = [31, 28, 31, 30, 31, 30][i]
    out.push({
      id: `monthly-${m}`, kind: 'monthly', title: `${m} 月處理量月報表`, no: `MR-115${two(m)}`,
      date: `115/${two(m)}/${lastDay}`, month: m, file: '處理量月報表.pdf', page: m, width: 600, height: 620,
      fields: column([
        ['opening', '期初庫存', opening], ['inbound', '本月進廠量', inbound[i]],
        ['processed', '本月投料處理量', processed[i]], ['closing', '期末帳列庫存', closing],
        ['leadOut', '粗鉛產出量', leadOut[i]], ['leadShipped', '粗鉛出廠量', leadShipped[i]],
      ], 190),
    })
    const c = counted[i]
    if (c !== null) {
      out.push({
        id: `count-${m}`, kind: 'count', title: `${m} 月庫存盤點表`, no: `ST-115${two(m)}`,
        date: `115/${two(m)}/${lastDay}`, month: m, file: '庫存盤點表.pdf', page: i < 4 ? m : m - 1, width: 600, height: 400,
        fields: [field('counted', '實際盤點重量', c, 390, 210, 'kg', { handwritten: true, confidence: 0.93 })],
      })
    }
    out.push({
      id: `power-${m}`, kind: 'power', title: `${m} 月電費單`, no: `EL-115${two(m)}`,
      date: `115/${two(m)}/${lastDay}`, month: m, file: '電費單.pdf', page: m, width: 600, height: 400,
      fields: [field('kwh', '本期用電度數', kwh[i], 390, 210, '度')],
    })
    out.push({
      id: `cert-${m}`, kind: 'cert', title: `${m} 月認證量證明單`, no: `CV-115${two(m)}`,
      date: `115/${two(m)}/${lastDay}`, month: m, file: '認證量證明單.pdf', page: m, width: 600, height: 520,
      fields: column([
        ['processed', '處理量', processed[i]], ['deducted', '扣量', deducted[i]],
        ['deferred', '緩發量', deferred[i]], ['net', '核發認證量', processed[i] - deducted[i] - deferred[i]],
      ], 190),
    })
    opening = closing
  })

  samples.forEach((s, i) => {
    const net = s.gross - s.tare
    const n = i + 1
    const date = `115/${two(s.m)}/${two(s.d)}`
    out.push({
      id: `ticket-${n}`, kind: 'ticket', title: `${s.m}/${s.d} 進廠磅單 ${s.car}`, no: `WT-${two(s.m)}${two(s.d)}`,
      date, month: s.m, file: '進廠磅單.pdf', page: n, width: 600, height: 430,
      fields: [
        field('gross', '總重', s.gross, 390, 180), field('tare', '空重', s.tare, 390, 232),
        field('net', '淨重', net, 390, 284, 'kg', {
          handwritten: true, ocr: s.ocrNet ?? net, confidence: s.ocrNet ? 0.61 : 0.94,
        }),
      ],
    })
    out.push({
      id: `invoice-${n}`, kind: 'invoice', title: `${s.m}/${s.d} 進貨發票`, no: `SA-0000${two(n)}`,
      date, month: s.m, file: '進貨發票.pdf', page: n, width: 600, height: 400,
      fields: [field('qty', '數量', s.invoice ?? net, 390, 210)],
    })
  })
  return out
}

export const VOUCHERS = build()
export const VOUCHER_BY_ID = new Map(VOUCHERS.map(v => [v.id, v]))
export const SAMPLE_COUNT = samples.length
export const SAMPLE_META = samples.map((s, i) => ({ date: `${s.m}/${s.d}`, month: s.m, ticket: `ticket-${i + 1}`, invoice: `invoice-${i + 1}` }))
export const LOW_CONFIDENCE = 0.8

/* 案件列表 */
export type Category = '鉛電' | '家電' | '塑膠'
export const STEPS = ['收件', '底稿', '報告', '覆核', '定稿'] as const
export interface CaseRow { name: string; category: Category; received: number; required: number; step: number; open: number }

const numerals = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二', '十三', '十四', '十五']
const plan: Record<Category, { required: number; steps: number[]; open: number[] }> = {
  鉛電: { required: 40, steps: [0, 3, 3, 1, 2, 0, 0], open: [0, 1, 0, 4, 2, 0, 0] },
  家電: { required: 36, steps: [4, 3, 2, 2, 1, 1, 1, 0, 0, 0], open: [0, 0, 1, 3, 2, 5, 1, 0, 0, 0] },
  塑膠: { required: 33, steps: [2, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], open: [2, 4, 1, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
}
export const CASES: CaseRow[] = (Object.keys(plan) as Category[]).flatMap(category =>
  plan[category].steps.map((step, i) => {
    const { required, open } = plan[category]
    return {
      name: `${category}示範${numerals[i]}廠`, category, required, step, open: open[i],
      received: step > 0 ? required : Math.max(0, required - 5 - i * 2),
    }
  }))
