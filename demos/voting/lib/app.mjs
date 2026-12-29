// Puts the parts together. server.mjs and the tests both start here.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import { openAll, hashPassword, id, now } from './db.mjs'
import { makeOffice, Refused } from './office.mjs'
await import('../vendor/noble.min.js'); for (const f of ['ballot', 'card', 'recount', 'keys', 'draw', 'recorded', 'oracle']) await import(`./${f}.js`)
const { makeElections } = await import('./elections.mjs'), { makeApi } = await import('./api.mjs'), { seed } = await import('./seed.mjs')

const ROOT = new URL('../', import.meta.url), TYPES = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', png: 'image/png', svg: 'image/svg+xml', woff2: 'font/woff2', txt: 'text/plain; charset=utf-8' }
/** The files the browser gets. Anything not listed here stays on the server. */
const SHARED = new Set(['ballot.js', 'card.js', 'recount.js', 'keys.js', 'draw.js'])
const HEADERS = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY', 'Cross-Origin-Opener-Policy': 'same-origin', 'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'" }

export async function startApp({ dir, port = 4600, host = '127.0.0.1', demo = true, oracle = true, samples = true, say = () => {} }) {
  const { votes, office: officeDb } = openAll(dir), office = makeOffice(officeDb), engine = makeElections({ votes, office })
  const newKey = votes.get('SELECT COUNT(*) AS n FROM users').n === 0; let first = null
  if (oracle) await tick(true)
  if (newKey && samples) await seed({ db: votes, office, engine, say })
  else if (newKey) { first = { email: 'admin@example.org', password: randomBytes(9).toString('base64url') }; votes.run('INSERT INTO users VALUES (?,?,?,?,NULL,NULL,?,0,0,?)', id('user'), first.email, 'Platform administrator', 'platform', hashPassword(first.password), now()) }
  const api = makeApi({ votes, office, engine, demo, passphrases: JSON.parse(votes.setting('passphrases') || '{}') })

  async function tick(first) {
    try { if (first || !Oracle.state.current) await Oracle.members(); await Oracle.refresh() } catch { Oracle.state.live = false }
    if (Oracle.state.live) await engine.settleDraws().catch(e => say(`A draw couldn’t be finished: ${e.message}`))
    for (const e of votes.all(`SELECT id FROM elections WHERE status IN ('ready','open')`)) engine.election(e.id)
  }
  let busy = false; const every = setInterval(async () => { if (busy) return; busy = true; try { if (oracle) await tick(); else for (const e of votes.all(`SELECT id FROM elections WHERE status IN ('ready','open')`)) engine.election(e.id) } finally { busy = false } }, 30000); every.unref()

  const server = createServer(async (req, res) => {
    const send = (status, type, body, extra = {}) => { res.writeHead(status, { ...HEADERS, 'Content-Type': type, 'Cache-Control': 'no-store', ...extra }); res.end(body) }, json = (status, o, extra) => send(status, TYPES.js.replace('text/javascript', 'application/json'), JSON.stringify(o), extra)
    try {
      const url = new URL(req.url, 'http://localhost'), here = (req.headers.host || '').replace(/:\d+$/, '')
      // A page on another site can't reach this server through a name it controls, or send requests in the visitor's name.
      if (host === '127.0.0.1' && !['localhost', '127.0.0.1', '[::1]'].includes(here)) return json(403, { error: 'Open this at http://localhost' })
      if (url.pathname.startsWith('/api/')) {
        if (!['GET', 'POST'].includes(req.method)) return json(405, { error: 'Not allowed' })
        let body = null
        if (req.method === 'POST') {
          if (!/^application\/json/.test(req.headers['content-type'] || '')) return json(415, { error: 'Send JSON.' })
          if (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) return json(403, { error: 'That request came from another website.' })
          const parts = []; let size = 0; for await (const c of req) { size += c.length; if (size > 6e6) return json(413, { error: 'That’s too big.' }); parts.push(c) }
          try { body = JSON.parse(Buffer.concat(parts).toString('utf8') || '{}') } catch { return json(400, { error: 'The request is damaged.' }) }
        }
        const cookie = /(?:^|;\s*)vote_session=([0-9a-f]{64})/.exec(req.headers.cookie || '')?.[1], token = req.headers['x-session'] ?? cookie
        const out = await api.handle({ method: req.method, path: url.pathname.slice(4), query: url.searchParams, body, token, ip: req.socket.remoteAddress }), extra = {}
        if ('session' in out) { extra['Set-Cookie'] = `vote_session=${out.session}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${out.session ? 43200 : 0}`; delete out.session }
        return json(200, out, extra)
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') return json(405, { error: 'Not allowed' })
      const path = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname), ext = path.split('.').pop(), safe = /^\/[\w./-]+$/.test(path) && !path.includes('..') && TYPES[ext]
      const file = !safe ? null : path.startsWith('/lib/') ? (SHARED.has(path.slice(5)) ? '.' + path : null) : path === '/vendor/noble.min.js' ? '.' + path : './public' + path
      try { if (!file) throw 0; return send(200, TYPES[ext], await readFile(new URL(file, ROOT)), ext === 'woff2' ? { 'Cache-Control': 'max-age=86400' } : {}) } catch { return send(404, 'text/plain; charset=utf-8', 'Not found') }
    } catch (e) {
      if (e instanceof Refused) return json(e.status, { error: e.message, ...(e.code ? { code: e.code } : {}) })
      if (e.errcode === 2067 || e.errcode === 1555) return json(409, { error: 'Somebody else just did that. Reload the page.' })   // two requests at once, and the database kept the first
      if (e instanceof URIError || ['ERR_INVALID_URL', 'ERR_INVALID_ARG_TYPE'].includes(e.code)) return json(400, { error: 'The request is damaged.' })
      say(`Something went wrong: ${e.stack || e}`); if (!res.headersSent) json(500, { error: 'Something went wrong on the server. The details are in its window.' })
    }
  })
  server.keepAliveTimeout = 65000
  await new Promise((ok, no) => { server.once('error', no); server.listen(port, host, ok) })
  return { server, api, engine, office, votes, first, port: server.address().port, tick, stop: () => new Promise(r => { clearInterval(every); server.closeAllConnections(); server.close(() => { votes.close(); officeDb.close(); r() }) }) }
}
