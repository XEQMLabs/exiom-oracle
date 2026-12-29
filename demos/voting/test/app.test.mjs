// The whole system over HTTP, from an empty database to a certified result, and every way of cheating we could think of.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { request } from 'node:http'
import { startApp } from '../lib/app.mjs'
const DAY = 86400, T = () => Math.floor(Date.now() / 1000), born = y => { const d = new Date(); d.setUTCFullYear(d.getUTCFullYear() - y); return new Date(+d - 5 * 864e5).toISOString().slice(0, 10) }, ago = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10)
let app, root, call, bad, world = {}

before(async () => {
  app = await startApp({ dir: ':memory:', port: 0, oracle: false, samples: false, demo: false }); root = `http://localhost:${app.port}`
  call = async (who, method, path, body) => { const r = await fetch(root + '/api' + path, { method, headers: { ...(body !== undefined || method === 'POST' ? { 'Content-Type': 'application/json' } : {}), ...(who ? { 'X-Session': who } : {}) }, body: method === 'POST' ? JSON.stringify(body || {}) : undefined }), j = await r.json(); return { ...j, http: r.status, cookie: r.headers.get('set-cookie') } }
  bad = async (status, pattern, ...a) => { const r = await call(...a); assert.equal(r.http, status, `${a[1]} ${a[2]} gave ${r.http}: ${r.error || JSON.stringify(r).slice(0, 200)}`); if (pattern) assert.match(r.error, pattern); return r }
})
after(() => app.stop())
const ok = async (...a) => { const r = await call(...a); assert.equal(r.http, 200, `${a[1]} ${a[2]} gave ${r.http}: ${r.error}`); return r }
const signIn = async (email, password) => /vote_session=([0-9a-f]{64})/.exec((await ok(null, 'POST', '/signin', { email, password })).cookie)[1]
const PEOPLE = { full_name: 'Ada Voter', birth_date: born(40), street: '1 Test Road', moved_in: ago(400), citizen: true }

async function voter(name, place, change = {}) {
  const r = await ok(null, 'POST', '/signup', { email: `${name.toLowerCase()}@voter.example`, name, password: 'a long password' }), token = /vote_session=([0-9a-f]{64})/.exec(r.cookie)[1], holder = Card.newHolder()
  const details = { ...PEOPLE, full_name: `${name} Voter`, ...place, ...change, subject: holder.subject }, { card } = await ok(token, 'POST', '/office/card', details)
  return { token, holder, card, details }
}
async function show(v, stateId, { card = v.card, secret = v.holder.secret, edit = p => p, extra = [], share } = {}) {
  const a = await ok(v.token, 'POST', '/voter/ask', { state_id: stateId }); return { ...edit(Card.present(card, secret, [...a.facts, ...extra], a.verifier, a.purpose, a.nonce)), share_age: share }
}
const register = async (v, sid, o) => call(v.token, 'POST', '/voter/register', await show(v, sid, o))
async function ballot(v, eid, picks) {
  const e = await ok(null, 'GET', `/public/elections/${eid}`), serial = Ballot.newSerial(), h = Ballot.hide(eid, serial), s = await ok(v.token, 'POST', `/voter/stamp/${eid}`, { hidden: h.hidden }), shape = Recount.shape(e, s.county_id)
  const chosen = Object.fromEntries(e.contests.filter(c => shape.some(x => x.id === c.id)).map(c => [c.id, (picks[c.title] || []).map(l => c.options.findIndex(o => o.label === l))]))
  return { county: s.county_id, serial, stamp: Ballot.reveal(s.stamped, h.r), votes: Ballot.seal(s.public_key, eid, serial, shape, chosen) }
}
async function holdKey(token, eid) { const k = Ballot.makeKey(eid); await ok(token, 'POST', `/manage/elections/${eid}/key`, { public: k.public, proof: k.proof, locked: await Keys.lock(k.secret, 'pass phrase') }); return k }
async function useKey(token, eid) { const b = await ok(null, 'GET', `/public/elections/${eid}/board`), h = await ok(token, 'GET', `/manage/elections/${eid}/key`), secret = await Keys.unlock(h.locked, 'pass phrase'); assert.equal(Recount.boxProblem(b, 5), null); return ok(token, 'POST', `/manage/elections/${eid}/halves`, { halves: Recount.halves(b, Recount.sums(b), secret) }) }

