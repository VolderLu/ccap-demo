import { buildWorkpaper, digest, findIssues, readField, type Overrides } from './engine.ts'

export type Role = '稽核員' | '覆核員' | '會計師'
export type Stage = 'received' | 'running' | 'draft' | 'submitted' | 'approved' | 'final'
export interface LogEntry { time: string; actor: string; action: string; result: '完成' | '拒絕' }
export interface State {
  role: Role
  stage: Stage
  runStep: number
  version: number
  overrides: Overrides
  /** 更正原因，鍵與 overrides 相同 */
  reasons: Record<string, string>
  notes: Record<string, string>
  digest?: string
  returned?: string
  conclusion?: string
  log: LogEntry[]
}

export type Action =
  | { type: 'role'; role: Role }
  | { type: 'run' } | { type: 'runStep'; step: number; tool: string } | { type: 'runDone' } | { type: 'cancel' }
  | { type: 'correct'; ref: string; value: number; label: string; reason: string }
  | { type: 'restore'; ref: string; label: string }
  | { type: 'note'; issue: string; text: string; title: string }
  | { type: 'submit' } | { type: 'approve' } | { type: 'return'; reason: string }
  | { type: 'finalize'; conclusion: string }
  | { type: 'agentDenied'; what: string }
  | { type: 'export'; what: string }
  | { type: 'reset' }

export const initial: State = {
  role: '稽核員', stage: 'received', runStep: 0, version: 0, overrides: {}, reasons: {}, notes: {},
  log: [{ time: '09:00:00', actor: '系統', action: '收件 39 份憑證，計算檔案雜湊並鎖定原檔', result: '完成' }],
}

export function openIssues(s: State) {
  return findIssues(buildWorkpaper(s.overrides)).filter(i => !s.notes[i.id])
}

const now = () => new Date().toLocaleTimeString('zh-TW', { hour12: false })

export function reducer(s: State, a: Action): State {
  const log = (actor: string, action: string, result: LogEntry['result'] = '完成') => [{ time: now(), actor, action, result }, ...s.log]
  const deny = (action: string): State => ({ ...s, log: log(s.role, action, '拒絕') })
  const currentDigest = () => digest(buildWorkpaper(s.overrides), { ...s.notes, ...s.reasons })
  /** 送出或核准後又改動內容：退回草稿，必須重新覆核 */
  const locked = s.role !== '稽核員' || s.stage === 'final' || s.stage === 'received' || s.stage === 'running'
  const reopen = { stage: 'draft' as Stage, digest: undefined, version: s.version + 1 }

  switch (a.type) {
    case 'role': return { ...s, role: a.role }
    case 'run':
      if (s.stage !== 'received') return s
      return { ...s, stage: 'running', runStep: 0, log: log(s.role, '交辦 AI 整理底稿與報告草稿') }
    case 'runStep':
      if (s.stage !== 'running') return s
      return { ...s, runStep: a.step, log: log('AI 助理', a.tool) }
    case 'runDone':
      if (s.stage !== 'running') return s
      return { ...s, stage: 'draft', version: 1, log: log('AI 助理', '提出底稿與報告草稿第 1 版') }
    case 'cancel':
      if (s.stage !== 'running') return s
      return { ...s, stage: 'received', runStep: 0, log: log(s.role, '取消 AI 作業，未產生草稿') }
    case 'correct': {
      const hit = readField(a.ref, s.overrides)
      if (locked || !hit || !a.reason.trim()) return deny(`更正 ${a.label}`)
      const to = a.value.toLocaleString('en-US'), from = hit.value.toLocaleString('en-US')
      return { ...s, ...reopen, overrides: { ...s.overrides, [a.ref]: a.value }, reasons: { ...s.reasons, [a.ref]: a.reason.trim() },
        log: log(s.role, `${a.value === hit.value ? `確認 ${a.label} 為 ${to}` : `更正 ${a.label}：${from} 改為 ${to}`}，原因：${a.reason.trim()}`) }
    }
    case 'restore': {
      if (locked || !(a.ref in s.overrides)) return deny(`還原 ${a.label}`)
      const { [a.ref]: _v, ...overrides } = s.overrides
      const { [a.ref]: _r, ...reasons } = s.reasons
      return { ...s, ...reopen, overrides, reasons, log: log(s.role, `還原 ${a.label} 為辨識值 ${readField(a.ref, {})!.field.ocr.toLocaleString('en-US')}`) }
    }
    case 'note':
      if (locked || !a.text.trim()) return deny(`記錄「${a.title}」的處理方式`)
      return { ...s, ...reopen, notes: { ...s.notes, [a.issue]: a.text.trim() }, log: log(s.role, `記錄「${a.title}」：${a.text.trim()}`) }
    case 'submit':
      if (s.role !== '稽核員' || s.stage !== 'draft' || openIssues(s).length) return deny('送出覆核')
      return { ...s, stage: 'submitted', digest: currentDigest(), returned: undefined, log: log(s.role, `送出第 ${s.version} 版覆核（識別碼 ${currentDigest()}）`) }
    case 'approve':
      if (s.role !== '覆核員' || s.stage !== 'submitted' || s.digest !== currentDigest()) return deny('核准草稿')
      return { ...s, stage: 'approved', log: log(s.role, `核准第 ${s.version} 版（識別碼 ${s.digest}）`) }
    case 'return':
      if (s.role !== '覆核員' || s.stage !== 'submitted' || !a.reason.trim()) return deny('退回草稿')
      return { ...s, stage: 'draft', digest: undefined, returned: a.reason.trim(), log: log(s.role, `退回第 ${s.version} 版：${a.reason.trim()}`) }
    case 'finalize':
      if (s.role !== '會計師' || s.stage !== 'approved' || !a.conclusion.trim() || s.digest !== currentDigest()) return deny('定稿')
      return { ...s, stage: 'final', conclusion: a.conclusion.trim(), log: log(s.role, `定稿第 ${s.version} 版並鎖定`) }
    case 'agentDenied': return { ...s, log: log('AI 助理', a.what, '拒絕') }
    case 'export': return { ...s, log: log(s.role, a.what) }
    case 'reset': return initial
  }
}
