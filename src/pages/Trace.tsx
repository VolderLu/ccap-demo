import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { go, useApp } from '../ctx.ts'
import { Empty } from '../bits.tsx'
import { CorrectForm } from '../CorrectForm.tsx'
import { LOW_CONFIDENCE } from '../data.ts'
import { formatValue, readField, traceSources } from '../engine.ts'
import { exportFile } from '../export.ts'
import { cellText, dependents, directCell, REPORT_SUB, REPORT_TITLE, reportBlocks, type Part } from '../report.ts'
import { VoucherDoc } from '../VoucherDoc.tsx'

type Pane = 'report' | 'sheet' | 'doc'
type Pt = { x: number; y: number }
const letter = (i: number) => String.fromCharCode(65 + i)
/** 直角折線加圓角：沿格線與窗格間隙走，不蓋住數字 */
function route(pts: Pt[]): string {
  let d = `M${pts[0].x} ${pts[0].y}`
  for (let i = 1; i < pts.length - 1; i++) {
    const [a, b, c] = [pts[i - 1], pts[i], pts[i + 1]]
    const r1 = Math.min(6, Math.hypot(b.x - a.x, b.y - a.y) / 2), r2 = Math.min(6, Math.hypot(c.x - b.x, c.y - b.y) / 2)
    d += `L${b.x - Math.sign(b.x - a.x) * r1} ${b.y - Math.sign(b.y - a.y) * r1}Q${b.x} ${b.y} ${b.x + Math.sign(c.x - b.x) * r2} ${b.y + Math.sign(c.y - b.y) * r2}`
  }
  const end = pts[pts.length - 1]
  return `${d}L${end.x} ${end.y}`
}

/** 把目標捲到窗格中央；已完整看得到就不動 */
function reveal(pane: HTMLElement | null, target: Element | null | undefined) {
  if (!pane || !target) return
  const p = pane.getBoundingClientRect(), t = target.getBoundingClientRect()
  if (t.top < p.top + 40 || t.bottom > p.bottom - 20) pane.scrollTop += t.top - p.top - (p.height - t.height) / 2
  if (t.left < p.left + 90 || t.right > p.right - 10) pane.scrollLeft += t.left - p.left - (p.width - t.width) / 2
}

function Threads({ root, dep }: { root: RefObject<HTMLElement | null>; dep: string }) {
  const [paths, setPaths] = useState<string[]>([])
  // 用 useEffect：首次掛載時，父層的 root ref 要等 layout 階段結束才有值
  useEffect(() => {
    const el = root.current
    if (!el) return
    let raf = 0
    const find = (pane: Pane, q: string) => {
      const box = el.querySelector(`[data-pane=${pane}]`)?.getBoundingClientRect()
      const r = el.querySelector(`[data-pane=${pane}] ${q}`)?.getBoundingClientRect()
      if (!box || !r) return null
      const x = r.left + r.width / 2, y = r.top + r.height / 2
      return y > box.top && y < box.bottom && x > box.left && x < box.right ? r : null
    }
    const draw = () => {
      const o = el.getBoundingClientRect()
      const num = find('report', '[data-link=main]'), cell = find('sheet', 'td.sel'), mark = find('doc', '.paper-mark')
      const out: string[] = []
      if (matchMedia('(min-width: 1080px)').matches) {
        const gapX = el.querySelector('[data-pane=sheet]')!.getBoundingClientRect().left - 6 - o.left
        const gapY = el.querySelector('[data-pane=doc]')!.getBoundingClientRect().top - 6 - o.top
        if (num && cell) {
          const y1 = num.bottom - o.top, y2 = cell.bottom - o.top
          out.push(route([{ x: num.right - o.left, y: y1 }, { x: gapX, y: y1 }, { x: gapX, y: y2 }, { x: cell.left - o.left, y: y2 }]))
        }
        if (cell && mark) {
          const x1 = cell.right - o.left, x2 = mark.left - 16 - o.left, y = mark.top + mark.height / 2 - o.top
          out.push(route([{ x: x1, y: cell.bottom - o.top }, { x: x1, y: gapY }, { x: x2, y: gapY }, { x: x2, y }, { x: mark.left - o.left, y }]))
        }
      }
      setPaths(p => (p.join() === out.join() ? p : out))
    }
    const queue = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(draw) }
    queue()
    const ro = new ResizeObserver(queue)
    ro.observe(el)
    el.addEventListener('scroll', queue, { passive: true, capture: true })
    return () => { cancelAnimationFrame(raf); ro.disconnect(); el.removeEventListener('scroll', queue, { capture: true }) }
  }, [root, dep])
  return <svg className="threads" aria-hidden="true">{paths.map((d, i) => <g key={i}><path d={d} className="t-glow" /><path d={d} className="t-line" /></g>)}</svg>
}

