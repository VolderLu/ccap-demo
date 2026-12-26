import test from 'node:test'
import assert from 'node:assert/strict'
import { VOUCHERS, CASES } from '../src/data.ts'
import { buildWorkpaper, cellsUsing, digest, findIssues, runChecks, traceSources } from '../src/engine.ts'
import { initial, reducer, type Action, type State } from '../src/state.ts'

const FIX = { 'ticket-3.net': 18640 }
const run = (s: State, ...as: Action[]) => as.reduce(reducer, s)
const drafted = run(initial, { type: 'run' }, { type: 'runDone' })
const idOf = (kind: string) => findIssues(buildWorkpaper(FIX)).find(i => i.kind === kind)!.id
const resolved = run(drafted,
  { type: 'correct', ref: 'ticket-3.net', value: 18640, label: '淨重', reason: '辨識錯誤' },
  { type: 'note', issue: idOf('invoice-diff'), text: '發票誤植', title: 'x' },
  { type: 'note', issue: idOf('count-missing'), text: '待補件', title: 'y' })

test('39 vouchers, 32 cases', () => { assert.equal(VOUCHERS.length, 39); assert.equal(CASES.length, 32) })

test('issues before and after correcting the misread weight', () => {
  assert.deepEqual(findIssues(buildWorkpaper({})).map(i => i.kind), ['ticket-net', 'invoice-diff', 'count-missing'])
  assert.deepEqual(findIssues(buildWorkpaper(FIX)).map(i => i.kind), ['invoice-diff', 'count-missing'])
})

test('missing count stays blank', () => {
  const wp = buildWorkpaper(FIX)
  assert.equal(wp.cells.get('W1!H6')!.value, null)
  assert.equal(wp.cells.get('W1!I6')!.value, null)
})

test('checks', () => {
  assert.deepEqual(runChecks(buildWorkpaper(FIX)).map(c => c.total - c.passed), [0, 0, 1, 0, 1, 0, 0])
  assert.deepEqual(runChecks(buildWorkpaper({})).map(c => c.total - c.passed), [0, 0, 1, 1, 2, 0, 0])
})

test('trace both directions', () => {
  const wp = buildWorkpaper({})
  assert.equal(traceSources(wp, 'W1!C8').length, 6)
  assert.ok(cellsUsing(wp, 'ticket-3.net').some(c => c.id === 'W2!E10'))
  for (const c of wp.cells.values()) if (c.value !== null) assert.ok(traceSources(wp, c.id).length > 0, c.id)
})

test('digest changes with content', () => assert.notEqual(digest(buildWorkpaper({}), {}), digest(buildWorkpaper(FIX), {})))

test('cannot submit with open issues', () => assert.equal(run(drafted, { type: 'submit' }).stage, 'draft'))

test('full flow with role separation', () => {
  const sub = run(resolved, { type: 'submit' })
  assert.equal(sub.stage, 'submitted')
  assert.equal(run(sub, { type: 'approve' }).stage, 'submitted')
  const appr = run(sub, { type: 'role', role: '覆核員' }, { type: 'approve' })
  assert.equal(appr.stage, 'approved')
  assert.equal(run(appr, { type: 'finalize', conclusion: 'x' }).stage, 'approved')
  const fin = run(appr, { type: 'role', role: '會計師' }, { type: 'finalize', conclusion: 'x' })
  assert.equal(fin.stage, 'final')
  assert.equal(run(fin, { type: 'role', role: '稽核員' }, { type: 'correct', ref: 'ticket-3.net', value: 1, label: 'x', reason: 'r' }).stage, 'final')
})

test('editing after submission forces a new review', () => {
  const s = run(resolved, { type: 'submit' }, { type: 'correct', ref: 'ticket-3.net', value: 18641, label: 'x', reason: 'r' })
  assert.equal(s.stage, 'draft'); assert.equal(s.digest, undefined)
})

test('correction requires a reason and can be restored', () => {
  assert.deepEqual(run(drafted, { type: 'correct', ref: 'ticket-3.net', value: 18640, label: 'x', reason: ' ' }).overrides, {})
  const back = run(resolved, { type: 'restore', ref: 'ticket-3.net', label: 'x' })
  assert.deepEqual([back.overrides, back.reasons], [{}, {}])
  assert.equal(run(back, { type: 'submit' }).stage, 'draft')
})

test('a wrong edit to any cross-checked field raises an exception and blocks submission', () => {
  const free = /leadOut|leadShipped|kwh|counted/
  for (const v of VOUCHERS) for (const f of v.fields) {
    if (free.test(f.key)) continue
    const s = run(resolved, { type: 'correct', ref: `${v.id}.${f.key}`, value: f.printed + 7, label: 'x', reason: 'r' }, { type: 'submit' })
    // 1 月期初沒有上期資料，仍會由期末核對抓到
    assert.equal(s.stage, 'draft', `${v.id}.${f.key}`)
  }
})

test('an explanation stops applying when the numbers change', () => {
  const s = run(resolved, { type: 'correct', ref: 'invoice-4.qty', value: 21940, label: 'x', reason: 'r' }, { type: 'submit' })
  assert.equal(s.stage, 'draft')
})
