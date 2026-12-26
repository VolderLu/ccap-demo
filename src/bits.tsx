import { useApp } from './ctx.ts'

export function Empty({ what }: { what: string }) {
  const { s, dispatch } = useApp()
  return (
    <main className="page"><div className="empty sheet">
      <h1>還沒有{what}</h1>
      {s.stage === 'running' ? <p>AI 正在整理，完成後會顯示在這裡。</p> : <>
        <p>39 份憑證已收件。交給 AI 辨識與整理後，就會產生{what}草稿。</p>
        <button className="btn" onClick={() => dispatch({ type: 'run' })}>開始整理</button></>}
    </div></main>
  )
}