test('a platform administrator sets up two states and their staff', async () => {
  const boss = world.boss = await signIn(app.first.email, app.first.password)
  await bad(422, /voting ages/, boss, 'POST', '/platform/states', { name: 'Nowhere', color: 'green', counties: ['A'], rules: { age: 12, stay: 0 } })
  const north = world.north = (await ok(boss, 'POST', '/platform/states', { name: 'North', color: 'green', motto: '', counties: ['Pine', 'Oak', 'Elm'], rules: { age: 18, stay: 30, citizen: true } })).state, south = world.south = (await ok(boss, 'POST', '/platform/states', { name: 'South', color: 'blue', counties: ['Reed'], rules: { age: 16, stay: 0, citizen: false } })).state
  await bad(409, /already/, boss, 'POST', '/platform/states', { name: 'north', color: 'green', counties: ['A'], rules: { age: 18, stay: 0 } })
  world.at = Object.fromEntries([...north.counties, ...south.counties].map(c => [c.name, c.id]))
  const hire = async (by, email, role, more = {}) => { const r = await ok(by, 'POST', '/staff', { email, name: `The ${email.split('@')[0]}`, role, ...more }); return signIn(email, r.password) }
  world.admin = await hire(boss, 'north@x.example', 'state', { state_id: north.id }); world.southAdmin = await hire(boss, 'south@x.example', 'state', { state_id: south.id })
  world.clerks = {}; for (const c of ['Pine', 'Oak', 'Elm']) world.clerks[c] = await hire(world.admin, `${c.toLowerCase()}@x.example`, 'county', { county_id: world.at[c] })
  world.observer = await hire(boss, 'watch@x.example', 'observer', { state_id: north.id }); world.southObserver = await hire(boss, 'southwatch@x.example', 'observer', { state_id: south.id })
  await bad(403, /can’t appoint/, world.admin, 'POST', '/staff', { email: 'x@x.example', name: 'Xx', role: 'observer' })   // a state can't choose who holds the second key
  await bad(403, /can’t appoint/, world.admin, 'POST', '/staff', { email: 'x@x.example', name: 'Xx', role: 'platform' }); await bad(403, /can’t appoint/, boss, 'POST', '/staff', { email: 'x@x.example', name: 'Xx', role: 'county', state_id: north.id, county_id: world.at.Pine })
  await bad(422, /different state/, world.admin, 'POST', '/staff', { email: 'x@x.example', name: 'Xx', role: 'county', county_id: world.at.Reed })
})

