import { useApp } from '../ctx.ts'

export function Log() {
  const { s } = useApp()
  return (
    <main className="page">
      <h1>操作紀錄</h1>
      <p className="lead">人員與 AI 的每個動作都會留下紀錄，被拒絕的操作也一樣。</p>
      <div className="scroll sheet"><table className="log">
        <thead><tr><th>時間</th><th>執行者</th><th>動作</th><th>結果</th></tr></thead>
        <tbody>{s.log.map((l, i) => <tr key={s.log.length - i}><td>{l.time}</td><td>{l.actor}</td><td>{l.action}</td><td className={l.result === '拒絕' ? 'red' : ''}>{l.result}</td></tr>)}</tbody>
      </table></div>
    </main>
  )
}
