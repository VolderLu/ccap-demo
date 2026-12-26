import { useState } from 'react'
import { useApp, go } from '../ctx.ts'
import { Empty } from '../bits.tsx'
import { FieldEditor } from '../FieldEditor.tsx'
import { LOW_CONFIDENCE } from '../data.ts'
import { readField, type Issue, type IssueKind } from '../engine.ts'
import { VoucherDoc } from '../VoucherDoc.tsx'

const SUGGEST: Record<IssueKind, string[]> = {
  'ticket-net': ['單據本身計算有誤，已請廠商確認', '保留單據數值，列入報告差異說明'],
  mismatch: ['單據本身不一致，已請廠商確認', '保留兩個數值，列入報告差異說明'],
  'invoice-diff': ['發票數字誤植，已請廠商確認並更正', '保留兩個數值，列入報告差異說明'],
  'count-missing': ['已通知廠商補件，報告標示待補證', '改以現場盤點紀錄替代，待會計師同意'],
}

function IssueCard({ issue }: { issue: Issue }) {
  const { s, dispatch } = useApp()
  const [text, setText] = useState('')
  const hit = issue.ref ? readField(issue.ref, s.overrides) : null
  // 辨識可信度低的欄位要先看影像確認，才能改用文字說明
  const mustConfirm = hit && hit.field.confidence < LOW_CONFIDENCE && !(issue.ref! in s.overrides)
  return (
    <li className="issue">
      <h3>{issue.title}</h3>
      <p>{issue.detail}</p>
      {hit && <div className="crop"><VoucherDoc voucher={hit.voucher} active={hit.field.key} crop /></div>}
      <button className="link" onClick={() => go('trace', issue.cell)}>在勾稽頁查看</button>
      {hit && <FieldEditor key={`${issue.ref}-${s.version}`} refId={issue.ref!} />}
      {mustConfirm ? null : s.role === '稽核員' ? (
        <form onSubmit={e => { e.preventDefault(); dispatch({ type: 'note', issue: issue.id, text, title: issue.title }) }}>
          <div className="chips">{SUGGEST[issue.kind].map(t => <button type="button" key={t} aria-pressed={text === t} onClick={() => setText(t)}>{t}</button>)}</div>
          <label>處理方式<input value={text} onChange={e => setText(e.target.value)} placeholder="選用上方文字，或自行填寫" /></label>
          <button className="btn" disabled={!text.trim()}>記錄處理方式</button>
        </form>
      ) : <p className="muted">由稽核員處理。</p>}
    </li>
  )
}

export function Review() {
  const { s, dispatch, open, issues, ready } = useApp()
  const [reason, setReason] = useState('')
  const [text, setText] = useState('')
  if (!ready) return <Empty what="覆核項目" />
  const corrected = Object.entries(s.overrides)
  const noted = issues.filter(i => s.notes[i.id])

  return (
    <main className="page review">
      <section>
        <h1>{open.length ? `${open.length} 項例外待處理` : '例外都已處理'}</h1>
        <ul className="issues">{open.map(i => <IssueCard key={i.id} issue={i} />)}</ul>
        {(corrected.length > 0 || noted.length > 0) && <>
          <h2>已處理</h2>
          <ul className="handled">
            {corrected.map(([ref, v]) => { const h = readField(ref, s.overrides)!; return <li key={ref}><b>{h.voucher.title}{h.field.label}</b>{v === h.field.ocr ? '確認為 ' : `${h.field.ocr.toLocaleString('en-US')} 更正為 `}{v.toLocaleString('en-US')}，原因：{s.reasons[ref]}</li> })}
            {noted.map(i => <li key={i.id}><b>{i.title}</b>{s.notes[i.id]}</li>)}
          </ul>
        </>}
      </section>
      <aside className="sheet decide" aria-label="覆核與定稿">
        <h2>覆核與定稿</h2>
        <ol className="gate">
          <li className={s.stage === 'draft' ? 'now' : 'done'}><b>稽核員送出</b>{s.stage === 'draft' ? `第 ${s.version} 版草稿` : `第 ${s.version} 版已送出`}</li>
          <li className={s.stage === 'submitted' ? 'now' : s.stage === 'draft' ? '' : 'done'}><b>覆核員核准</b>{s.stage === 'submitted' ? '等待決定' : s.stage === 'draft' ? '尚未開始' : '已核准'}</li>
          <li className={s.stage === 'approved' ? 'now' : s.stage === 'final' ? 'done' : ''}><b>會計師定稿</b>{s.stage === 'final' ? '已鎖定' : '尚未定稿'}</li>
        </ol>
        {s.digest && <p className="muted">草稿識別碼 {s.digest}。內容一有變動就會失效，必須重新覆核。</p>}
        {s.returned && <p className="warn-text">覆核員退回：{s.returned}</p>}

        {s.stage === 'draft' && (s.role === '稽核員'
          ? <><button className="btn wide" disabled={open.length > 0} onClick={() => dispatch({ type: 'submit' })}>送出覆核</button>{open.length > 0 && <p className="muted">處理完左側例外後才能送出。</p>}</>
          : <p className="muted">等待稽核員處理例外並送出。</p>)}
        {s.stage === 'submitted' && (s.role === '覆核員' ? <>
          <button className="btn wide" onClick={() => dispatch({ type: 'approve' })}>核准草稿</button>
          <label>退回原因<input value={reason} onChange={e => setReason(e.target.value)} placeholder="例如：請補充發票差異的佐證" /></label>
          <button className="btn quiet wide" disabled={!reason.trim()} onClick={() => dispatch({ type: 'return', reason })}>退回草稿</button>
        </> : <p className="muted">送出的人不能核准自己的草稿。請切換為覆核員。</p>)}
        {s.stage === 'approved' && (s.role === '會計師' ? <>
          <label>會計師結論<textarea rows={5} value={text} onChange={e => setText(e.target.value)} /></label>
          <button className="link" onClick={() => setText('（示範文字）經執行前述核對工作，除第六節所列事項外，未發現其他重大差異。')}>填入示範文字</button>
          <button className="btn wide" disabled={!text.trim()} onClick={() => dispatch({ type: 'finalize', conclusion: text })}>定稿並鎖定</button>
        </> : <p className="muted">只有會計師可以填寫結論並定稿。</p>)}
        {s.stage === 'final' && <button className="btn wide" onClick={() => go('trace')}>查看定稿報告</button>}
      </aside>
    </main>
  )
}