test('voters are registered only when their card proves the state’s rules', async () => {
  const { north, south, at } = world, pine = { state_id: north.id, county_id: at.Pine }
  const reason = async (r, code, pattern) => { const x = await r; assert.equal(x.http, 403, x.error || 'was accepted'); assert.equal(x.code, code); assert.match(x.error, pattern) }
  const ada = world.ada = await voter('Ada', pine)
  // What's shown is only what's asked for.
  const shown = await show(ada, north.id); assert.deepEqual(shown.presentation.disclosed.map(d => d.key).sort(), ['age_over_18', 'citizen', 'county', 'person', 'resident_30_days', 'state']); assert.ok(!JSON.stringify(shown).includes(PEOPLE.birth_date))
  assert.equal((await call(ada.token, 'POST', '/voter/register', shown)).registration.county, 'Pine'); await reason(call(ada.token, 'POST', '/voter/register', shown), 'reused', /already used/)
  await bad(422, /Don’t share birth_date/, ada.token, 'POST', '/voter/register', await show(ada, north.id, { extra: ['birth_date'] }))
  await reason(register(await voter('Young', pine, { birth_date: born(17) }), north.id), 'age', /18 or older/); await reason(register(await voter('Visitor', pine, { citizen: false }), north.id), 'citizen', /citizen/); await reason(register(await voter('Mover', pine, { moved_in: ago(12) }), north.id), 'stay', /30 days/)
  await reason(register(await voter('Away', { state_id: south.id, county_id: at.Reed }), north.id), 'place', /live in South/)
  const young = await voter('Teen', pine, { birth_date: born(17) })
  await reason(register(young, north.id, { edit: p => { p.presentation.disclosed.find(d => d.key === 'age_over_18').value = true; return p } }), 'borrowed', /different wallet/)          // edited after signing
  const forged = structuredClone(young.card); forged.disclosures.find(d => d.key === 'age_over_18').value = true; await reason(register(young, north.id, { card: forged }), 'altered', /changed after it was signed/)
  const own = Card.issue('11'.repeat(32), { id: 'card_mine', subject: young.holder.subject, schema: 'demo.voter-id.v1', claims: Object.fromEntries(forged.disclosures.map(d => [d.key, d.value])), days: 9 }); await reason(register(young, north.id, { card: own }), 'unknown', /wasn’t issued/)
  own.envelope.credential_id = young.card.envelope.credential_id; await reason(register(young, north.id, { card: own }), 'altered', /signature on this card/)
  await reason(register(young, north.id, { card: ada.card }), 'borrowed', /different wallet/); await reason(register(young, north.id, { card: ada.card, secret: young.holder.secret }), 'borrowed', /different wallet/)
  // One person, two accounts.
  await reason(register(await voter('Ada2', pine, { full_name: 'ada  VOTER' }), north.id), 'twice', /already registered/)
  // A replaced card stops working.
  const old = ada.card; await ok(ada.token, 'POST', '/office/card', { ...ada.details }); await reason(register(ada, north.id, { card: old }), 'revoked', /replaced/)
  assert.equal(app.votes.get('SELECT COUNT(*) AS n FROM registrations').n, 1)
})

test('sixteen-year-olds and non-citizens can register where the rules allow it', async () => {
  const v = await voter('Sixteen', { state_id: world.south.id, county_id: world.at.Reed }, { birth_date: born(16), citizen: false, moved_in: ago(1) }); world.southVoter = v
  const a = await ok(v.token, 'POST', '/voter/ask', { state_id: world.south.id }); assert.deepEqual(a.facts, ['state', 'county', 'person', 'age_over_16']); assert.equal((await register(v, world.south.id)).registration.state, 'South')
})

