import { MONTHS, SAMPLE_META, VOUCHERS, VOUCHER_BY_ID, LOW_CONFIDENCE, type Field, type Voucher } from './data.ts'

/** 人工更正值，鍵為 `憑證ID.欄位` */
export type Overrides = Record<string, number>

export interface Cell {
  id: string
  sheet: string
  addr: string
  label: string
  value: number | null
  format: 'int' | 'pct' | 'dec'
  formula?: string
  inputs: string[]
  /** 直接來源：憑證欄位 */
  source?: string
  missing?: string
}
export interface Row { head: string[]; cells: Cell[]; total?: boolean }
export interface Sheet { id: string; name: string; headers: string[]; headCols: number; rows: Row[] }
export interface Workpaper { sheets: Sheet[]; cells: Map<string, Cell> }

export function readField(ref: string, overrides: Overrides): { voucher: Voucher; field: Field; value: number } | null {
  const [docId, key] = ref.split('.')
  const voucher = VOUCHER_BY_ID.get(docId)
  const field = voucher?.fields.find(f => f.key === key)
  if (!voucher || !field) return null
  return { voucher, field, value: overrides[ref] ?? field.ocr }
}

export function buildWorkpaper(overrides: Overrides): Workpaper {
  const cells = new Map<string, Cell>()
  const val = (id: string) => cells.get(id)?.value ?? null

  const make = (sheet: string, addr: string, label: string, rest: Partial<Cell>): Cell => {
    const cell: Cell = { id: `${sheet}!${addr}`, sheet, addr, label, value: null, format: 'int', inputs: [], ...rest }
    cells.set(cell.id, cell)
    return cell
  }
  const src = (sheet: string, addr: string, label: string, ref: string, missing?: string) => {
    const hit = readField(ref, overrides)
    return make(sheet, addr, label, hit ? { value: hit.value, source: ref } : { missing: missing ?? '待補證' })
  }
  /** 任一輸入缺漏時結果也留空，不以零代替 */
  const calc = (sheet: string, addr: string, label: string, formula: string, inputs: string[], fn: (...v: number[]) => number, format: Cell['format'] = 'int') => {
    const ids = inputs.map(i => (i.includes('!') ? i : `${sheet}!${i}`))
    const values = ids.map(val)
    const ok = values.every((v): v is number => v !== null)
    return make(sheet, addr, label, { formula, inputs: ids, format, value: ok ? fn(...(values as number[])) : null, missing: ok ? undefined : '待補證' })
  }
  const sum = (sheet: string, col: string, label: string, from: number, to: number) =>
    calc(sheet, `${col}${to + 1}`, label, `=SUM(${col}${from}:${col}${to})`,
      Array.from({ length: to - from + 1 }, (_, i) => `${col}${from + i}`), (...v) => v.reduce((a, b) => a + b, 0))
  const blank = (sheet: string, addr: string) => make(sheet, addr, '', {})

  const w1: Row[] = MONTHS.map((m, i) => {
    const r = i + 2, d = `monthly-${m}`
    return { head: [`${m} 月`], cells: [
      src('W1', `B${r}`, `${m} 月期初庫存`, `${d}.opening`),
      src('W1', `C${r}`, `${m} 月進廠量`, `${d}.inbound`),
      src('W1', `D${r}`, `${m} 月投料處理量`, `${d}.processed`),
      calc('W1', `E${r}`, `${m} 月重算期末庫存`, `=B${r}+C${r}-D${r}`, [`B${r}`, `C${r}`, `D${r}`], (b, c, x) => b + c - x),
      src('W1', `F${r}`, `${m} 月月報期末庫存`, `${d}.closing`),
      calc('W1', `G${r}`, `${m} 月帳列差異`, `=E${r}-F${r}`, [`E${r}`, `F${r}`], (a, b) => a - b),
      src('W1', `H${r}`, `${m} 月實際盤點`, `count-${m}.counted`),
      calc('W1', `I${r}`, `${m} 月盤點差異`, `=H${r}-E${r}`, [`H${r}`, `E${r}`], (a, b) => a - b),
    ] }
  })
  w1.push({ head: ['合計'], total: true, cells: [
    blank('W1', 'B8'), sum('W1', 'C', '上半年進廠量合計', 2, 7), sum('W1', 'D', '上半年投料處理量合計', 2, 7),
    ...['E8', 'F8', 'G8', 'H8', 'I8'].map(a => blank('W1', a)),
  ] })

  const last = SAMPLE_META.length + 1
  const w2: Row[] = SAMPLE_META.map((s, i) => {
    const r = i + 2
    return { head: [s.date, VOUCHER_BY_ID.get(s.ticket)!.no], cells: [
      src('W2', `C${r}`, `${s.date} 磅單總重`, `${s.ticket}.gross`),
      src('W2', `D${r}`, `${s.date} 磅單空重`, `${s.ticket}.tare`),
      src('W2', `E${r}`, `${s.date} 磅單淨重`, `${s.ticket}.net`),
      calc('W2', `F${r}`, `${s.date} 重算淨重`, `=C${r}-D${r}`, [`C${r}`, `D${r}`], (a, b) => a - b),
      src('W2', `G${r}`, `${s.date} 發票重量`, `${s.invoice}.qty`),
      calc('W2', `H${r}`, `${s.date} 磅單核算差異`, `=E${r}-F${r}`, [`E${r}`, `F${r}`], (a, b) => a - b),
      calc('W2', `I${r}`, `${s.date} 磅單與發票差異`, `=E${r}-G${r}`, [`E${r}`, `G${r}`], (a, b) => a - b),
    ] }
  })
  w2.push({ head: ['合計', ''], total: true, cells: [
    blank('W2', `C${last + 1}`), blank('W2', `D${last + 1}`), sum('W2', 'E', '抽查磅單淨重合計', 2, last),
    sum('W2', 'F', '抽查重算淨重合計', 2, last), sum('W2', 'G', '抽查發票重量合計', 2, last),
    blank('W2', `H${last + 1}`), blank('W2', `I${last + 1}`),
  ] })

  const w3: Row[] = MONTHS.map((m, i) => {
    const r = i + 2
    return { head: [`${m} 月`], cells: [
      calc('W3', `B${r}`, `${m} 月投料處理量`, `=W1!D${r}`, [`W1!D${r}`], a => a),
      src('W3', `C${r}`, `${m} 月粗鉛產出量`, `monthly-${m}.leadOut`),
      calc('W3', `D${r}`, `${m} 月粗鉛產出比率`, `=C${r}/B${r}`, [`C${r}`, `B${r}`], (a, b) => a / b, 'pct'),
      src('W3', `E${r}`, `${m} 月粗鉛出廠量`, `monthly-${m}.leadShipped`),
      src('W3', `F${r}`, `${m} 月用電度數`, `power-${m}.kwh`),
      calc('W3', `G${r}`, `${m} 月每度電處理量`, `=B${r}/F${r}`, [`B${r}`, `F${r}`], (a, b) => a / b, 'dec'),
    ] }
  })
  w3.push({ head: ['合計'], total: true, cells: [
    sum('W3', 'B', '上半年投料處理量', 2, 7), sum('W3', 'C', '上半年粗鉛產出量', 2, 7),
    calc('W3', 'D8', '上半年粗鉛產出比率', '=C8/B8', ['C8', 'B8'], (a, b) => a / b, 'pct'),
    sum('W3', 'E', '上半年粗鉛出廠量', 2, 7), sum('W3', 'F', '上半年用電度數', 2, 7),
    calc('W3', 'G8', '上半年每度電處理量', '=B8/F8', ['B8', 'F8'], (a, b) => a / b, 'dec'),
  ] })

  const w4: Row[] = MONTHS.map((m, i) => {
    const r = i + 2, d = `cert-${m}`
    return { head: [`${m} 月`], cells: [
      calc('W4', `B${r}`, `${m} 月月報投料處理量`, `=W1!D${r}`, [`W1!D${r}`], a => a),
      src('W4', `C${r}`, `${m} 月證明單處理量`, `${d}.processed`),
      calc('W4', `D${r}`, `${m} 月處理量差異`, `=B${r}-C${r}`, [`B${r}`, `C${r}`], (a, b) => a - b),
      src('W4', `E${r}`, `${m} 月扣量`, `${d}.deducted`),
      src('W4', `F${r}`, `${m} 月緩發量`, `${d}.deferred`),
      calc('W4', `G${r}`, `${m} 月重算認證量`, `=C${r}-E${r}-F${r}`, [`C${r}`, `E${r}`, `F${r}`], (a, b, c) => a - b - c),
      src('W4', `H${r}`, `${m} 月核發認證量`, `${d}.net`),
      calc('W4', `I${r}`, `${m} 月認證量差異`, `=G${r}-H${r}`, [`G${r}`, `H${r}`], (a, b) => a - b),
    ] }
  })
  w4.push({ head: ['合計'], total: true, cells: [
    sum('W4', 'B', '上半年月報投料處理量', 2, 7), sum('W4', 'C', '上半年證明單處理量', 2, 7), blank('W4', 'D8'),
    sum('W4', 'E', '上半年扣量', 2, 7), sum('W4', 'F', '上半年緩發量', 2, 7), sum('W4', 'G', '上半年重算認證量', 2, 7),
    sum('W4', 'H', '上半年核發認證量', 2, 7), blank('W4', 'I8'),
  ] })

  return { cells, sheets: [
    { id: 'W1', name: '處理量與庫存', headCols: 1, headers: ['月份', '期初庫存', '進廠量', '投料處理量', '重算期末', '月報期末', '帳列差異', '實際盤點', '盤點差異'], rows: w1 },
    { id: 'W2', name: '進廠抽查', headCols: 2, headers: ['日期', '磅單編號', '總重', '空重', '磅單淨重', '重算淨重', '發票重量', '核算差異', '發票差異'], rows: w2 },
    { id: 'W3', name: '產出與用電', headCols: 1, headers: ['月份', '投料處理量', '粗鉛產出', '產出比率', '粗鉛出廠', '用電度數', '公斤／度'], rows: w3 },
    { id: 'W4', name: '認證量', headCols: 1, headers: ['月份', '月報處理量', '證明單處理量', '處理量差異', '扣量', '緩發量', '重算認證量', '核發認證量', '認證量差異'], rows: w4 },
  ] }
}

