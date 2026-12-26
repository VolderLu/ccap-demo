// 只保留介面用到的字，讓字型由 3 MB 降到數十 KB，並且不連外部字型服務。
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import subsetFont from 'subset-font'

const walk = d => readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(join(d, e.name)) : /\.tsx?$/.test(e.name) ? [join(d, e.name)] : [])
const ascii = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('')
const text = [...new Set(walk('src').map(f => readFileSync(f, 'utf8')).join('') + ascii)].join('')
const dir = 'node_modules/@fontsource/ibm-plex-sans-tc/files'
let css = ''
await Promise.all([400, 600].flatMap(w => ['chinese-traditional', 'latin'].map(async s => {
  const out = await subsetFont(readFileSync(`${dir}/ibm-plex-sans-tc-${s}-${w}-normal.woff2`), s === 'latin' ? ascii : [...text].filter(c => c.charCodeAt(0) > 126).join(''), { targetFormat: 'woff2' })
  writeFileSync(`src/fonts/${s}-${w}.woff2`, out)
  console.log(s, w, (out.length / 1024).toFixed(0) + ' KB')
})))
for (const w of [400, 600]) for (const [s, r] of [['chinese-traditional', 'U+0080-10FFFF'], ['latin', 'U+0020-007E']])
  css += `@font-face{font-family:'Plex TC';font-weight:${w};font-display:swap;src:url(./${s}-${w}.woff2) format('woff2');unicode-range:${r}}\n`
writeFileSync('src/fonts/fonts.css', css)
