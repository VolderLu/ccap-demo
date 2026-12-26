import { useState } from 'react'

const RULES: [string, boolean, boolean, boolean, boolean][] = [
  ['讀取被指派案件的憑證', true, true, true, true],
  ['提出底稿與報告草稿', true, true, false, false],
  ['更正辨識結果、記錄差異原因', false, true, false, false],
  ['核准或退回草稿', false, false, true, false],
  ['填寫結論並定稿', false, false, false, true],
  ['讀取未指派的其他廠商資料', false, false, false, false],
]

export function Security() {
  const [cloud, setCloud] = useState(false)
  return (
    <main className="page security">
      <h1>資料留在哪裡</h1>
      <p className="lead">憑證、底稿和報告都存放在事務所自己的主機。開發者的管理中心只收到軟體版本和主機狀態。</p>
      <div className="seg" role="group" aria-label="AI 執行方式">
        <button aria-pressed={!cloud} onClick={() => setCloud(false)}>AI 在事務所主機執行</button>
        <button aria-pressed={cloud} onClick={() => setCloud(true)}>AI 使用雲端服務</button>
      </div>
      <p className="muted">兩種方式都還沒定案。切換看看哪些資料會離開主機。</p>

      <div className="boundary">
        <section className="inside">
          <h2>事務所主機</h2>
          <ul>
            <li><b>原始憑證</b>鎖定原檔，不可覆寫</li>
            <li><b>底稿與報告</b>保留每一版</li>
            <li><b>帳號與權限</b>依案件指派人員</li>
            <li><b>操作紀錄</b>人員與 AI 的動作</li>
            <li><b>憑證辨識</b>文字與手寫數字</li>
            {!cloud && <li className="ai"><b>AI 模型</b>輸入與輸出都不離開主機</li>}
          </ul>
        </section>
        <div className="crossing">
          <p><b>送出</b>軟體版本、主機健康狀態</p>
          {cloud && <p className="hot"><b>送出</b>AI 作業需要的文字與數字，可先遮蔽廠商名稱</p>}
        </div>
        <section className="outside">
          <h2>主機以外</h2>
          <ul>
            <li><b>開發者管理中心</b>發布更新、查看主機是否正常，看不到案件內容</li>
            {cloud && <li className="ai"><b>雲端 AI 服務</b>會收到案件的部分內容，須先確認不用於訓練、保存多久、廠商是否同意</li>}
          </ul>
        </section>
      </div>
      <p className="muted">從事務所外連線時，畫面內容會經加密連線傳到使用者的瀏覽器。是否開放外部連線，也由事務所決定。</p>

      <h2>誰可以做什麼</h2>
      <div className="scroll sheet"><table className="matrix">
        <thead><tr><th>操作</th><th>AI</th><th>稽核員</th><th>覆核員</th><th>會計師</th></tr></thead>
        <tbody>{RULES.map(([name, ...v]) => <tr key={name}><td>{name}</td>{v.map((x, i) => <td key={i} className={x ? 'yes' : 'no'}>{x ? '可以' : '不行'}</td>)}</tr>)}</tbody>
      </table></div>
      <p className="muted">此為建議分工，實際角色由事務所確認。</p>

      <h2>上線前要一起決定的事</h2>
      <ul className="todo">
        <li><b>AI 在哪裡執行</b>影響資料是否外傳、主機規格和費用。</li>
        <li><b>主機由誰管理</b>影響維護方式、備份和事故處理。</li>
        <li><b>哪些人可以覆核、定稿和重開案件</b>影響權限設定。</li>
        <li><b>資料保存多久、備份放哪裡</b>影響主機容量和復原時間。</li>
      </ul>
    </main>
  )
}
