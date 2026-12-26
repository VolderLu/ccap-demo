import { useState } from 'react'
import { KIND_LABEL, LOW_CONFIDENCE, VOUCHERS, VOUCHER_BY_ID, type DocKind } from '../data.ts'
import { go, useApp } from '../ctx.ts'
import { cellsUsing, formatValue } from '../engine.ts'
import { VoucherDoc } from '../VoucherDoc.tsx'
import { FieldEditor } from '../FieldEditor.tsx'

export function Vouchers({ arg }: { arg?: string }) {
  const { s, wp, ready } = useApp()
  const [docId, key] = (arg ?? 'monthly-1').split('.')
  const v = VOUCHER_BY_ID.get(docId) ?? VOUCHERS[0]
  const active = v.fields.find(f => f.key === key)?.key
  const [kind, setKind] = useState<DocKind>(v.kind)
  const [seen, setSeen] = useState(docId)
  if (seen !== docId) { setSeen(docId); setKind(v.kind) }
  const used = active && ready ? cellsUsing(wp, `${v.id}.${active}`) : []

  return (
    <main className="page vouchers">
      <aside className="sheet v-list" aria-label="憑證清單">
        <label>憑證類別
          <select value={kind} onChange={e => { const k = e.target.value as DocKind; setKind(k); go('vouchers', VOUCHERS.find(x => x.kind === k)!.id) }}>
            {(Object.keys(KIND_LABEL) as DocKind[]).map(k => <option key={k} value={k}>{KIND_LABEL[k]}（{VOUCHERS.filter(x => x.kind === k).length}）</option>)}
          </select>
        </label>
        <ul>
          {VOUCHERS.filter(x => x.kind === kind).map(x => {
            const low = ready && x.fields.some(f => f.confidence < LOW_CONFIDENCE && !(`${x.id}.${f.key}` in s.overrides))
            return <li key={x.id}><button className={x.id === v.id ? 'on' : ''} aria-current={x.id === v.id || undefined} onClick={() => go('vouchers', x.id)}>{x.title}{low && <em>待確認</em>}</button></li>
          })}
          {kind === 'count' && <li className="gap">5 月庫存盤點表未收到</li>}
        </ul>
      </aside>
      <section className="v-doc" aria-label="憑證影像">
        <VoucherDoc voucher={v} active={active} showBoxes={ready} onField={k => go('vouchers', `${v.id}.${k}`)} />
        <p className="muted">{v.file} 第 {v.page} 頁。原檔已鎖定，更正只記在辨識結果，不會改動影像。</p>
      </section>
      <aside className="sheet v-fields" aria-label="辨識結果">
        <h2>辨識結果</h2>
        {!ready ? <p className="muted">還沒開始辨識。按上方「開始整理」後，這裡會列出讀到的欄位。</p> : (
          <>
            <ul className="fields">
              {v.fields.map(f => {
                const ref = `${v.id}.${f.key}`
                const fixed = ref in s.overrides
                const low = f.confidence < LOW_CONFIDENCE && !fixed
                return (
                  <li key={f.key} className={active === f.key ? 'on' : ''}>
                    <button onClick={() => go('vouchers', ref)} aria-pressed={active === f.key}>
                      <span>{f.label}<small className={low ? 'red' : ''}>{fixed ? '稽核員已處理' : `可信度 ${Math.round(f.confidence * 100)}%${low ? '，請確認' : ''}`}</small></span>
                      <b>{(s.overrides[ref] ?? f.ocr).toLocaleString('en-US')} <small>{f.unit}</small></b>
                    </button>
                    <FieldEditor key={`${ref}-${s.version}`} refId={ref} />
                  </li>
                )
              })}
            </ul>
            {active ? (
              <>
                <h3>這個數字用在底稿 {used.length} 格</h3>
                <ul className="src-list">
                  {used.map(c => <li key={c.id}><button onClick={() => go('trace', c.id)}><span>{c.label}<small>{wp.sheets.find(x => x.id === c.sheet)!.name} {c.addr}</small></span><b>{c.value === null ? '待補證' : formatValue(c)}</b></button></li>)}
                </ul>
              </>
            ) : <p className="muted">點選欄位，查看它用在底稿的哪些地方。</p>}
          </>
        )}
      </aside>
    </main>
  )
}