const LABEL: Record<Pane, string> = { report: '報告', sheet: '底稿', doc: '憑證' }
const STRIP = '40px'

export function Trace({ arg, full, onFull }: { arg?: string; full: boolean; onFull: (v: boolean) => void }) {
  const { s, wp, ready, issues, dispatch } = useApp()
  const root = useRef<HTMLElement>(null), rBody = useRef<HTMLDivElement>(null), sBody = useRef<HTMLDivElement>(null), dBody = useRef<HTMLDivElement>(null)
  const [max, setMax] = useState<Pane | null>(null)
  const [shut, setShut] = useState<Pane[]>([])
  const [listShut, setListShut] = useState(false)
  const [busy, setBusy] = useState<'xlsx' | 'docx' | null>(null)
  const [failed, setFailed] = useState(false)
  const [first, second] = (arg ?? 'W1!C8').split('~')
  const cellId = wp.cells.has(first) ? first : directCell(wp, first) ?? 'W1!C8'
  const cell = wp.cells.get(cellId)!
  const sources = useMemo(() => traceSources(wp, cellId), [wp, cellId])
  const ref = second && sources.includes(second) ? second : sources[0]
  const hit = ref ? readField(ref, s.overrides) : null
  const [tab, setTab] = useState(cell.sheet)
  const sheet = wp.sheets.find(x => x.id === tab)!
  const down = useMemo(() => dependents(wp, cellId), [wp, cellId])
  const blocks = useMemo(() => reportBlocks(wp, s), [wp, s])
  const flagged = new Set(issues.map(i => i.cell))

  // 報告上最貼近選取格的位置：本身 → 引用它的數字 → 用到它的核對工作
  const main = useMemo(() => {
    const nums: string[] = [], checks: string[] = []
    for (const b of blocks) {
      if (b.type === 'p') b.parts.forEach(p => typeof p !== 'string' && nums.push(p.cell))
      if (b.type === 'table') b.rows.forEach(r => {
        r.parts.forEach(p => typeof p !== 'string' && nums.push(p.cell))
        if (r.checks?.some(k => down.has(k))) checks.push(r.parts[0] as string)
      })
    }
    return nums.includes(cellId) ? cellId : nums.find(n => down.has(n)) ?? checks[0]
  }, [blocks, down, cellId])

  useEffect(() => { setTab(cell.sheet) }, [cell.sheet, cellId])
  useLayoutEffect(() => {
    if (!ready) return
    reveal(rBody.current, rBody.current?.querySelector('[data-link=main]'))
    reveal(sBody.current, sBody.current?.querySelector('td.sel'))
    reveal(dBody.current, dBody.current?.querySelector('.paper-mark'))
  }, [cellId, ref, ready, max, tab, main, shut, listShut, full])
  useEffect(() => {
    const on = (e: KeyboardEvent) => { if (e.key === 'Escape') { setMax(null); onFull(false) } }
    addEventListener('keydown', on)
    return () => removeEventListener('keydown', on)
  }, [onFull])

  if (!ready) return <Empty what="底稿與報告" />

  const pick = (id: string, source?: string) => go('trace', source ? `${id}~${source}` : id)
  const save = async (kind: 'xlsx' | 'docx') => {
    setBusy(kind); setFailed(false)
    try {
      await exportFile(kind, wp, s)
      dispatch({ type: 'export', what: `匯出${kind === 'xlsx' ? '工作底稿 Excel' : '稽核報告 Word'}（第 ${s.version} 版${s.stage === 'final' ? '定稿' : '草稿'}）` })
    } catch { setFailed(true) } finally { setBusy(null) }
  }

  let marked = false
  const isMain = (key: string) => { if (marked || key !== main) return undefined; marked = true; return 'main' }
  const show = (p: Part, i: number): ReactNode => {
    if (typeof p === 'string') return p
    const c = wp.cells.get(p.cell)!
    return <button key={i} className={`num ${c.value === null ? 'miss' : ''} ${down.has(c.id) && c !== cell ? 'rel' : ''}`} data-link={isMain(c.id)} aria-pressed={c === cell} title={c.label} onClick={() => pick(c.id)}>{cellText(c)}</button>
  }
  const isShut = (p: Pane) => !max && shut.includes(p)
  const strip = (p: Pane) => <button className="strip" aria-expanded={false} onClick={() => setShut(shut.filter(x => x !== p))}>展開{LABEL[p]}</button>
  const rightShut = isShut('sheet') && isShut('doc')
  const layout = max ? undefined : {
    gridTemplateColumns: isShut('report') ? `${STRIP} minmax(0, 1fr)` : rightShut ? `minmax(0, 1fr) ${STRIP}` : undefined,
    gridTemplateRows: rightShut ? 'minmax(0, 1fr) minmax(0, 1fr)' : isShut('sheet') ? `${STRIP} minmax(0, 1fr)` : isShut('doc') ? `minmax(0, 1fr) ${STRIP}` : undefined,
  }
  const cls = (p: Pane) => `pane p-${p} ${isShut(p) ? 'shut' : ''} ${isShut(p) && (p === 'report' || rightShut) ? 'upright' : ''}`
  const head = (pane: Pane, title: string, extra?: ReactNode) => (
    <header className="pane-head"><h2>{title}</h2>{extra}
      {!max && shut.length < 2 && <button className="zoom" aria-expanded onClick={() => setShut([...shut, pane])}>收合<span className="sr">{title}</span></button>}
      <button className="zoom" aria-pressed={max === pane} onClick={() => setMax(max === pane ? null : pane)}>{max === pane ? '還原三區' : '放大'}<span className="sr">{title}</span></button></header>
  )
  const low = hit && hit.field.confidence < LOW_CONFIDENCE && !(ref in s.overrides)
  // 更正後仍核算不符時，保留表單讓稽核員再改
  const retry = hit && ref in s.overrides && issues.some(i => i.ref === ref)

  return (
    <main className={`trio ${max ? `max-${max}` : ''}`} ref={root} style={layout}>
      <section className={cls('report')} data-pane="report" aria-label="報告">
        {isShut('report') ? strip('report') : <>{head('report', '報告', <><button className="zoom" aria-pressed={full} onClick={() => onFull(!full)}>{full ? '顯示選單列' : '完整檢視'}</button><button className="btn quiet sm" disabled={!!busy} onClick={() => save('docx')}>{busy === 'docx' ? '匯出中' : '匯出 Word'}</button></>)}
        <div className="pane-body paper" ref={rBody}>
          <p className={`stamp ${s.stage === 'final' ? 'final' : ''}`}>{s.stage === 'final' ? '已定稿' : `草稿第 ${s.version} 版`}</p>
          <h1>{REPORT_TITLE}</h1>
          <p>{REPORT_SUB}</p>
          {blocks.map((b, i) => {
            if (b.type === 'h') return <h3 key={i}>{b.text}</h3>
            if (b.type === 'p') return <p key={i}>{b.parts.map(show)}</p>
            if (b.type === 'blank') return <p key={i} className="blank">{b.text}</p>
            if (b.type === 'list') return <ol key={i}>{b.items.map(x => <li key={x.title}><b>{x.title}</b>：{x.note ?? <span className="red">尚未處理</span>}</li>)}</ol>
            return (
              <table key={i}>
                <thead><tr>{b.head.map((h, j) => <th key={h} className={j >= b.rightFrom ? 'r' : ''}>{h}</th>)}</tr></thead>
                <tbody>{b.rows.map((r, k) => (
                  <tr key={k} className={r.checks?.some(x => down.has(x)) ? 'rel' : ''}>
                    {r.parts.map((p, j) => <td key={j} className={`${j >= b.rightFrom ? 'r' : ''} ${r.bad && j === 2 ? 'red' : ''}`}>
                      {r.checks && j === 2 ? <span data-link={isMain(r.parts[0] as string)}>{p as string}</span> : show(p, j)}</td>)}
                  </tr>
                ))}</tbody>
              </table>
            )
          })}
        </div></>}
      </section>

      <section className={cls('sheet')} data-pane="sheet" aria-label="底稿">
        {isShut('sheet') ? strip('sheet') : <>{head('sheet', '底稿', <>
          <div className="tabs" role="group" aria-label="工作表">{wp.sheets.map(x => <button key={x.id} aria-pressed={x === sheet} onClick={() => setTab(x.id)}>{x.name}</button>)}</div>
          <button className="btn quiet sm" disabled={!!busy} onClick={() => save('xlsx')}>{busy === 'xlsx' ? '匯出中' : '匯出 Excel'}</button></>)}
        <div className="formula"><span className="addr">{cell.addr}</span><span>{cell.label}</span><code>{cell.formula ?? (cell.value === null ? '沒有收到憑證' : '取自憑證')}</code><b>{cellText(cell)}</b></div>
        <div className="pane-body" ref={sBody}>
          <table className="grid">
            <thead>
              <tr className="letters"><th />{sheet.headers.map((h, i) => <th key={h}>{letter(i)}</th>)}</tr>
              <tr><th className="rn">1</th>{sheet.headers.map(h => <th key={h}>{h}</th>)}</tr>
            </thead>
            <tbody>{sheet.rows.map((r, i) => (
              <tr key={i} className={r.total ? 'total' : ''}>
                <th className="rn">{i + 2}</th>
                {r.head.map((h, j) => <td key={j} className="h">{h}</td>)}
                {r.cells.map(c => c.label ? (
                  <td key={c.id} className={[c === cell && 'sel', cell.inputs.includes(c.id) && 'inp', flagged.has(c.id) && 'flag', c.missing && 'miss'].filter(Boolean).join(' ')}>
                    <button aria-label={`${c.label} ${cellText(c)}`} aria-pressed={c === cell} onClick={() => pick(c.id)}>{c.missing ?? formatValue(c)}</button>
                  </td>
                ) : <td key={c.id} />)}
              </tr>
            ))}</tbody>
          </table>
          <p className="legend"><span><i className="k-inp" />計算式用到</span><span><i className="k-flag" />有例外</span></p>
        </div></>}
      </section>

      <section className={cls('doc')} data-pane="doc" aria-label="憑證">
        {isShut('doc') ? strip('doc') : <>{head('doc', '憑證', <><span className="pane-note">{hit ? `${hit.voucher.file} 第 ${hit.voucher.page} 頁` : '未收到'}</span><button className="zoom" aria-expanded={!listShut} onClick={() => setListShut(!listShut)}>{listShut ? '顯示來源清單' : '隱藏來源清單'}</button></>)}
        <div className={`doc-split ${listShut ? 'solo' : ''}`}>
          {!listShut && <div className="doc-list">
            {sources.length > 0 ? <>
              <h3>來源 {sources.length} 筆</h3>
              <ul className="src-list">{sources.map(r => {
                const h = readField(r, s.overrides)!
                return <li key={r}><button className={r === ref ? 'on' : ''} aria-pressed={r === ref} onClick={() => pick(cellId, r)}><span>{h.voucher.title}<small>{h.field.label}</small></span><b>{h.value.toLocaleString('en-US')}</b></button></li>
              })}</ul>
            </> : <p className="muted">這一格沒有憑證可以對照。補件後會帶入並重算。</p>}
            {low && <><p className="warn-text">手寫字跡可信度 {Math.round(hit.field.confidence * 100)}%，請看影像確認。</p><CorrectForm key={ref} refId={ref} /></>}
            {retry && <><p className="warn-text">確認後的數值仍與總重減空重不符，請再檢查。</p><CorrectForm key={`${ref}-${s.version}`} refId={ref} /></>}
            {ref && ref in s.overrides && !retry && <p className="ok-text">原辨識值 {hit!.field.ocr.toLocaleString('en-US')}，稽核員已更正。</p>}
          </div>}
          <div className="pane-body doc-body" ref={dBody}>
            {hit && <VoucherDoc voucher={hit.voucher} active={hit.field.key} showBoxes onField={k => { const id = directCell(wp, `${hit.voucher.id}.${k}`); if (id) pick(id) }} />}
          </div>
        </div></>}
      </section>
      {failed && <p className="toast" role="alert">匯出失敗。請重新整理頁面後再試一次。</p>}
      {!max && <Threads root={root} dep={`${cellId}|${ref}|${tab}|${s.version}|${main}|${shut}|${listShut}|${full}`} />}
    </main>
  )
}
