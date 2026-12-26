import { PERIOD, VENDOR } from './data.ts'
import { findIssues, readField, traceSources, type Cell, type Workpaper } from './engine.ts'
import { cellText, fileStem, REPORT_SUB, REPORT_TITLE, reportBlocks, statusText, type Part } from './report.ts'
import type { State } from './state.ts'

const NUM_FMT: Record<Cell['format'], string> = { int: '#,##0', pct: '0.00%', dec: '0.000' }

export async function buildXlsx(wp: Workpaper, s: State): Promise<ArrayBuffer> {
  const { default: ExcelJS } = await import('exceljs')
  const book = new ExcelJS.Workbook()
  const font = { name: '微軟正黑體', size: 11 }
  const fill = (argb: string) => ({ type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb } })
  const line = { style: 'thin' as const, color: { argb: 'FFBCC8C1' } }
  const border = { top: line, left: line, bottom: line, right: line }
  const headerFooter = { oddHeader: `&L${VENDOR} ${PERIOD}&R${statusText(s)}`, oddFooter: '&C&P / &N' }
  const issues = findIssues(wp)
  const flagged = new Set(issues.map(i => i.cell))
  const names = new Map(wp.sheets.map(x => [x.id, x.name]))

  const table = (name: string, head: string[], rows: (string | number)[][], widths: number[]) => {
    const ws = book.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }], headerFooter })
    ws.addRow(head)
    rows.forEach(r => ws.addRow(r))
    widths.forEach((w, i) => { ws.getColumn(i + 1).width = w })
    ws.eachRow((row, n) => row.eachCell(cell => {
      cell.font = { ...font, bold: n === 1 }; cell.border = border
      cell.alignment = { vertical: 'top', wrapText: true }
      if (n === 1) cell.fill = fill('FFDBE7E1')
      if (typeof cell.value === 'number' && Number.isInteger(cell.value)) cell.numFmt = NUM_FMT.int
    }))
    return ws
  }

  table('案件資訊', ['項目', '內容'], [
    ['受查廠商', VENDOR], ['期間', PERIOD], ['狀態', statusText(s)], ['草稿識別碼', s.digest ?? '尚未送出覆核'],
    ['單位', '重量為公斤，用電為度'], ['說明', '展示檔案，資料皆為虛構。數字請在平台修改後重新匯出。'],
  ], [16, 60])

  for (const sheet of wp.sheets) {
    const ws = book.addWorksheet(sheet.name, { views: [{ state: 'frozen', ySplit: 1, xSplit: sheet.headCols }], headerFooter, pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 } })
    ws.addRow(sheet.headers)
    sheet.rows.forEach((r, i) => {
      const row = ws.getRow(i + 2)
      r.head.forEach((h, j) => { row.getCell(j + 1).value = h })
      r.cells.forEach((c, j) => {
        const cell = row.getCell(sheet.headCols + j + 1)
        if (!c.label) return
        cell.numFmt = NUM_FMT[c.format]
        if (c.value === null) cell.value = c.missing ?? ''
        else if (c.formula) cell.value = { formula: c.formula.slice(1).replace(/(W\d)!/g, (_, id: string) => `'${names.get(id)}'!`), result: c.value }
        else cell.value = c.value
      })
    })
    ws.columns.forEach(col => { col.width = 15 })
    ws.eachRow((row, n) => row.eachCell({ includeEmpty: true }, (cell, col) => {
      const model = n > 1 ? sheet.rows[n - 2].cells[col - 1 - sheet.headCols] : undefined
      const total = n > 1 && sheet.rows[n - 2].total
      cell.border = border
      cell.font = { ...font, bold: n === 1 || total, color: model?.missing || (model && flagged.has(model.id)) ? { argb: 'FFB82A1E' } : undefined }
      cell.alignment = { horizontal: n === 1 ? 'center' : col > sheet.headCols ? 'right' : 'left' }
      if (n === 1) cell.fill = fill('FFDBE7E1')
      else if (total) cell.fill = fill('FFF6F9F7')
    }))
  }

  table('例外與處理', ['例外', '說明', '底稿位置', '處理方式'], [
    ...Object.entries(s.overrides).map(([ref, v]) => {
      const h = readField(ref, s.overrides)!
      return [`${h.voucher.title}${h.field.label}更正`, `辨識值 ${h.field.ocr.toLocaleString('en-US')}，採用 ${v.toLocaleString('en-US')}`, '', `稽核員已處理，原因：${s.reasons[ref]}`]
    }),
    ...issues.map(i => [i.title, i.detail, `${names.get(i.cell.split('!')[0])} ${i.cell.split('!')[1]}`, s.notes[i.id] ?? '尚未處理']),
  ], [34, 60, 18, 40])

  const index = [...wp.cells.values()].filter(c => c.label).flatMap(c => traceSources(wp, c.id).map(ref => {
    const h = readField(ref, s.overrides)!
    return [names.get(c.sheet)!, c.addr, c.label, c.formula ? '計算' : '直接取自憑證', h.voucher.file, h.voucher.page, h.voucher.no, h.field.label, h.field.ocr, h.value, s.reasons[ref] ?? '']
  }))
  table('來源索引', ['工作表', '儲存格', '項目', '取得方式', '憑證檔名', '頁碼', '單號', '憑證欄位', '辨識值', '採用數值', '更正原因'], index,
    [16, 9, 26, 14, 22, 7, 14, 18, 12, 12, 26]).autoFilter = `A1:K${index.length + 1}`

  return await book.xlsx.writeBuffer() as ArrayBuffer
}

