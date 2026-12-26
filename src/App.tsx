import { useEffect, useMemo, useReducer, useState } from 'react'
import { AppCtx, go, useApp, useRoute } from './ctx.ts'
import { PERIOD, VENDOR } from './data.ts'
import { buildWorkpaper, findIssues, runChecks } from './engine.ts'
import { initial, reducer, type Role, type State } from './state.ts'
import { Cases } from './pages/Cases.tsx'
import { Vouchers } from './pages/Vouchers.tsx'
import { Trace } from './pages/Trace.tsx'
import { Review } from './pages/Review.tsx'
import { Log } from './pages/Log.tsx'
import { Security } from './pages/Security.tsx'
import { Assistant } from './Assistant.tsx'

const KEY = 'ccap-demo-v2'
const load = (): State => {
  try { return { ...initial, ...JSON.parse(sessionStorage.getItem(KEY) ?? '{}') } } catch { return initial }
}

const TABS: [string, string][] = [['trace', '勾稽'], ['vouchers', '憑證'], ['review', '覆核'], ['log', '操作紀錄']]
const CHECK_TOTAL = runChecks(buildWorkpaper({})).reduce((n, c) => n + c.total, 0)
const RUN_STEPS = ['讀取 39 份憑證並分類', '辨識印刷與手寫數字，記下所在位置', '填入 4 張底稿工作表', `重算並核對 ${CHECK_TOTAL} 項`, '套用報告範本，每個數字連回來源']

function NextStep() {
  const { s, dispatch, open } = useApp()
  const as = (role: Role) => () => { dispatch({ type: 'role', role }); go('review') }
  if (s.stage === 'running') return (
    <div className="next running" role="status">
      <p><b>AI 正在{RUN_STEPS[s.runStep] ?? '收尾'}</b></p>
      <progress max={RUN_STEPS.length} value={s.runStep + 0.5} aria-label="整理進度" />
      <button className="btn quiet" onClick={() => dispatch({ type: 'cancel' })}>取消</button>
    </div>
  )
  const [text, label, act]: [string, string, () => void] =
    s.stage === 'received' ? ['39 份憑證已收件，可以交給 AI 整理成底稿與報告草稿。', '開始整理', () => dispatch({ type: 'run' })]
    : s.stage === 'draft' && open.length ? [`草稿已產生，有 ${open.length} 項例外需要人工判斷。`, s.role === '稽核員' ? '處理例外' : '切換為稽核員處理', as('稽核員')]
    : s.stage === 'draft' ? ['例外都已處理，可以送出覆核。', '前往送出', as('稽核員')]
    : s.stage === 'submitted' ? ['草稿已送出，等待覆核員決定。', s.role === '覆核員' ? '前往覆核' : '切換為覆核員', as('覆核員')]
    : s.stage === 'approved' ? ['草稿已核准，等待會計師填寫結論並定稿。', s.role === '會計師' ? '前往定稿' : '切換為會計師', as('會計師')]
    : ['報告已定稿並鎖定。', '查看報告', () => go('trace')]
  return <div className="next"><p>{text}</p><button className="btn" onClick={act}>{label}</button></div>
}

export function App() {
  const [s, dispatch] = useReducer(reducer, null, load)
  const [page, arg] = useRoute()
  const [chat, setChat] = useState(false)
  const [full, setFull] = useState(false)

  useEffect(() => { try { sessionStorage.setItem(KEY, JSON.stringify(s)) } catch { /* 無痕模式可能禁止寫入 */ } }, [s])
  useEffect(() => {
    if (s.stage !== 'running') return
    const t = setTimeout(() => {
      dispatch({ type: 'runStep', step: s.runStep + 1, tool: RUN_STEPS[s.runStep] })
      if (s.runStep + 1 >= RUN_STEPS.length) dispatch({ type: 'runDone' })
    }, 1300)
    return () => clearTimeout(t)
  }, [s.stage, s.runStep])
  useEffect(() => { scrollTo(0, 0) }, [page])

  const ctx = useMemo(() => {
    const wp = buildWorkpaper(s.overrides)
    const issues = findIssues(wp)
    return { s, dispatch, wp, issues, open: issues.filter(i => !s.notes[i.id]), ready: s.stage !== 'received' && s.stage !== 'running' }
  }, [s])

  const inCase = TABS.some(([id]) => id === page)
  return (
    <AppCtx.Provider value={ctx}><div className={page === 'trace' && ctx.ready ? `app fit ${full ? 'full' : ''}` : 'app'}>
      <header className="top">
        <a href="#/cases" className="brand">CCAP <span>稽核工作台</span></a>
        <nav aria-label="主選單">
          <a href="#/cases" aria-current={page !== 'security' ? 'page' : undefined}>案件</a>
          <a href="#/security" aria-current={page === 'security' ? 'page' : undefined}>資料安全</a>
        </nav>
        <span className="demo">展示版，資料皆為虛構</span>
        <label className="role">目前身分
          <select value={s.role} onChange={e => dispatch({ type: 'role', role: e.target.value as Role })}>
            <option>稽核員</option><option>覆核員</option><option>會計師</option>
          </select>
        </label>
        <button className="reset" onClick={() => { dispatch({ type: 'reset' }); setChat(false); go('cases') }}>重新開始展示</button>
      </header>
      {inCase && (
        <div className="case">
          <div className="case-row">
            <p className="case-name"><b>{VENDOR}</b>{PERIOD}</p>
            <nav aria-label="案件內容">
              {TABS.map(([id, label]) => (
                <a key={id} href={`#/${id}`} aria-current={page === id ? 'page' : undefined}>{label}
                  {id === 'review' && ctx.ready && ctx.open.length > 0 && <em aria-label={`${ctx.open.length} 項待處理`}>{ctx.open.length}</em>}</a>
              ))}
            </nav>
            <button className="btn quiet" aria-expanded={chat} onClick={() => setChat(!chat)}>詢問 AI</button>
          </div>
          <NextStep />
        </div>
      )}
      {page === 'vouchers' ? <Vouchers arg={arg} /> : page === 'trace' ? <Trace arg={arg} full={full} onFull={setFull} />
        : page === 'review' ? <Review /> : page === 'log' ? <Log /> : page === 'security' ? <Security /> : <Cases />}
      {inCase && chat && <Assistant onClose={() => setChat(false)} />}
    </div></AppCtx.Provider>
  )
}
