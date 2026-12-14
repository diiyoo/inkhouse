import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.dirname(fileURLToPath(import.meta.url))
const tmplPath = path.join(root, 'client.template.js')
const outPath = path.join(root, 'client.js')
const whaleDir = path.join(root, 'assets', 'whale')

// 鲸鱼娘四状态立绘（Qwen-Image 2.1 生成 + BiRefNet 抠底，源图见 docs/whale-sources/）。
const whaleParts = {
  '__WHALE_TYPING__': 'typing.webp',
  '__WHALE_THINKING__': 'thinking.webp',
  '__WHALE_RESTING__': 'resting.webp',
  '__WHALE_DONE__': 'done.webp',
}

let out = fs.readFileSync(tmplPath, 'utf8')
let b64Total = 0
for (const [placeholder, file] of Object.entries(whaleParts)) {
  const count = out.split(placeholder).length - 1
  if (count !== 1) throw new Error(`placeholder ${placeholder} expected once, got ${count}`)
  const b64 = fs.readFileSync(path.join(whaleDir, file)).toString('base64')
  out = out.split(placeholder).join('data:image/webp;base64,' + b64)
  b64Total += b64.length
}
if (out.includes('__WHALE_')) throw new Error('unreplaced whale placeholder')
fs.writeFileSync(outPath, out)
console.log('wrote', outPath, fs.statSync(outPath).size, 'bytes; whale', b64Total, 'b64 chars')
