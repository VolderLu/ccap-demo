import { MONTHS, PERIOD, SAMPLE_COUNT, SAMPLE_META, VENDOR } from './data.ts'
import { findIssues, formatValue, runChecks, type Cell, type Workpaper } from './engine.ts'
import type { State } from './state.ts'

/** 報告內容的唯一來源，畫面與 Word 匯出都讀這份，數字才會一致 */
export type Part = string | { cell: string }
export type Block =
  | { type: 'h'; text: string }
  | { type: 'p'; parts: Part[] }
  | { type: 'table'; head: string[]; rows: { parts: Part[]; checks?: string[]; bad?: boolean }[]; rightFrom: number }
  | { type: 'list'; items: { title: string; note?: string }[] }
  | { type: 'blank'; text: string }

export const REPORT_TITLE = '廢鉛蓄電池處理及認證量會計稽核報告'
export const REPORT_SUB = `${VENDOR}　${PERIOD}（115 年 1 月 1 日至 6 月 30 日）`

const c = (cell: string): Part => ({ cell })
export const cellText = (cell: Cell) => (cell.value === null ? '待補證' : formatValue(cell))

export function reportBlocks(wp: Workpaper, s: Pick<State, 'notes' | 'conclusion'>): Block[] {
  const total = SAMPLE_COUNT + 2
  const issues = findIssues(wp)
  return [
    { type: 'h', text: '一、已執行的核對工作' },
    { type: 'table', head: ['工作', '範圍', '相符'], rightFrom: 2,
      rows: runChecks(wp).map(k => ({ parts: [k.name, k.scope, `${k.passed} / ${k.total}`], checks: k.cells, bad: k.passed < k.total })) },
    { type: 'h', text: '二、處理量及庫存' },
    { type: 'p', parts: ['本期進廠 ', c('W1!C8'), ' 公斤，投料處理 ', c('W1!D8'), ' 公斤，6 月底重算庫存 ', c('W1!E7'), ' 公斤。'] },
    { type: 'table', head: ['月份', '期初庫存', '進廠量', '投料處理量', '期末庫存', '盤點差異'], rightFrom: 1,
      rows: MONTHS.map(m => ({ parts: [`${m} 月`, ...['B', 'C', 'D', 'E', 'I'].map(x => c(`W1!${x}${m + 1}`))] })) },
    { type: 'h', text: '三、進廠量抽查' },
    { type: 'p', parts: [`抽查 ${SAMPLE_COUNT} 車次，磅單淨重合計 `, c(`W2!E${total}`), ' 公斤，重算淨重合計 ', c(`W2!F${total}`), ' 公斤，發票重量合計 ', c(`W2!G${total}`), ' 公斤。'] },
    { type: 'table', head: ['日期', '磅單淨重', '重算淨重', '發票重量', '與發票差異'], rightFrom: 1,
      rows: SAMPLE_META.map((x, i) => ({ parts: [x.date, ...['E', 'F', 'G', 'I'].map(k => c(`W2!${k}${i + 2}`))] })) },
    { type: 'h', text: '四、再生料產出及用電' },
    { type: 'p', parts: ['本期粗鉛產出 ', c('W3!C8'), ' 公斤，占投料處理量 ', c('W3!D8'), '，粗鉛出廠 ', c('W3!E8'), ' 公斤。用電 ', c('W3!F8'), ' 度，平均每度電處理 ', c('W3!G8'), ' 公斤。'] },
    { type: 'table', head: ['月份', '投料處理量', '粗鉛產出', '產出比率', '用電度數', '公斤／度'], rightFrom: 1,
      rows: MONTHS.map(m => ({ parts: [`${m} 月`, ...['B', 'C', 'D', 'F', 'G'].map(x => c(`W3!${x}${m + 1}`))] })) },
    { type: 'h', text: '五、認證量' },
    { type: 'p', parts: ['月報投料處理量 ', c('W4!B8'), ' 公斤，證明單處理量 ', c('W4!C8'), ' 公斤。本期扣量 ', c('W4!E8'), ' 公斤，緩發 ', c('W4!F8'), ' 公斤，核發認證量 ', c('W4!H8'), ' 公斤，重算結果為 ', c('W4!G8'), ' 公斤。'] },
    { type: 'h', text: '六、差異及待補事項' },
    issues.length ? { type: 'list', items: issues.map(i => ({ title: i.title, note: s.notes[i.id] })) } : { type: 'p', parts: ['沒有待說明的差異。'] },
    { type: 'h', text: '七、會計師結論' },
    s.conclusion ? { type: 'p', parts: [s.conclusion] } : { type: 'blank', text: '由會計師於定稿時填寫，AI 不提供結論。' },
  ]
}

/** 直接或間接用到某一格的所有儲存格（含自己） */
export function dependents(wp: Workpaper, id: string): Set<string> {
  const out = new Set([id])
  // 儲存格依計算順序建立，掃描一次即可涵蓋所有下游
  for (const cell of wp.cells.values()) if (cell.inputs.some(i => out.has(i))) out.add(cell.id)
  return out
}

export function directCell(wp: Workpaper, ref: string): string | undefined {
  for (const cell of wp.cells.values()) if (cell.source === ref) return cell.id
}

export const fileStem = (s: Pick<State, 'stage' | 'version'>) =>
  `${VENDOR}_115上半年_${s.stage === 'final' ? '定稿' : '草稿'}第${s.version}版`
export const statusText = (s: Pick<State, 'stage' | 'version'>) =>
  s.stage === 'final' ? `定稿，第 ${s.version} 版` : `草稿，第 ${s.version} 版，未經會計師定稿`
