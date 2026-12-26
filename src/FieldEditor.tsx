import { useState } from 'react'
import { useApp } from './ctx.ts'
import { LOW_CONFIDENCE } from './data.ts'
import { readField } from './engine.ts'

const REASONS = ['辨識錯誤', '影像模糊，已向廠商確認', '影像與辨識值相符']
const OTHER = '其他'
const n2s = (n: number) => n.toLocaleString('en-US')

/** 單一辨識欄位的更正、再改與還原。呼叫端用 key 帶入版本號，更正後即重設。 */
export function FieldEditor({ refId }: { refId: string }) {
  const { s, issues, dispatch } = useApp()
  const { voucher, field, value } = readField(refId, s.overrides)!
  const fixed = refId in s.overrides
  const pending = field.confidence < LOW_CONFIDENCE && !fixed
  const [open, setOpen] = useState(pending)
  const [text, setText] = useState(String(value))
  const [picked, setPicked] = useState('')
  const [other, setOther] = useState('')
  const editable = s.role === '稽核員' && s.stage !== 'final'
  const label = `${voucher.title}${field.label}`

  const n = Number(text.replace(/,/g, ''))
  const valid = text.trim() !== '' && Number.isInteger(n) && n >= 0 && n <= 999999
  const reason = picked === OTHER ? other.trim() : picked
  const unchanged = n === value && !pending
  const mismatch = fixed && issues.some(i => i.ref === refId)

  return (
    <div className="editor">
      {fixed && <p className="ok-text">{value === field.ocr ? `已確認 ${n2s(value)}` : <><s>{n2s(field.ocr)}</s> 更正為 <b>{n2s(value)}</b></>}<small>原因：{s.reasons[refId]}</small></p>}
      {mismatch && <p className="warn-text">這個數值仍與其他資料不符，請再檢查。</p>}
      {pending && <p className="warn-text">手寫字跡可信度 {Math.round(field.confidence * 100)}%，請看影像確認。</p>}
      {!editable ? s.stage !== 'final' && pending && <p className="muted">由稽核員確認數值。</p>
        : !open ? (
          <p className="editor-acts">
            <button className="link" onClick={() => setOpen(true)}>{fixed ? '再次更正' : '更正'}<span className="sr">{label}</span></button>
            {fixed && <button className="link" onClick={() => dispatch({ type: 'restore', ref: refId, label })}>還原辨識值</button>}
          </p>
        ) : (
          <form className="correct" onSubmit={e => { e.preventDefault(); if (valid && reason && !unchanged) dispatch({ type: 'correct', ref: refId, value: n, label, reason }) }}>
            <label>影像上的{field.label}（{field.unit}）
              <input inputMode="numeric" value={text} onFocus={e => e.target.select()} onChange={e => setText(e.target.value)} aria-invalid={!valid} />
            </label>
            <label>原因
              <select value={picked} onChange={e => setPicked(e.target.value)}>
                <option value="" disabled>選擇原因</option>
                {REASONS.map(r => <option key={r}>{r}</option>)}<option>{OTHER}</option>
              </select>
            </label>
            {picked === OTHER && <label>說明原因<input value={other} maxLength={80} onChange={e => setOther(e.target.value)} /></label>}
            {!valid && <p className="warn-text">請輸入 0 到 999,999 的整數。</p>}
            {(s.stage === 'submitted' || s.stage === 'approved') && <p className="warn-text">草稿已送出。更正後會退回草稿，必須重新覆核。</p>}
            <button className="btn sm" disabled={!valid || !reason || unchanged}>確認數值</button>
            {!pending && <button type="button" className="link" onClick={() => { setOpen(false); setText(String(value)) }}>取消</button>}
          </form>
        )}
    </div>
  )
}