test('an election runs from first draft to certified result, with a tie on the way', async () => {
  const { admin, observer, clerks, at } = world, eid = world.eid = (await ok(admin, 'POST', '/manage/elections', { title: 'Test election', opens: T() + DAY, closes: T() + 2 * DAY })).id, M = p => `/manage/elections/${eid}${p}`
  await bad(422, /after it opens/, admin, 'POST', '/manage/elections', { title: 'Backwards', opens: T() + 9, closes: T() + 5 }); await bad(422, /two choices/, admin, 'POST', M('/contests'), { kind: 'choose', title: 'Mayor', max: 1, options: [{ label: 'One' }] }); await bad(422, /are the same/, admin, 'POST', M('/contests'), { kind: 'choose', title: 'Mayor', max: 1, options: [{ label: 'One' }, { label: 'one' }] })
  await ok(admin, 'POST', M('/contests'), { kind: 'choose', title: 'Chair', max: 1, options: ['Ann', 'Bob', 'Cat'].map(label => ({ label })) }); await ok(admin, 'POST', M('/contests'), { kind: 'measure', title: 'New park' }); const local = await ok(clerks.Pine, 'POST', M('/contests'), { kind: 'choose', title: 'Pine board', max: 2, options: ['Dee', 'Eve', 'Fay'].map(label => ({ label })) })
  await bad(403, /someone else/, clerks.Oak, 'POST', M(`/contests/${local.id}/delete`)); await bad(403, /someone else/, clerks.Oak, 'POST', M('/contests'), { replaces: local.id, kind: 'measure', title: 'Mine now' })
  await bad(404, null, null, 'GET', `/public/elections/${eid}`)   // drafts aren't public
  await bad(409, /isn’t ready/, admin, 'POST', M('/open')); await bad(503, /can’t be reached/, admin, 'POST', M('/order'), {})
  const d = await ok(admin, 'POST', M('/order'), { rehearse: true }), { draw, trusted } = await ok(null, 'GET', `/public/draws/${d.id}`); assert.equal(draw.status, 'done'); assert.equal(draw.rehearsal, true); assert.equal(draw.receipts.length, 2)
  for (const r of draw.receipts) assert.ok(FairDraw.check(r, trusted, r.lock).every(q => q.ok), 'the public receipt checks out')
  const m = await ok(admin, 'GET', M('')); assert.deepEqual(m.contests.find(c => c.title === 'Chair').options.map(o => o.label), draw.receipts.find(r => /Chair/.test(r.title)).winners.map(w => w.name), 'the ballot is in the drawn order')
  await bad(403, null, clerks.Pine, 'POST', M('/key'), Ballot.makeKey(eid)); await bad(422, /check out/, admin, 'POST', M('/key'), { ...Ballot.makeKey('another'), locked: 'x' })
  await holdKey(admin, eid); await bad(409, /already set/, admin, 'POST', M('/key'), { ...Ballot.makeKey(eid), locked: 'x' }); await holdKey(observer, eid); assert.equal((await ok(admin, 'GET', M(''))).status, 'ready')
  // Changing a question after the draw means its order has to be drawn again.
  await ok(clerks.Pine, 'POST', M('/contests'), { replaces: local.id, kind: 'choose', title: 'Pine board', max: 2, options: ['Dee', 'Eve', 'Fay', 'Gus'].map(label => ({ label })) }); assert.equal((await ok(admin, 'GET', M(''))).status, 'draft'); await ok(admin, 'POST', M('/order'), { rehearse: true }); assert.equal((await ok(admin, 'GET', M(''))).status, 'ready')

  const folk = world.folk = [world.ada]; await ok(world.ada.token, 'POST', '/voter/cancel'); { const a = await ok(world.ada.token, 'POST', '/office/card', world.ada.details); world.ada.card = a.card; assert.equal((await register(world.ada, world.north.id, { extra: ['age_band'], share: true })).http, 200) }
  for (let i = 1; i < 12; i++) { const v = await voter(`Person${i}`, { state_id: world.north.id, county_id: at[i < 6 ? 'Pine' : i < 11 ? 'Oak' : 'Elm'] }); assert.equal((await register(v, world.north.id)).http, 200); folk.push(v) }
  { const late = await ok(admin, 'POST', '/state/counties', { name: 'Late' }); assert.ok(!(await ok(admin, 'GET', M(''))).counties.some(c => c.id === late.id), 'a new county doesn’t join an election that’s ready') }
  await bad(409, /isn’t open/, folk[0].token, 'POST', `/voter/stamp/${eid}`, { hidden: '00'.repeat(48) }); await ok(admin, 'POST', M('/open')); await bad(409, /once voting has opened/, admin, 'POST', M('/contests'), { kind: 'measure', title: 'Late idea' })

  // Ann 5, Bob 5, Cat 1, one blank.
  const chair = ['Ann', 'Ann', 'Ann', 'Ann', 'Ann', 'Bob', 'Bob', 'Bob', 'Bob', 'Bob', 'Cat', null], want = { Dee: 0, Eve: 0, Fay: 0, Gus: 0 }
  for (const [i, v] of folk.entries()) {
    const two = [['Dee', 'Gus'], ['Dee'], [], ['Eve', 'Dee'], ['Fay', 'Gus'], ['Gus']][i] || []; two.forEach(n => want[n]++)
    const b = await ballot(v, eid, { Chair: chair[i] ? [chair[i]] : [], 'New park': [i % 3 ? 'Yes' : 'No'], 'Pine board': two }), r = await ok(null, 'POST', `/cast/${eid}`, b)
    assert.match(r.tracking, /^([0-9A-Z]{5}-){3}[0-9A-Z]{5}$/); assert.equal((await ok(null, 'GET', `/public/elections/${eid}/find?code=${r.tracking.toLowerCase()}`)).found, true)
    if (!i) {
      await bad(409, /already in the box/, null, 'POST', `/cast/${eid}`, b); await bad(409, /already collected/, v.token, 'POST', `/voter/stamp/${eid}`, { hidden: Ballot.hide(eid, Ballot.newSerial()).hidden })
      await bad(403, /genuine stamp/, null, 'POST', `/cast/${eid}`, { ...b, serial: Ballot.newSerial() }); await bad(403, /genuine stamp/, null, 'POST', `/cast/${eid}`, { ...b, county: at.Oak })
    }
    if (i === 1) { const x = structuredClone(b); const [k] = Object.keys(x.votes); x.serial = b.serial; x.votes[k].choices.reverse(); await bad(409, null, null, 'POST', `/cast/${eid}`, x) }
  }
  await bad(403, /not registered where/, world.southVoter.token, 'POST', `/voter/stamp/${eid}`, { hidden: Ballot.hide(eid, Ballot.newSerial()).hidden })
  await bad(409, /once voting is closed/, admin, 'POST', M('/halves'), { halves: {} }); await ok(admin, 'POST', M('/close'))
  const e = await ok(null, 'GET', `/public/elections/${eid}`); assert.deepEqual(e.groups.map(g => g.ballots).sort(), [6, 6], 'the county with one ballot is counted with a neighbour'); assert.equal(e.results, null)
  await bad(409, null, null, 'POST', `/cast/${eid}`, {}); await bad(422, /check out/, admin, 'POST', M('/halves'), { halves: {} })
  assert.equal((await useKey(admin, eid)).counted, false); assert.equal((await ok(null, 'GET', `/public/elections/${eid}`)).results, null, 'one key opens nothing'); assert.equal((await useKey(observer, eid)).counted, true)

  const res = (await ok(null, 'GET', `/public/elections/${eid}`)).results, votes = t => Object.fromEntries(res.find(c => c.title === t).options.map(o => [o.label, o.votes]))
  assert.deepEqual(votes('Chair'), Object.fromEntries(res[0].options.map(o => [o.label, { Ann: 5, Bob: 5, Cat: 1 }[o.label]]))); assert.deepEqual({ ...votes('Pine board') }, Object.fromEntries(res.find(c => c.title === 'Pine board').options.map(o => [o.label, want[o.label]]))); assert.deepEqual(votes('New park'), { Yes: 8, No: 4 })
  const tied = res.find(c => c.title === 'Chair'); assert.equal(tied.tie.options.length, 2); await bad(409, /Every tie/, clerks.Pine, 'POST', M('/certify')); await bad(503, null, admin, 'POST', M('/tie'), { contest: tied.id })
  const t = await ok(admin, 'POST', M('/tie'), { contest: tied.id, rehearse: true }), after = (await ok(null, 'GET', `/public/elections/${eid}`)).results.find(c => c.id === tied.id); assert.equal(after.won.length, 1); assert.equal(after.by_lot, t.id); assert.ok(tied.tie.options.includes(after.won[0]))
  await bad(409, null, admin, 'POST', M('/certify')); for (const c of Object.values(clerks)) await ok(c, 'POST', M('/certify')); await bad(409, null, clerks.Pine, 'POST', M('/certify')); await ok(admin, 'POST', M('/certify')); assert.equal((await ok(null, 'GET', `/public/elections/${eid}`)).status, 'certified')
})

