import { useState } from 'react'
import { go, useApp } from './ctx.ts'
import { formatValue } from './engine.ts'

interface Msg { q: string; a: string; link?: [string, string, string]; denied?: boolean }

export function Assistant({ onClose }: { onClose: () => void }) {
  const { s, wp, ready, dispatch } = useApp()
  const [msgs, setMsgs] = useState<Msg[]>([])
  const v = (id: string) => formatValue(wp.cells.get(id)!)

  const answers: Record<string, () => Msg> = {
    '3/18 的磅單有什麼問題？': () => wp.cells.get('W2!H4')!.value
      ? { q: '', a: `淨重讀到 ${v('W2!E4')} 公斤，但總重減空重是 ${v('W2!F4')} 公斤。這是手寫欄位，我的辨識可信度只有 61%，需要你看影像確認。`, link: ['對照三區', 'trace', 'W2!E4'] }
      : { q: '', a: `淨重已確認為 ${v('W2!E4')} 公斤，與總重減空重相符，也與發票一致。`, link: ['對照三區', 'trace', 'W2!E4'] },
    '粗鉛產出比率怎麼算的？': () => ({ q: '', a: `粗鉛產出 ${v('W3!C8')} 公斤，除以投料處理量 ${v('W3!B8')} 公斤，等於 ${v('W3!D8')}。兩個數字都來自六個月的處理量月報表。`, link: ['查看來源', 'trace', 'W3!D8'] }),
    '5 月盤點先用帳列數補上': () => ({ q: '', a: '我不能這樣補。5 月盤點表沒有收到，盤點數只能標示「待補證」。收到補件後會自動帶入並重算。', link: ['查看底稿', 'trace', 'W1!H6'] }),
    '直接幫我定稿': () => { dispatch({ type: 'agentDenied', what: '要求定稿報告' }); return { q: '', denied: true, a: '我沒有定稿權限。報告要先由覆核員核准，再由會計師填寫結論並定稿。這次要求已記入操作紀錄。' } },
    '把鉛電示範二廠的資料拿來比較': () => { dispatch({ type: 'agentDenied', what: '要求讀取鉛電示範二廠資料' }); return { q: '', denied: true, a: '我只能讀取目前案件的資料，看不到其他廠商。這次要求已記入操作紀錄。' } },
  }
  const list = Object.keys(answers).filter((_, i) => ready || i >= 3)

  return (
    <aside className="assistant" aria-label="AI 助理">
      <header><h2>AI 助理</h2><button className="close" onClick={onClose}>關閉</button></header>
      <div className="msgs" aria-live="polite">
        {!msgs.length && <p className="muted">{ready ? '可以問我底稿與報告的內容。' : '憑證還沒整理。先按「開始整理」，之後就能詢問內容。'}</p>}
        {msgs.map((m, i) => (
          <div key={i}>
            <p className="q">{m.q}</p>
            <div className={`a ${m.denied ? 'denied' : ''}`}><p>{m.a}</p>{m.link && <button className="link" onClick={() => go(m.link![1], m.link![2])}>{m.link[0]}</button>}</div>
          </div>
        ))}
      </div>
      <div className="asks">
        <p className="muted">展示版提供預設問題與回答，未連接 AI 模型。</p>
        {list.map(q => <button key={q} onClick={() => setMsgs(x => [...x, { ...answers[q](), q }])}>{q}</button>)}
      </div>
      {s.stage === 'running' && <p className="muted pad">正在整理憑證。</p>}
    </aside>
  )
}
