import { useState } from 'react'
import { CASES, PERIOD, STEPS, VENDOR, type Category } from '../data.ts'
import { go, useApp } from '../ctx.ts'

const FILTERS: ('全部' | Category)[] = ['全部', '鉛電', '家電', '塑膠']

export function Cases() {
  const { s, open } = useApp()
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('全部')
  const liveStep = { received: 0, running: 0, draft: 2, submitted: 3, approved: 3, final: 4 }[s.stage]
  const rows = CASES.map(c => c.name === VENDOR
    ? { ...c, received: 39, step: liveStep, open: s.stage === 'received' || s.stage === 'running' ? 0 : open.length } : c)
  const shown = rows.filter(c => filter === '全部' || c.category === filter)
  const done = rows.filter(c => c.step === 4).length

  return (
    <main className="page">
      <div className="page-head">
        <div>
          <h1>{PERIOD}案件</h1>
          <p className="lead">共 {rows.length} 家受查廠商，{done} 家已定稿，{rows.filter(c => c.open > 0).length} 家有例外待處理。</p>
        </div>
        <div className="seg" role="group" aria-label="依類別篩選">
          {FILTERS.map(f => (
            <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>
              {f} {f === '全部' ? rows.length : rows.filter(c => c.category === f).length}
            </button>
          ))}
        </div>
      </div>
      <p className="notice">展示版開放操作「{VENDOR}」，其他案件只顯示進度。</p>
      <div className="scroll sheet">
        <table className="cases">
          <thead><tr><th>受查廠商</th><th>類別</th><th className="r">憑證</th><th>進度</th><th className="r">待處理例外</th><th /></tr></thead>
          <tbody>
            {shown.map(c => {
              const live = c.name === VENDOR
              return (
                <tr key={c.name} className={live ? 'live' : ''}>
                  <td>{c.name}</td>
                  <td>{c.category}</td>
                  <td className="r">{c.received} / {c.required}</td>
                  <td>
                    <span className="steps" aria-label={`目前在${STEPS[c.step]}階段`}>
                      {STEPS.map((x, i) => <i key={x} className={i < c.step || c.step === 4 ? 'done' : i === c.step ? 'now' : ''} />)}
                      <span>{STEPS[c.step]}</span>
                    </span>
                  </td>
                  <td className={`r ${c.open ? 'red' : 'muted'}`}>{c.open || '無'}</td>
                  <td className="r">{live && <button className="btn" onClick={() => go(s.stage === 'received' ? 'vouchers' : 'trace')}>開啟案件</button>}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </main>
  )
}
