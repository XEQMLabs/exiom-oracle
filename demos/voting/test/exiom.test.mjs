// With an API key, Exiom issues and checks the cards. This runs the same journey against a stand-in that answers
// the way server/src/routes/credentials.ts does, so the requests and the handling of every answer are tested.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
const seen = [], issued = new Map(), used = new Set(); let api, app, call, up = true
before(async () => {
  api = createServer(async (req, res) => {
    let b = ''; for await (const c of req) b += c; const body = b ? JSON.parse(b) : null, send = (s, o) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(o ? JSON.stringify(o) : '') }; seen.push({ method: req.method, path: req.url, key: req.headers['x-xeqm-api-key'], body })
    if (!up) return send(503, { title: 'Service Unavailable', detail: 'signer offline' })
    if (req.url === '/v1/credentials' && req.method === 'POST') { if (req.headers['x-xeqm-api-key'] !== 'test-key') return send(401, { title: 'Unauthorized' }); const c = Card.issue('22'.repeat(32), { id: crypto.randomUUID(), subject: body.subject, schema: body.schema_id, claims: body.claims, days: 90 }); issued.set(c.envelope.credential_id, { revoked: false }); return send(201, { credential_id: c.envelope.credential_id, ...c }) }
    if (req.method === 'DELETE') { issued.get(req.url.split('/').pop()).revoked = true; return send(204) }
    const p = body.presentation, r = Card.verify(p, Card.issuerAddress('22'.repeat(32))), row = issued.get(p.credential.envelope.credential_id), n = p.credential.envelope.credential_id + p.binding.nonce, again = used.has(n); used.add(n)
    send(200, !row ? { valid: false, reason: 'unknown credential', disclosed: {} } : row.revoked ? { ...r, valid: false, reason: 'revoked' } : again ? { ...r, valid: false, reason: 'presentation nonce already used' } : r)
  }); await new Promise(r => api.listen(0, '127.0.0.1', r)); process.env.EXIOM_API = `http://127.0.0.1:${api.address().port}`; process.env.EXIOM_API_KEY = 'test-key'
  app = await (await import('../lib/app.mjs')).startApp({ dir: ':memory:', port: 0, oracle: false, samples: false, demo: false })
  call = async (t, m, p, b) => { const r = await fetch(`http://localhost:${app.port}/api${p}`, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { 'X-Session': t } : {}) }, body: m === 'POST' ? JSON.stringify(b || {}) : undefined }); return { ...(await r.json()), http: r.status, cookie: r.headers.get('set-cookie') } }
})
after(async () => { await app.stop(); api.close() })
const token = r => /vote_session=([0-9a-f]{64})/.exec(r.cookie)[1]
test('Exiom issues, checks and cancels the cards', async () => {
  const boss = token(await call(null, 'POST', '/signin', app.first)), { state } = await call(boss, 'POST', '/platform/states', { name: 'North', color: 'green', counties: ['Pine'], rules: { age: 18, stay: 0, citizen: true } }), v = token(await call(null, 'POST', '/signup', { email: 'a@b.example', name: 'Ann', password: 'a long password' }))
  const h = Card.newHolder(), details = { subject: h.subject, full_name: 'Ann Real', birth_date: '1980-01-01', street: '1 Road', moved_in: '2020-01-01', citizen: true, state_id: state.id, county_id: state.counties[0].id }, one = await call(v, 'POST', '/office/card', details); assert.equal(one.http, 200, one.error)
  assert.deepEqual(Object.keys(seen[0].body).sort(), ['claims', 'schema_id', 'subject', 'ttl']); assert.equal(seen[0].body.ttl, 'P90D'); assert.equal(seen[0].key, 'test-key')
  const show = async (card, edit = x => x) => { const a = await call(v, 'POST', '/voter/ask', { state_id: state.id }); return call(v, 'POST', '/voter/register', edit(Card.present(card, h.secret, a.facts, a.verifier, a.purpose, a.nonce))) }
  const first = await show(one.card); assert.equal(first.http, 200, first.error); const check = seen.at(-1); assert.equal(check.path, '/v1/credential-presentations/verify'); assert.equal(check.key, undefined, 'the public check needs no key'); assert.ok(!JSON.stringify(check.body).includes('1980-01-01'))
  const two = await call(v, 'POST', '/office/card', details); assert.equal(seen.at(-1).method, 'DELETE'); assert.ok(seen.at(-1).path.endsWith(one.card.envelope.credential_id)); assert.equal((await show(one.card)).code, 'revoked'); assert.equal((await show(two.card)).http, 200)
  const fake = structuredClone(two.card); fake.disclosures.find(d => d.key === 'age_over_18').value = false; assert.equal((await show(fake)).code, 'altered')
  issued.get(two.card.envelope.credential_id).revoked = true; assert.equal((await show(two.card)).code, 'revoked', 'a card cancelled at Exiom is refused'); issued.get(two.card.envelope.credential_id).revoked = false
  up = false; const down = await show(two.card); assert.equal(down.http, 502); assert.match(down.error, /signer offline/); assert.equal((await call(v, 'POST', '/office/card', details)).http, 502); assert.equal((await call(v, 'GET', '/office/me')).home.card.card_id, two.card.envelope.credential_id, 'a failed request keeps the old card'); up = true
})
