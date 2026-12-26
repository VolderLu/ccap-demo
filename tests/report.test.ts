import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { buildWorkpaper } from '../src/engine.ts'
import { dependents, directCell, fileStem, reportBlocks } from '../src/report.ts'
import { buildDocx, buildXlsx } from '../src/export.ts'
import { initial, type State } from '../src/state.ts'
import { VOUCHERS } from '../src/data.ts'

const draft: State = { ...initial, stage: 'draft', version: 1 }

test('every workpaper cell links to something in the report', () => {
  const wp = buildWorkpaper({})
  const linked = new Set(reportBlocks(wp, draft).flatMap(b => b.type === 'p' ? b.parts.map(p => typeof p === 'string' ? '' : p.cell)
    : b.type === 'table' ? b.rows.flatMap(r => [...(r.checks ?? []), ...r.parts.map(p => typeof p === 'string' ? '' : p.cell)]) : []))
  for (const c of wp.cells.values()) if (c.label) assert.ok([...dependents(wp, c.id)].some(d => linked.has(d)), c.id)
})

test('every voucher field maps to a workpaper cell', () => {
  const wp = buildWorkpaper({})
  for (const v of VOUCHERS) for (const f of v.fields) assert.ok(directCell(wp, `${v.id}.${f.key}`), `${v.id}.${f.key}`)
})

test('xlsx keeps addresses, formulas and values; docx builds', async () => {
  const wp = buildWorkpaper({})
  const buf = await buildXlsx(wp, draft)
  const { default: ExcelJS } = await import('exceljs')
  const book = new ExcelJS.Workbook()
  await book.xlsx.load(buf)
  for (const sheet of wp.sheets) for (const c of sheet.rows.flatMap(r => r.cells)) if (c.label) {
    const cell = book.getWorksheet(sheet.name)!.getCell(c.addr)
    if (c.value === null) assert.equal(cell.value, '待補證')
    else if (c.formula) { assert.ok(cell.formula, c.id); assert.equal(cell.result, c.value) }
    else assert.equal(cell.value, c.value)
  }
  const doc = Buffer.from(await (await buildDocx(wp, draft)).arrayBuffer())
  assert.equal(doc.subarray(0, 2).toString(), 'PK')
  assert.match(fileStem(draft), /草稿/)
  mkdirSync('.shots', { recursive: true })
  writeFileSync('.shots/底稿.xlsx', Buffer.from(buf)); writeFileSync('.shots/報告.docx', doc)
})
