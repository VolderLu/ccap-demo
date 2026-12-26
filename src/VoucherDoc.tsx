import { KIND_LABEL, LOW_CONFIDENCE, VENDOR, type Voucher } from './data.ts'

interface Props { voucher: Voucher; active?: string; showBoxes?: boolean; crop?: boolean; onField?: (key: string) => void }

/** 以 SVG 模擬掃描單據。欄位座標同時用於列印位置與標示框。 */
export function VoucherDoc({ voucher: v, active, showBoxes, crop, onField }: Props) {
  const f = v.fields.find(x => x.key === active)
  const box = crop && f ? `20 ${Math.max(0, f.y - 90)} 560 210` : `0 0 ${v.width} ${v.height}`
  const top = v.fields[0].y - 26
  const last = v.fields[v.fields.length - 1]
  return (
    <svg className="doc" viewBox={box} role="img" aria-label={`${v.title}影像${f ? `，標示${f.label} ${f.printed.toLocaleString('en-US')}` : ''}`}>
      <rect width={v.width} height={v.height} fill="#fdfdfa" />
      <text x="300" y="52" textAnchor="middle" className="doc-title">{KIND_LABEL[v.kind]}</text>
      <text x="300" y="78" textAnchor="middle" className="doc-small">{v.kind === 'power' ? '示範電力公司' : v.kind === 'cert' ? '示範稽核認證團體' : v.kind === 'invoice' ? '示範供應商' : VENDOR}</text>
      <text x="60" y="122" className="doc-small">單號 {v.no}</text>
      <text x="540" y="122" textAnchor="end" className="doc-small">日期 {v.date}</text>
      <line x1="60" x2="540" y1={top} y2={top} stroke="#3c4a44" strokeWidth="1.5" />
      {v.fields.map(x => (
        <g key={x.key}>
          <line x1="60" x2="540" y1={x.y + x.h + 9} y2={x.y + x.h + 9} stroke="#b9c2bd" />
          {x.key === active && <rect className="paper-mark" x={x.x - 6} y={x.y - 3} width={x.w + 12} height={x.h + 6} fill="#ffe45c" />}
          <text x="66" y={x.y + 24} className="doc-text">{x.label}</text>
          <text x={x.x + x.w - 8} y={x.y + 25} textAnchor="end" className={x.handwritten ? 'doc-hand' : 'doc-num'}>{x.printed.toLocaleString('en-US')}</text>
          <text x="548" y={x.y + 24} className="doc-unit">{x.unit}</text>
          {x.ocr !== x.printed && <path d={`M${x.x + 60} ${x.y + 6} q10 12 4 24 M${x.x + 50} ${x.y + 20} q26 -9 46 2`} stroke="#5b6b8c" strokeWidth="2.6" opacity=".55" fill="none" />}
          {showBoxes && (
            <rect x={x.x} y={x.y} width={x.w} height={x.h} fill="transparent"
              stroke={x.confidence < LOW_CONFIDENCE ? '#c22f22' : '#2f7a63'} strokeWidth="1.5"
              strokeDasharray={x.confidence < LOW_CONFIDENCE ? '5 3' : undefined}
              onClick={() => onField?.(x.key)} style={{ cursor: onField ? 'pointer' : undefined }} />
          )}
        </g>
      ))}
      {last.y + 80 < v.height && <text x="60" y={v.height - 24} className="doc-small">示範單據，內容均為虛構</text>}
    </svg>
  )
}