test('anyone can check the count, and every kind of tampering shows', async () => {
  const get = async () => { const b = await ok(null, 'GET', `/public/elections/${world.eid}/board`); return b }, failed = b => Recount.check(b).filter(q => !q.ok).map(q => q.id), clean = await get()
  assert.deepEqual(failed(clean), []); const refit = b => { for (const x of b.ballots) { x.print = Ballot.fingerprint({ election: b.id, county: x.county, serial: x.serial, stamp: x.stamp, votes: x.votes }); x.tracking = Ballot.tracking(x.print) } b.seal = Ballot.boxSeal(b.ballots.map(x => x.print)); return b }, edit = f => { const b = structuredClone(clean); f(b); return b }
  assert.deepEqual(failed(edit(b => { b.results[0].options[0].votes++ })), ['totals'])
  assert.ok(failed(edit(b => { b.ballots.pop() })).includes('seal'))
  assert.ok(failed(edit(b => { [b.ballots[0].votes, b.ballots[1].votes] = [b.ballots[1].votes, b.ballots[0].votes] })).includes('prints'))
  assert.ok(failed(refit(edit(b => { const v = b.ballots[0].votes, k = Object.keys(v)[0]; v[k].choices.reverse() }))).includes('proofs'))
  assert.ok(failed(refit(edit(b => { b.ballots.push(structuredClone(b.ballots[0])) }))).includes('stamps'))
  assert.ok(failed(refit(edit(b => { b.ballots[0].serial = Ballot.newSerial() }))).includes('stamps'))
  assert.ok(failed(edit(b => { b.counties[0].stamps = 0; b.counties[1].stamps = 0 })).includes('extra'))
  assert.ok(failed(edit(b => { const h = b.holders[0].halves, k = Object.keys(h)[0]; h[k][0].d = h[k][1].d })).includes('keys'))
})

