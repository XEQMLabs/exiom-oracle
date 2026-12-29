// Serves the demo on this computer and, if you give it a key, lets the concert
// hall make its three calls for real. The key stays in this process: the page
// never sees it, and only the three calls listed below can use it.
//
//   EXIOM_API_KEY=xeqm_live_… node serve.mjs
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, normalize, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'

const PORT = Number(process.env.PORT ?? 4680)
const BASE = process.env.EXIOM_BASE_URL ?? 'https://api.exiom.network'
const KEY = process.env.EXIOM_API_KEY ?? ''
const ROOT = fileURLToPath(new URL('.', import.meta.url))
const HOSTS = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`])
const ALLOWED = [
  /^\/v1\/credentials$/,
  /^\/v1\/credentials\/[0-9a-f-]{36}\/present$/,
  /^\/v1\/credential-presentations\/verify$/,
]
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png' }

const send = (res, status, body, type = 'application/json') => res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' }).end(type === 'application/json' ? JSON.stringify(body) : body)

async function proxy(req, res, path) {
  if (!KEY) return send(res, 503, { detail: 'Start serve.mjs with EXIOM_API_KEY set' })
  // Another website open in the same browser can't set this header.
  if (req.headers['x-demo'] !== '1') return send(res, 403, { detail: 'Only this page may use the key' })
  if (!ALLOWED.some(p => p.test(path))) return send(res, 404, { detail: 'This demo does not make that call' })
  const chunks = []
  let size = 0
  for await (const c of req) { size += c.length; if (size > 100_000) return send(res, 413, { detail: 'Too large' }); chunks.push(c) }
  const isPublic = path === '/v1/credential-presentations/verify'
  const r = await fetch(BASE + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'user-agent': 'exiom-demo/1.0', ...(isPublic ? {} : { 'x-xeqm-api-key': KEY, 'idempotency-key': randomUUID() }) },
    body: Buffer.concat(chunks),
    signal: AbortSignal.timeout(20_000),
    // Don't follow a redirect: the default would carry the API key to wherever the
    // reply points, including another host. A redirect is treated as a failure.
    redirect: 'manual',
  })
  send(res, r.status, await r.json().catch(() => ({ detail: `Exiom answered ${r.status}` })))
}

createServer(async (req, res) => {
  try {
    if (!HOSTS.has(req.headers.host ?? '')) return send(res, 403, { detail: 'Open this page at localhost' })
    const path = new URL(req.url, 'http://localhost').pathname
    if (req.method === 'GET' && path === '/exiom/status') return send(res, 200, { key: KEY !== '' })
    if (req.method === 'POST' && path.startsWith('/exiom/')) return await proxy(req, res, path.slice('/exiom'.length))
    if (req.method !== 'GET') return send(res, 405, { detail: 'Not allowed' })
    const file = normalize(ROOT + (path === '/' ? 'index.html' : decodeURIComponent(path)))
    if (!file.startsWith(ROOT) || file.includes(sep + '.') || !TYPES[extname(file)]) return send(res, 404, { detail: 'Not found' })
    send(res, 200, await readFile(file), TYPES[extname(file)])
  } catch (err) {
    send(res, err.code === 'ENOENT' ? 404 : 502, { detail: err.code === 'ENOENT' ? 'Not found' : 'The API could not be reached' })
  }
}).listen(PORT, '127.0.0.1', () => console.log(`Open http://localhost:${PORT}${KEY ? ' (your key is connected)' : ' (no key, so keyed calls are simulated)'}`))
