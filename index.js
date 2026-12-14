import fs from 'node:fs'
import path from 'node:path'

/**
 * 印社（inkhouse）—— Host 半：费用取数 / 逐轮计费 / 吐槽库 / 设计选择。
 *
 * 费用：ctx.credentials.resolve('DEEPSEEK_API_KEY') → GET api.deepseek.com/user/balance；
 *       session/event 的 assistant/message usage 逐轮计费，turn/end 结算。
 * 设置：设计选择与吐槽库由客户端设置面板（插件页的 plugins.bundle.config）读写，
 *       落在 DSH_HOME 下的 .inkhouse-design.json / .inkhouse-quips.json。
 * 路由：/inkhouse/billing.json、/inkhouse/quips（POST）、/inkhouse/design（POST）。
 */
export const inject = ['webServer', 'credentials']

const PEAK_HOURS = [[9, 12], [14, 18]]
const WEEKEND_VALLEY_FROM = Math.floor(Date.UTC(2026, 7, 22, 16, 0, 0) / 1000)
const HOLIDAY_VALLEY_FROM = Math.floor(Date.UTC(2026, 8, 18, 16, 0, 0) / 1000)
const HOLIDAY_VALLEY = {
  '2026-01-01': 1, '2026-01-02': 1, '2026-01-03': 1,
  '2026-02-15': 1, '2026-02-16': 1, '2026-02-17': 1, '2026-02-18': 1, '2026-02-19': 1,
  '2026-02-20': 1, '2026-02-21': 1, '2026-02-22': 1, '2026-02-23': 1,
  '2026-04-04': 1, '2026-04-05': 1, '2026-04-06': 1,
  '2026-05-01': 1, '2026-05-02': 1, '2026-05-03': 1, '2026-05-04': 1, '2026-05-05': 1,
  '2026-06-19': 1, '2026-06-20': 1, '2026-06-21': 1,
  '2026-09-25': 1, '2026-09-26': 1, '2026-09-27': 1,
  '2026-10-01': 1, '2026-10-02': 1, '2026-10-03': 1, '2026-10-04': 1,
  '2026-10-05': 1, '2026-10-06': 1, '2026-10-07': 1,
}
const PRICES = {
  flash: { hit: [0.02, 0.04], miss: [1, 2], out: [4, 8] },
  pro: { hit: [0.15, 0.3], miss: [4.5, 9.0], out: [13.5, 27.0] },
}

function bjDateKey(ms) { return new Date(ms + 8 * 3600 * 1000).toISOString().slice(0, 10) }
function isHoliday(bj) { try { return !!HOLIDAY_VALLEY[bj.toISOString().slice(0, 10)] } catch (e) { return false } }
function isPeak(timeSec) {
  const n = Number(timeSec)
  if (!isFinite(n)) return false
  const bj = new Date(n * 1000 + 8 * 3600 * 1000)
  if (n >= WEEKEND_VALLEY_FROM) { const dow = bj.getUTCDay(); if (dow === 0 || dow === 6) return false }
  if (n >= HOLIDAY_VALLEY_FROM && isHoliday(bj)) return false
  const hour = bj.getUTCHours()
  for (const [start, end] of PEAK_HOURS) if (hour >= start && hour < end) return true
  return false
}
function nextChangeAt(timeSec) {
  const n = Number(timeSec)
  if (!isFinite(n)) return null
  const cur = isPeak(n)
  const day0 = Math.floor((n + 8 * 3600) / 86400) * 86400
  for (let d = 0; d <= 12; d += 1) {
    for (const edge of [0, 9, 12, 14, 18]) {
      const cand = day0 + d * 86400 + edge * 3600 - 8 * 3600
      if (cand <= n + 1) continue
      if (isPeak(cand) !== cur) return cand
    }
  }
  return null
}
function priceFor(model) {
  const m = String(model || '').toLowerCase()
  return m.indexOf('pro') >= 0 ? PRICES.pro : PRICES.flash
}

function homeDir() { return process.env.DSH_HOME || process.env.DSH_HOME_DIR || path.join(process.env.USERPROFILE || '.', '.dsh') }
function ledgerPath() { return path.join(homeDir(), '.inkhouse-usage.json') }
function quipsPath() { return path.join(homeDir(), '.inkhouse-quips.json') }
function designPath() { return path.join(homeDir(), '.inkhouse-design.json') }

function readJson(p, fallback) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')) } catch (e) { return fallback }
}
function writeJson(p, v) { try { fs.writeFileSync(p, JSON.stringify(v), 'utf8') } catch (e) { /* ignore */ } }