export function formatValue(cell: Pick<Cell, 'value' | 'format'>): string {
  if (cell.value === null) return ''
  if (cell.format === 'pct') return `${(cell.value * 100).toFixed(2)}%`
  if (cell.format === 'dec') return cell.value.toFixed(3)
  return cell.value.toLocaleString('en-US')
}

/** 沿公式往下找出所有原始憑證欄位（去重、保留順序） */
export function traceSources(wp: Workpaper, cellId: string, seen = new Set<string>()): string[] {
  const cell = wp.cells.get(cellId)
  if (!cell || seen.has(cellId)) return []
  seen.add(cellId)
  const own = cell.source ? [cell.source] : []
  return [...new Set([...own, ...cell.inputs.flatMap(i => traceSources(wp, i, seen))])]
}

/** 反向：哪些儲存格直接或間接用到這個憑證欄位 */
export function cellsUsing(wp: Workpaper, ref: string): Cell[] {
  return [...wp.cells.values()].filter(c => traceSources(wp, c.id).includes(ref))
}

export type IssueKind = 'ticket-net' | 'invoice-diff' | 'count-missing' | 'mismatch'
/** id 含當下數值：數值一變，先前記錄的處理方式就不再適用 */
export interface Issue { id: string; kind: IssueKind; title: string; detail: string; cell: string; ref?: string }

