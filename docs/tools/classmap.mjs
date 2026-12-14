import fs from 'node:fs'
import path from 'node:path'

// 从编译后的 client bundle 里抽出 CSS Modules 类名映射：
//   module_css_default = { "localName": "<hash>_<localName>", ... }
// 用法： node classmap.mjs <已解出的 client bundle 目录> [输出 json 路径]
const dir = process.argv[2] || '.tmp/pkg'
const outPath = process.argv[3] || path.join(dir, 'classmap.json')

const files = fs.readdirSync(dir).filter(f => f.endsWith('.js'))
const out = {}
for (const f of files) {
  const src = fs.readFileSync(path.join(dir, f), 'utf8')
  const re = /var ([A-Za-z0-9_]+_module_css_default)=\{("[^"]*":`[^`]*`,?)+\}/g
  let m
  while ((m = re.exec(src))) {
    const name = m[1]
    const body = m[0]
    const obj = {}
    const pre = /"([^"]+)":`([^`]+)`/g
    let p
    while ((p = pre.exec(body))) obj[p[1]] = p[2]
    out[f + '#' + name] = obj
  }
}
fs.writeFileSync(outPath, JSON.stringify(out, null, 2))
console.log('modules', Object.keys(out).length, '->', outPath)
for (const k of Object.keys(out)) console.log(k, Object.keys(out[k]).length)