test('the voting system never holds who someone is, or how they voted', async () => {
  const everything = app.votes.all(`SELECT name FROM sqlite_master WHERE type = 'table'`).map(t => app.votes.all(`SELECT * FROM ${t.name}`)).flat().map(r => JSON.stringify(r)).join('\n')
  for (const secret of [PEOPLE.birth_date, 'Test Road', PEOPLE.moved_in, 'Ada Voter', 'Person3 Voter']) assert.ok(!everything.includes(secret), `the voting database holds “${secret}”`)
  // A stamp record and a ballot share nothing but the election and the county.
  const stamps = app.votes.all('SELECT * FROM stamps'), box = app.votes.all('SELECT * FROM ballots').map(b => JSON.stringify(b)).join(''); assert.equal(stamps.length, 12); for (const s of stamps) { assert.ok(!box.includes(s.hidden)); assert.ok(!box.includes(s.person)) }
  assert.deepEqual(Object.keys(stamps[0]).sort(), ['age_band', 'county_id', 'election_id', 'hidden', 'person']); assert.ok(!Object.keys(app.votes.get('SELECT * FROM ballots')).some(k => /at$|time|user/.test(k)))
  const roll = await ok(world.clerks.Pine, 'GET', '/roll'); assert.equal(roll.total, 7); assert.ok(!JSON.stringify(roll).match(/person|user_id|Voter/)); const st = await ok(world.admin, 'GET', '/stats'); assert.ok(st.bands.every(b => b.n === 0 || b.n === null), 'an age group of one is hidden')
})

test('each state and county is walled off from the others', async () => {
  const { southAdmin, southObserver, admin, clerks, eid, at } = world
  for (const t of [southAdmin, southObserver]) for (const [m, p] of [['GET', ''], ['GET', '/key'], ['POST', '/open'], ['POST', '/close'], ['POST', '/certify'], ['POST', '/halves'], ['POST', '/key'], ['POST', '/tie'], ['POST', '/delete'], ['POST', '/contests']]) { const r = await call(t, m, `/manage/elections/${eid}${p}`); assert.equal(r.http, 403, `${m} ${p} from another state gave ${r.http}`) }
  assert.equal((await ok(southAdmin, 'GET', '/manage/elections')).elections.length, 0); await bad(403, null, southAdmin, 'GET', `/roll?county=${at.Pine}`); assert.equal((await ok(southAdmin, 'GET', '/roll')).total, 1); assert.equal((await ok(southAdmin, 'GET', `/stats?state=${world.north.id}`)).places.length, 1); assert.equal((await ok(southAdmin, 'GET', `/state?state=${world.north.id}`)).state.name, 'South')
  assert.ok((await ok(southAdmin, 'GET', '/log')).entries.every(e => e.state_id === world.south.id)); assert.equal((await ok(clerks.Oak, 'GET', `/roll?county=${at.Pine}`)).rows.every(r => r.county === 'Oak'), true)
  const pineReg = (await ok(clerks.Pine, 'GET', '/roll')).rows[0]; await bad(403, null, clerks.Oak, 'POST', `/roll/${pineReg.id}/status`, { status: 'suspended', reason: 'because I can' }); const staff = (await ok(admin, 'GET', '/staff')).staff, watcher = staff.find(s => s.role === 'observer'); await bad(403, /someone else/, admin, 'POST', `/staff/${watcher.id}/password`); await bad(403, /someone else/, southAdmin, 'POST', `/staff/${staff[0].id}/access`, { disabled: true })
  assert.ok((await ok(clerks.Oak, 'GET', '/log')).entries.every(e => e.county_id === at.Oak || e.county_id === null)); assert.ok((await ok(clerks.Oak, 'GET', '/stats')).places.every(p => p.name === 'Oak'))
})