export async function buildDocx(wp: Workpaper, s: State): Promise<Blob> {
  const D = await import('docx')
  const run = (text: string, extra = {}) => new D.TextRun({ text, ...extra })
  const text = (p: Part) => (typeof p === 'string' ? p : cellText(wp.cells.get(p.cell)!))
  const missing = (p: Part) => typeof p !== 'string' && wp.cells.get(p.cell)!.value === null
  const runs = (parts: Part[]) => parts.map(p => run(text(p), missing(p) ? { color: 'B82A1E' } : {}))
  const edge = { style: D.BorderStyle.SINGLE, size: 4, color: '7F8F87' }
  const borders = { top: edge, bottom: edge, left: edge, right: edge }
  const WIDTH = 9600

  const children = reportBlocks(wp, s).flatMap(b => {
    if (b.type === 'h') return [new D.Paragraph({ heading: D.HeadingLevel.HEADING_1, keepNext: true, children: [run(b.text)] })]
    if (b.type === 'p') return [new D.Paragraph({ spacing: { after: 140 }, children: runs(b.parts) })]
    if (b.type === 'blank') return [new D.Paragraph({ spacing: { after: 140 }, children: [run(b.text, { color: '52635B' })] })]
    if (b.type === 'list') return b.items.map((i, n) => new D.Paragraph({ spacing: { after: 100 }, indent: { left: 360, hanging: 360 }, children: [run(`${n + 1}. ${i.title}`, { bold: true }), run(`：${i.note ?? '尚未處理'}`, i.note ? {} : { color: 'B82A1E' })] }))
    const wide = b.rightFrom === 2
    const widths = b.head.map((_, i) => (wide ? [6000, 2100, 1500][i] : Math.floor(WIDTH / b.head.length)))
    const row = (parts: Part[], header = false) => new D.TableRow({ tableHeader: header, cantSplit: true, children: parts.map((p, i) => new D.TableCell({
      borders, width: { size: widths[i], type: D.WidthType.DXA }, margins: { top: 50, bottom: 50, left: 90, right: 90 },
      shading: header ? { type: D.ShadingType.CLEAR, fill: 'DBE7E1', color: 'auto' } : undefined,
      children: [new D.Paragraph({ alignment: i >= b.rightFrom ? D.AlignmentType.RIGHT : D.AlignmentType.LEFT, children: header ? [run(text(p), { bold: true })] : runs([p]) })],
    })) })
    return [new D.Table({ width: { size: WIDTH, type: D.WidthType.DXA }, columnWidths: widths, layout: D.TableLayoutType.FIXED, rows: [row(b.head, true), ...b.rows.map(r => row(r.parts))] }), new D.Paragraph({ children: [] })]
  })

  const doc = new D.Document({
    styles: {
      default: { document: { run: { font: { ascii: 'Times New Roman', hAnsi: 'Times New Roman', eastAsia: '標楷體' }, size: 24 } } },
      paragraphStyles: [{ id: 'Heading1', name: 'heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { size: 28, bold: true, color: '000000' }, paragraph: { spacing: { before: 280, after: 120 } } }],
    },
    sections: [{
      properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1300, bottom: 1200, left: 1150, right: 1150 } } },
      headers: { default: new D.Header({ children: [new D.Paragraph({ alignment: D.AlignmentType.RIGHT, children: [run(`${statusText(s)}（展示檔案，資料皆為虛構）`, { size: 18, color: s.stage === 'final' ? '000000' : 'B82A1E' })] })] }) },
      footers: { default: new D.Footer({ children: [new D.Paragraph({ alignment: D.AlignmentType.CENTER, children: [new D.TextRun({ children: [D.PageNumber.CURRENT, ' / ', D.PageNumber.TOTAL_PAGES], size: 18 })] })] }) },
      children: [
        new D.Paragraph({ alignment: D.AlignmentType.CENTER, spacing: { after: 100 }, children: [run(REPORT_TITLE, { bold: true, size: 34 })] }),
        new D.Paragraph({ alignment: D.AlignmentType.CENTER, spacing: { after: 200 }, children: [run(REPORT_SUB)] }),
        ...children,
      ],
    }],
  })
  return D.Packer.toBlob(doc)
}

export async function exportFile(kind: 'xlsx' | 'docx', wp: Workpaper, s: State) {
  const data = kind === 'xlsx'
    ? new Blob([await buildXlsx(wp, s)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
    : await buildDocx(wp, s)
  const url = URL.createObjectURL(data)
  const a = Object.assign(document.createElement('a'), { href: url, download: `${fileStem(s)}_${kind === 'xlsx' ? '工作底稿' : '稽核報告'}.${kind}` })
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