/** 例外由規則計算得出，不是寫死的清單 */
export function findIssues(wp: Workpaper): Issue[] {
  const issues: Issue[] = []
  const get = (id: string) => wp.cells.get(id)!
  const text = (id: string) => formatValue(get(id))
  const add = (kind: IssueKind, cell: string, key: string, title: string, detail: string, ref?: string) =>
    issues.push({ id: `${kind}:${cell}:${key}`, kind, cell, title, detail, ref })

  SAMPLE_META.forEach((s, i) => {
    const r = i + 2
    const net = get(`W2!H${r}`), inv = get(`W2!I${r}`)
    const key = ['E', 'F', 'G'].map(c => get(`W2!${c}${r}`).value).join('/')
    if (net.value) {
      add('ticket-net', `W2!E${r}`, key, `${s.date} 磅單淨重與總重減空重不符`,
        `淨重是 ${text(`W2!E${r}`)}，總重減空重是 ${text(`W2!F${r}`)}${inv.value ? `，發票重量是 ${text(`W2!G${r}`)}` : ''}。請對照影像確認。`, `${s.ticket}.net`)
    } else if (inv.value) {
      add('invoice-diff', `W2!I${r}`, key, `${s.date} 磅單與發票重量相差 ${Math.abs(inv.value).toLocaleString('en-US')} kg`,
        `磅單 ${text(`W2!E${r}`)}，發票 ${text(`W2!G${r}`)}。請對照影像；如果單據本身就不同，請記錄原因。`, `${s.invoice}.qty`)
    }
  })
  for (const m of MONTHS) {
    const r = m + 1
    const differ = (a: string, b: string, title: string, la: string, lb: string, ref?: string) => {
      const x = get(a), y = get(b)
      if (x.value !== null && y.value !== null && x.value !== y.value) add('mismatch', a, `${x.value}/${y.value}`, title, `${la} ${text(a)}，${lb} ${text(b)}。請對照影像確認。`, ref)
    }
    differ(`W1!F${r}`, `W1!E${r}`, `${m} 月期末庫存與月報不符`, '月報', '重算', `monthly-${m}.closing`)
    if (m > 1) differ(`W1!B${r}`, `W1!E${r - 1}`, `${m} 月期初與 ${m - 1} 月期末不符`, '本月期初', '上月期末', `monthly-${m}.opening`)
    differ(`W4!C${r}`, `W4!B${r}`, `${m} 月證明單處理量與月報不符`, '證明單', '月報', `cert-${m}.processed`)
    differ(`W4!H${r}`, `W4!G${r}`, `${m} 月核發認證量與重算不符`, '核發', '重算', `cert-${m}.net`)
    if (get(`W1!H${r}`).value === null) add('count-missing', `W1!H${r}`, '', `${m} 月庫存盤點表未收到`,
      `${m} 月實際盤點與盤點差異留空，標示「待補證」。系統不會用帳列數代替。`)
  }
  return issues
}