test('every request refuses people whose job doesn’t include it', async () => {
  const people = { platform: world.boss, state: world.admin, county: world.clerks.Pine, observer: world.observer, voter: world.ada.token }; let checked = 0
  for (const r of app.api.routes) {
    if (r.who === 'any' || r.who === 'nobody') continue; const path = '/' + r.parts.map(p => (p[0] === ':' ? 'nothing' : p)).join('/'), allowed = r.who === 'signed-in' ? Object.keys(people) : r.who === 'staff' ? ['platform', 'state', 'county', 'observer'] : [].concat(r.who)
    assert.equal((await call(null, r.method, path, {})).http, 401, `${r.method} ${path} let a stranger in`); assert.equal((await call('ab'.repeat(32), r.method, path, {})).http, 401)
    for (const [role, t] of Object.entries(people)) if (!allowed.includes(role)) { const x = await call(t, r.method, path, {}); assert.equal(x.http, 403, `${r.method} ${path} let a ${role} in (${x.http})`); checked++ }
  }
  assert.ok(checked > 80, `only ${checked} checks`)
})

test('holds, spot checks and pauses work', async () => {
  const { clerks, folk, boss, north, admin } = world, r = (await ok(clerks.Pine, 'GET', '/roll')).rows.find(x => x.status === 'active')
  await bad(422, /reason/, clerks.Pine, 'POST', `/roll/${r.id}/status`, { status: 'suspended', reason: '' }); await ok(clerks.Pine, 'POST', `/roll/${r.id}/status`, { status: 'suspended', reason: 'Address needs checking' })
  let held; for (const v of folk) { const x = (await ok(v.token, 'GET', '/voter')).registration; if (x?.number === r.number) held = v } assert.ok(held); await bad(403, /on hold/, held.token, 'POST', '/voter/cancel'); assert.match((await register(held, north.id)).error, /on hold/); await ok(clerks.Pine, 'POST', `/roll/${r.id}/status`, { status: 'active' }); assert.equal((await register(held, north.id)).http, 200)
  // The office cancels a card, and a check of the whole list finds it.
  app.office.db.run('UPDATE cards SET revoked_at = 1 WHERE card_id = ?', folk[7].card.envelope.credential_id); const n = (await ok(clerks.Oak, 'GET', '/roll?status=active')).total; await ok(clerks.Oak, 'POST', '/checks', { count: n, rehearse: true }); const c = (await ok(clerks.Oak, 'GET', '/checks')).checks[0]
  assert.equal(c.outcome.length, n); assert.equal(c.outcome.filter(x => !x.ok).length, 1); assert.equal((await ok(clerks.Oak, 'GET', '/roll?status=suspended')).total, 1); assert.match((await ok(folk[7].token, 'GET', '/voter')).registration.reason, /Spot check/)
  await ok(boss, 'POST', `/platform/states/${north.id}/status`, { status: 'paused' }); await bad(403, /paused/, folk[2].token, 'POST', '/voter/ask', { state_id: north.id }); await bad(403, /paused/, admin, 'POST', '/manage/elections', { title: 'While paused', opens: T(), closes: T() + 99 }); await ok(boss, 'POST', `/platform/states/${north.id}/status`, { status: 'active' })
})

test('a voter who moves is registered in the new place and closed in the old one', async () => {
  const v = world.folk[9], { card } = await ok(v.token, 'POST', '/office/card', { ...v.details, state_id: world.south.id, county_id: world.at.Reed, moved_in: ago(3) }); v.card = card
  assert.equal((await register(v, world.south.id)).registration.state, 'South'); assert.equal((await ok(world.admin, 'GET', '/roll?status=moved')).total, 1); assert.equal((await ok(world.southAdmin, 'GET', '/roll')).total, 2)
})