function readExtraQuips() {
  const j = readJson(quipsPath(), [])
  return Array.isArray(j) ? j.filter((x) => typeof x === 'string') : []
}
function writeExtraQuips(arr) { writeJson(quipsPath(), arr.slice(-300)) }
function readDesign() {
  const j = readJson(designPath(), null)
  const d = String((j && j.design) || 'riso')
  if (d === 'mono') return 'night' // 旧「墨白」已被「夜印」取代
  return d === 'default' || d === 'night' || d === 'riso' ? d : 'riso'
}

export function apply(ctx) {
  // 从旧的 @local/smooth-ui 改名而来：数据文件一次性迁移到 .inkhouse-*（新文件已存在则不动）
  for (const [from, to] of [
    ['.smooth-ui-usage.json', '.inkhouse-usage.json'],
    ['.smooth-ui-quips.json', '.inkhouse-quips.json'],
    ['.smooth-ui-design.json', '.inkhouse-design.json'],
  ]) {
    try {
      const src = path.join(homeDir(), from)
      const dst = path.join(homeDir(), to)
      if (fs.existsSync(src) && !fs.existsSync(dst)) fs.renameSync(src, dst)
    } catch (e) { /* ignore */ }
  }
  let cache = null
  let cacheAt = 0
  let inFlight = null
  const TTL = 15000

  const turnAggs = new Map()
  let lastTurn = null
  let ledger = readJson(ledgerPath(), {})

  function ensureLedger() {
    const key = bjDateKey(Date.now())
    if (!ledger || typeof ledger !== 'object') ledger = {}
    if (ledger.date !== key) ledger = { date: key, todayUsage: 0, dayStart: null, lastBalance: null, history: ledger.history || {} }
    if (!ledger.history || typeof ledger.history !== 'object') ledger.history = {}
    if (ledger.todayEventCost == null) ledger.todayEventCost = 0
    return ledger
  }
  function saveLedger() { writeJson(ledgerPath(), ledger) }

  function settle(sessionId) {
    const agg = turnAggs.get(sessionId)
    if (!agg) return
    turnAggs.delete(sessionId)
    if (!(agg.cost > 0) && !(agg.tokens > 0)) return
    lastTurn = { cost: agg.cost, tokens: agg.tokens, model: agg.model || '', turn: agg.turn, at: Date.now() }
    const lg = ensureLedger()
    lg.lastTurn = lastTurn
    lg.todayEventCost = (Number(lg.todayEventCost) || 0) + agg.cost
    lg.history[lg.date] = Math.max(Number(lg.history[lg.date]) || 0, Number(lg.todayUsage) || 0)
    saveLedger()
  }

  ctx.on('session/event', (session, event) => {
    try {
      const sid = session && session.id ? session.id : 'default'
      const type = event && event.type
      const d = event && event.data
      if (!d || typeof d !== 'object') return
      if (type === 'turn/end') { settle(sid); return }
      if (type !== 'assistant/message') return
      const turn = Number(d.turn)
      const usage = d.usage
      if (!usage || typeof usage !== 'object' || !isFinite(turn)) return
      let agg = turnAggs.get(sid)
      if (!agg || agg.turn !== turn) { if (agg) settle(sid); agg = { turn, cost: 0, tokens: 0, model: '' }; turnAggs.set(sid, agg) }
      const input = Number(usage.inputTokens) || 0
      const cacheTok = Number(usage.cacheReadTokens) || 0
      const output = Number(usage.outputTokens) || 0
      const model = (d.message && d.message.source && d.message.source.model) || ''
      const p = priceFor(model)
      const off = isPeak(Math.floor(Date.now() / 1000)) ? 1 : 0
      agg.cost += (cacheTok / 1e6) * p.hit[off] + (input / 1e6) * p.miss[off] + (output / 1e6) * p.out[off]
      agg.tokens += input + cacheTok + output
      agg.model = model || agg.model
    } catch (e) { /* ignore */ }
  })

  ctx.on('session/disposed', (session) => { if (session && session.id) turnAggs.delete(session.id) })

  async function fetchBalance() {
    let cred = null
    try { cred = await ctx.credentials.resolve('DEEPSEEK_API_KEY') } catch (e) { cred = null }
    const key = cred && cred.value ? String(cred.value) : ''
    if (!key) return { ok: false, code: 'NO_KEY', error: '未配置 DEEPSEEK_API_KEY' }
    let res
    try {
      res = await fetch('https://api.deepseek.com/user/balance', { headers: { Authorization: 'Bearer ' + key, accept: 'application/json' } })
    } catch (e) { return { ok: false, code: 'NET', error: String((e && e.message) || e) } }
    if (!res.ok) return { ok: false, code: 'HTTP', error: 'HTTP ' + res.status }
    let data
    try { data = await res.json() } catch (e) { return { ok: false, code: 'SHAPE', error: '响应不是 JSON' } }
    const info = Array.isArray(data && data.balance_infos) ? data.balance_infos[0] : null
    const num = (x) => { const v = Number(x); return Number.isFinite(v) ? v : null }
    if (!info || info.total_balance === undefined || num(info.total_balance) === null) return { ok: false, code: 'SHAPE', error: '余额接口结构异常' }
    return { ok: true, currency: String(info.currency || 'CNY'), totalBalance: num(info.total_balance), bonusBalance: num(info.granted_balance), rechargeBalance: num(info.topped_up_balance) }
  }

  async function payload(refresh) {
    const now = Math.floor(Date.now() / 1000)
    let bal
    if (!refresh && cache && Date.now() - cacheAt < TTL) bal = cache
    else if (inFlight) bal = await inFlight
    else {
      inFlight = fetchBalance().then((r) => { cache = r; cacheAt = Date.now(); inFlight = null; return r })
      bal = await inFlight
    }
    const lg = ensureLedger()
    if (bal && bal.ok && bal.totalBalance != null) {
      const cur = Number(bal.totalBalance)
      if (lg.dayStart == null) { lg.dayStart = cur; if (lg.todayUsage == null) lg.todayUsage = 0 }
      const drop = Math.max(0, Number(lg.dayStart) - cur)
      const evt = Number(lg.todayEventCost) || 0
      lg.todayUsage = Math.max(drop, evt)
      lg.lastBalance = cur
      lg.history[lg.date] = lg.todayUsage
      saveLedger()
    }
    return {
      ...bal,
      tier: isPeak(now) ? 'peak' : 'valley',
      nextChangeAt: nextChangeAt(now),
      now,
      lastTurn,
      todayUsage: Number(lg.todayUsage) || 0,
      design: readDesign(),
      quips: readExtraQuips(),
      today: { date: lg.date, cost: Number(lg.todayUsage) || 0, eventCost: Number(lg.todayEventCost) || 0 },
    }
  }

  function json(res, code, obj) {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify(obj))
  }

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/inkhouse/billing.json',
    handler: async (req, res) => {
      try {
        const refresh = new URL(req.url || '/', 'http://localhost').searchParams.get('refresh') === '1'
        json(res, 200, await payload(refresh))
      } catch (e) { json(res, 200, { ok: false, code: 'ERR', error: String((e && e.message) || e) }) }
    },
  }), 'inkhouse: billing route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/inkhouse/quips',
    handler: (req, res) => {
      if (req.method !== 'POST') { json(res, 405, { ok: false, error: 'POST only' }); return }
      let body = ''
      let tooBig = false
      req.on('data', (chunk) => {
        if (tooBig) return
        body += chunk
        if (body.length > 20000) { tooBig = true; json(res, 413, { ok: false, error: 'too large' }) }
      })
      req.on('end', () => {
        if (tooBig) return
        try {
          const parsed = JSON.parse(body || '{}')
          const remove = String((parsed && parsed.remove != null) ? parsed.remove : '').trim().slice(0, 200)
          if (remove) {
            const arr = readExtraQuips()
            const next = arr.filter((x) => x !== remove)
            writeExtraQuips(next)
            json(res, 200, { ok: true, removed: arr.length - next.length, quips: next })
            return
          }
          const text = String((parsed && parsed.text != null) ? parsed.text : '').trim().slice(0, 200)
          if (!text) { json(res, 400, { ok: false, error: '内容为空' }); return }
          const arr = readExtraQuips()
          if (!arr.includes(text)) arr.push(text)
          writeExtraQuips(arr)
          json(res, 200, { ok: true, quips: arr })
        } catch (e) { json(res, 400, { ok: false, error: String((e && e.message) || e) }) }
      })
    },
  }), 'inkhouse: quips route')

  ctx.effect(() => ctx.webServer.register({
      kind: 'exact',
      path: '/inkhouse/design',
      handler: (req, res) => {
      if (req.method !== 'POST') { json(res, 405, { ok: false, error: 'POST only' }); return }
      let body = ''
      req.on('data', (chunk) => { if (body.length < 4000) body += chunk })
      req.on('end', () => {
        try {
          const parsed = JSON.parse(body || '{}')
          const raw = String((parsed && parsed.design) || '').trim()
          const id = raw === 'mono' ? 'night' : raw // 兼容旧的「墨白」选择 → 夜印
          if (id !== 'riso' && id !== 'night' && id !== 'default') { json(res, 400, { ok: false, error: '未知设计' }); return }
          try { fs.writeFileSync(designPath(), JSON.stringify({ design: id }), 'utf8') }
          catch (e) { json(res, 500, { ok: false, error: '写入失败' }); return }
          json(res, 200, { ok: true, design: id })
        } catch (e) { json(res, 400, { ok: false, error: String((e && e.message) || e) }) }
      })
      },
    }), 'inkhouse: design route')

}