export interface Check { name: string; scope: string; total: number; passed: number; cells: string[] }
export function runChecks(wp: Workpaper): Check[] {
  const col = (sheet: string, c: string, rows: number) => Array.from({ length: rows }, (_, i) => wp.cells.get(`${sheet}!${c}${i + 2}`)!)
  const zero = (name: string, scope: string, cells: Cell[]): Check => ({ name, scope, total: cells.length, passed: cells.filter(c => c.value === 0).length, cells: cells.map(c => c.id) })
  const carry = MONTHS.slice(1).filter(m => wp.cells.get(`W1!B${m + 1}`)!.value === wp.cells.get(`W1!E${m}`)!.value).length
  const counted = col('W1', 'H', 6)
  return [
    zero('重算每月期末庫存，與月報核對', '1 至 6 月', col('W1', 'G', 6)),
    { name: '核對本月期初與上月期末', scope: '2 至 6 月', total: 5, passed: carry, cells: MONTHS.slice(1).flatMap(m => [`W1!B${m + 1}`, `W1!E${m}`]) },
    { name: '取得庫存盤點表並計算盤點差異', scope: '1 至 6 月', total: 6, passed: counted.filter(c => c.value !== null).length, cells: col('W1', 'I', 6).map(c => c.id) },
    zero('抽查磅單，重算總重減空重', `${SAMPLE_META.length} 車次`, col('W2', 'H', SAMPLE_META.length)),
    zero('抽查磅單，與進貨發票核對重量', `${SAMPLE_META.length} 車次`, col('W2', 'I', SAMPLE_META.length)),
    zero('月報處理量與認證量證明單核對', '1 至 6 月', col('W4', 'D', 6)),
    zero('重算認證量，與核發數核對', '1 至 6 月', col('W4', 'I', 6)),
  ]
}

/** 草稿識別碼：任何數值變動都會改變，用來確認核准的是同一份草稿 */
export function digest(wp: Workpaper, notes: Record<string, string>): string {
  const text = [...wp.cells.values()].map(c => `${c.id}=${c.value}`).join('|') + JSON.stringify(Object.entries(notes).sort())
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193)
  return (h >>> 0).toString(16).padStart(8, '0').toUpperCase()
}

export const lowConfidence = (overrides: Overrides) =>
  VOUCHERS.flatMap(v => v.fields.filter(f => f.confidence < LOW_CONFIDENCE && !(`${v.id}.${f.key}` in overrides)).map(f => `${v.id}.${f.key}`))