test('accounts: wrong passwords, taken access and temporary passwords', async () => {
  await bad(401, /don’t match/, null, 'POST', '/signin', { email: 'north@x.example', password: 'nope' }); await bad(401, /don’t match/, null, 'POST', '/signin', { email: 'nobody@x.example', password: 'nope' }); for (let i = 0; i < 8; i++) await call(null, 'POST', '/signin', { email: 'guess@x.example', password: String(i) }); await bad(429, /Too many/, null, 'POST', '/signin', { email: 'guess@x.example', password: 'x' })
  const oak = (await ok(world.admin, 'GET', '/staff')).staff.find(s => s.email === 'oak@x.example'); await ok(world.admin, 'POST', `/staff/${oak.id}/access`, { disabled: true }); await bad(401, null, world.clerks.Oak, 'GET', '/roll'); await ok(world.admin, 'POST', `/staff/${oak.id}/access`, { disabled: false }); const p = await ok(world.admin, 'POST', `/staff/${oak.id}/password`); await signIn(p.email, p.password)
  await bad(404, null, null, 'POST', '/signin/sample', { user: oak.id }); await bad(404, null, null, 'POST', '/practice', {})   // sample sign-in is off outside the demonstration
  const t = await signIn(p.email, p.password); await bad(403, /old password/, t, 'POST', '/password', { old: 'x', password: 'a new long one' }); await ok(t, 'POST', '/password', { old: p.password, password: 'a new long one' }); await ok(t, 'POST', '/signout'); await bad(401, null, t, 'GET', '/roll')
})

test('the record of who did what can’t be changed quietly', async () => {
  assert.equal(app.votes.checkLog().ok, true); const e = app.votes.get(`SELECT * FROM log WHERE action = 'Closed voting and sealed the ballot box'`); app.votes.run('UPDATE log SET detail = ? WHERE n = ?', 'Nothing happened', e.n); assert.deepEqual(app.votes.checkLog(), { ok: false, broken: e.n }); app.votes.run('UPDATE log SET detail = ? WHERE n = ?', e.detail, e.n); assert.equal(app.votes.checkLog().ok, true)
})

test('other websites and odd requests are turned away', async () => {
  const raw = (path, headers, method = 'GET', body) => new Promise((yes, no) => { const r = request({ host: '127.0.0.1', port: app.port, path, method, headers }, x => { let b = ''; x.on('data', d => (b += d)); x.on('end', () => yes({ status: x.statusCode, body: b, headers: x.headers })) }); r.on('error', no); r.end(body) }), J = { 'Content-Type': 'application/json' }
  assert.equal((await raw('/api/me', { Host: 'evil.example' })).status, 403); assert.equal((await raw('/api/signin', { ...J, Host: `localhost:${app.port}`, Origin: 'https://evil.example' }, 'POST', '{}')).status, 403); assert.equal((await raw('/api/signin', { 'Content-Type': 'text/plain', Host: 'localhost' }, 'POST', '{}')).status, 415); assert.equal((await raw('/api/signin', { ...J, Host: 'localhost' }, 'POST', '{nope')).status, 400); assert.equal((await raw('/api/signin', { ...J, Host: 'localhost' }, 'POST', '[]')).status, 400); assert.equal((await raw('/api/me', { Host: 'localhost' }, 'DELETE')).status, 405)
  for (const p of ['/../server.mjs', '/lib/db.mjs', '/lib/../server.mjs', '/%2e%2e/server.mjs', '/data/votes.db', '/lib/seed.mjs', '/..%2fserver.mjs', '/%E0%A4%A']) { const r = await raw(p, { Host: 'localhost' }); assert.ok([400, 404].includes(r.status), `${p} gave ${r.status}`) }
  const s = await raw('/lib/ballot.js', { Host: 'localhost' }); assert.equal(s.status, 200); assert.match(s.headers['content-security-policy'], /default-src 'self'/); const c = (await raw('/api/signin', { ...J, Host: 'localhost' }, 'POST', JSON.stringify({ email: app.first.email, password: app.first.password }))).headers['set-cookie'][0]; assert.match(c, /HttpOnly; SameSite=Strict/)
})
