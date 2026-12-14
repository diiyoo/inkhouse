import fs from 'node:fs'
import path from 'node:path'

const asar = process.env.DSH_ASAR || 'D:/DSH/resources/app.asar'
const fd = fs.openSync(asar, 'r')
const head = Buffer.alloc(16)
fs.readSync(fd, head, 0, 16, 0)
const headerPickleSize = head.readUInt32LE(4)
const headerBuf = Buffer.alloc(headerPickleSize)
fs.readSync(fd, headerBuf, 0, headerPickleSize, 8)
const stringSize = headerBuf.readUInt32LE(4)
const header = JSON.parse(headerBuf.subarray(8, 8 + stringSize).toString('utf8'))
const dataOffset = 8 + headerPickleSize

const out = []
function walk(node, prefix) {
  for (const [name, child] of Object.entries(node.files || {})) {
    const p = prefix ? prefix + '/' + name : name
    if (child.files) walk(child, p)
    else out.push({ path: p, size: child.size, offset: child.offset })
  }
}
walk(header, '')

const re = new RegExp(process.argv[2] || '\\.module\\.css$')
const dest = process.argv[3] || '.tmp/pkg'
let n = 0
for (const h of out) {
  if (!re.test(h.path)) continue
  const buf = Buffer.alloc(h.size)
  fs.readSync(fd, buf, 0, h.size, dataOffset + Number(h.offset))
  const rel = h.path.replace(/^dsh\/node_modules\/@deepseek-ai\//, '').replace(/^dsh\//, 'pkg/').replace(/[\\/]/g, '__')
  fs.mkdirSync(dest, { recursive: true })
  fs.writeFileSync(path.join(dest, rel), buf)
  n++
}
console.log('extracted', n, 'files to', dest)
