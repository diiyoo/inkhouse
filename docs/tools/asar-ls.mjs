import fs from 'node:fs'

const asar = process.env.DSH_ASAR || 'D:/DSH/resources/app.asar'
const fd = fs.openSync(asar, 'r')
const head = Buffer.alloc(16)
fs.readSync(fd, head, 0, 16, 0)
const headerPickleSize = head.readUInt32LE(4)
const headerBuf = Buffer.alloc(headerPickleSize)
fs.readSync(fd, headerBuf, 0, headerPickleSize, 8)
// header pickle: uint32 payloadSize, uint32 stringSize, string...
const stringSize = headerBuf.readUInt32LE(4)
const json = headerBuf.subarray(8, 8 + stringSize).toString('utf8')
const header = JSON.parse(json)
const dataOffset = 8 + headerPickleSize

const out = []
function walk(node, prefix) {
  for (const [name, child] of Object.entries(node.files || {})) {
    const p = prefix ? prefix + '/' + name : name
    if (child.files) walk(child, p)
    else out.push({ path: p, size: child.size, offset: child.offset, unpacked: child.unpacked })
  }
}
walk(header, '')

const filter = process.argv[2] ? new RegExp(process.argv[2]) : null
const hits = out.filter(f => !filter || filter.test(f.path))
console.log(JSON.stringify({ dataOffset, total: out.length, hits: hits.length }, null, 0))
for (const h of hits.slice(0, 400)) console.log(h.size.toString().padStart(9), h.path)
