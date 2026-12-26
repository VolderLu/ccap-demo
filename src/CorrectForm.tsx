import { useState } from 'react'
import { useApp } from './ctx.ts'
import { readField } from './engine.ts'

export function CorrectForm({ refId }: { refId: string }) {
  const { s, dispatch } = useApp()
  const { voucher, field, value } = readField(refId, s.overrides)!
  const [text, setText] = useState(String(value))
  const n = Number(text.replace(/,/g, ''))
  const valid = text.trim() !== '' && Number.isInteger(n) && n >= 0 && n <= 999999
  if (s.role !== '稽核員') return <p className="muted pad">由稽核員確認數值。</p>
  return (
    <form className="correct" onSubmit={e => { e.preventDefault(); if (valid) dispatch({ type: 'correct', ref: refId, value: n, label: `${voucher.title}${field.label}` }) }}>
      <label>影像上的{field.label}（{field.unit}）
        <input inputMode="numeric" value={text} onFocus={e => e.target.select()} onChange={e => setText(e.target.value)} aria-invalid={!valid} />
      </label>
      <button className="btn" disabled={!valid}>確認數值</button>
      {!valid && <p className="warn-text">請輸入 0 到 999,999 的整數。</p>}
    </form>
  )
}
