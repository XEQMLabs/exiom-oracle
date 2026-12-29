// Every request the pages can make, and who is allowed to make it. Permissions are decided here, never in the browser.
import { randomBytes, randomInt } from 'node:crypto'
import { id, now, sha, hashPassword, rightPassword } from './db.mjs'
import { Refused, AGES, STAYS, BAND_NAMES } from './office.mjs'
import { FEWEST } from './elections.mjs'

const fail = (status, message, extra) => { throw Object.assign(new Refused(status, message), extra) }
const DAY = 86400, HOURS12 = 43200
export const COLORS = { green: 'Green', plum: 'Plum', blue: 'Blue', teal: 'Teal', brick: 'Brick', violet: 'Violet' }
const REASONS = { borrowed: 'Someone else’s card', altered: 'Changed or damaged card', unknown: 'Card not from an identity office', revoked: 'Cancelled card', expired: 'Expired card', reused: 'Card shown twice', place: 'Lives in another state', age: 'Too young', citizen: 'Not a citizen', stay: 'Moved in too recently', twice: 'Already registered' }

export function makeApi({ votes: db, office, engine, demo, passphrases = {}, address = '' }) {
  const E = engine, routes = []
  const on = (method, path, who, run) => routes.push({ method, parts: path.split('/').filter(Boolean), who, run })

  // ---------------------------------------------------------- small helpers
  const text = (v, what, min, max) => { const s = typeof v === 'string' ? v.normalize('NFC').replace(/[ \t]+/g, ' ').trim() : ''; if (s.length < min) fail(422, `${what} is missing${min > 1 && s ? ' or too short' : ''}.`); if (s.length > max) fail(422, `${what} is too long. Keep it under ${max} characters.`); return s }
  const mail = v => { const s = text(v, 'The email address', 3, 120).toLowerCase(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) fail(422, 'That email address isn’t complete.'); return s }
  const pass = v => { if (typeof v !== 'string' || v.length < 10) fail(422, 'Use a password of at least 10 characters.'); if (v.length > 200) fail(422, 'That password is too long.'); return v }
  const state = sid => db.get('SELECT * FROM states WHERE id = ?', String(sid)) || fail(404, 'There’s no such state.')
  const county = cid => db.get('SELECT * FROM counties WHERE id = ?', String(cid)) || fail(404, 'There’s no such county.')
  const countyList = sid => db.all('SELECT id, name FROM counties WHERE state_id = ? ORDER BY name', sid)
  const showState = s => ({ id: s.id, name: s.name, motto: s.motto, color: s.color, status: s.status, rules: JSON.parse(s.rules), counties: countyList(s.id) })
  /** Hides groups too small to be anonymous. If only one is small, the next smallest goes too, or it could be worked out from the total. */
  function guard(groups, k) { const small = groups.filter(g => g[k] && g[k] < FEWEST); if (small.length === 1) { const next = groups.filter(g => g[k] >= FEWEST).sort((a, b) => a[k] - b[k])[0]; if (next) small.push(next) } return groups.map(g => (small.includes(g) ? { ...g, [k]: null } : g)) }
  const count = (sql, ...a) => db.get(sql, ...a).n
  const tries = new Map()
  /** At most `most` tries in `secs` seconds. Kept in memory only. */
  function limit(key, most, secs, message) { const t = now(), list = (tries.get(key) || []).filter(x => x > t - secs); if (list.length >= most) fail(429, message); list.push(t); tries.set(key, list); if (tries.size > 5000) for (const [k, v] of tries) if (v.at(-1) < t - 3600) tries.delete(k) }

  // ---------------------------------------------------------- who may do what
  const staff = u => u && u.role !== 'voter'
  /** May this person see this part of the system at all? A state's staff only ever see their own state. */
  function inScope(u, stateId, countyId) { if (u.role === 'platform') return true; if (u.state_id !== stateId) return false; return u.role !== 'county' || !countyId || u.county_id === countyId }
  const mustSee = (u, s, c) => { if (!inScope(u, s, c)) fail(403, 'That belongs to a different state or county.') }
  const running = sid => { if (state(sid).status === 'paused') fail(403, 'This state is paused. A platform administrator has to start it again first.') }
  const runs = (u, e) => (e.county_id ? u.role === 'county' && u.county_id === e.county_id : u.role === 'state' && u.state_id === e.state_id)
  const mustRun = (u, e) => { if (runs(u, e) && state(e.state_id).status === 'practice') fail(403, 'The practice room can’t be changed.'); if (!runs(u, e)) fail(403, e.county_id ? 'Only this county’s clerk runs this election.' : 'Only this state’s administrator runs this election.') }

  // ---------------------------------------------------------- signing in
  function session(user) { const token = randomBytes(32).toString('hex'); db.run('DELETE FROM sessions WHERE expires < ?', now()); db.run('INSERT INTO sessions VALUES (?,?,?)', sha(token), user.id, now() + HOURS12); return token }
  function whose(token) { if (!token) return null; return db.get('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires > ? AND u.disabled = 0', sha(token), now()) || null }
  const showMe = u => u && { id: u.id, name: u.name, email: u.email, role: u.role, state_id: u.state_id, county_id: u.county_id, state: u.state_id ? state(u.state_id).name : null, county: u.county_id ? county(u.county_id).name : null, color: u.state_id ? state(u.state_id).color : null, sample: !!u.sample }
  const oracle = () => ({ live: Oracle.state.live, round: FairDraw.roundOf(Oracle.state.last), signed_at: Oracle.state.last.timestamp, signers: Oracle.state.last.signers.length, members: Oracle.list().length, needed: Oracle.state.trusted.threshold, next: Oracle.next() })

  on('GET', '/me', 'any', ({ user }) => ({ me: showMe(user), demo, exiom: office.live, address, oracle: oracle(), now: now(), choices: { ages: AGES, stays: STAYS, colors: COLORS, bands: BAND_NAMES, fewest: FEWEST } }))
  on('POST', '/signin', 'any', ({ body, ip }) => {
    const email = mail(body.email); limit(`in:${email}`, 8, 600, 'Too many tries. Wait ten minutes and try again.'); limit(`in:${ip}`, 40, 600, 'Too many tries. Wait ten minutes and try again.')
    const u = db.get('SELECT * FROM users WHERE email = ?', email), ok = rightPassword(String(body.password || ''), u?.pass || BLANK)
    if (!u || !ok || u.disabled) fail(401, 'That email and password don’t match an account.')
    return { me: showMe(u), session: session(u) }
  })
  const BLANK = hashPassword(randomBytes(12).toString('hex'))
  on('POST', '/signin/sample', 'any', ({ body }) => { if (!demo) fail(404, 'Not found'); const u = db.get('SELECT * FROM users WHERE id = ? AND sample = 1 AND disabled = 0', String(body.user)) || fail(404, 'That sample person is gone.'); return { me: showMe(u), session: session(u) } })
  on('POST', '/signup', 'any', ({ body, ip }) => {
    limit(`up:${ip}`, 20, 3600, 'Too many new accounts from here. Try again in an hour.')
    const email = mail(body.email), name = text(body.name, 'Your name', 1, 60), p = pass(body.password)
    if (db.get('SELECT 1 FROM users WHERE email = ?', email)) fail(409, 'There’s already an account with that email address.')
    const u = { id: id('user') }; db.run('INSERT INTO users VALUES (?,?,?,?,NULL,NULL,?,0,0,?)', u.id, email, name, 'voter', hashPassword(p), now())
    return { me: showMe(db.get('SELECT * FROM users WHERE id = ?', u.id)), session: session(u) }
  })
  on('POST', '/signout', 'any', ({ token }) => { if (token) db.run('DELETE FROM sessions WHERE token = ?', sha(token)); return { ok: true, session: '' } })
  on('POST', '/password', 'signed-in', ({ user, body, token }) => {
    limit(`pw:${user.id}`, 8, 600, 'Too many tries. Wait ten minutes and try again.')
    if (!rightPassword(String(body.old || ''), user.pass)) fail(403, 'The old password isn’t right.')
    db.run('UPDATE users SET pass = ? WHERE id = ?', hashPassword(pass(body.password)), user.id); db.run('DELETE FROM sessions WHERE user_id = ? AND token <> ?', user.id, sha(token)); return { ok: true }
  })

  // ---------------------------------------------------------- what anyone can see
  const places = e => E.counties(e).map(c => ({ id: c.id, name: c.name }))
  function brief(e) {
    const s = state(e.state_id), n = E.boxCounts(e.id)
    return { id: e.id, title: e.title, status: e.status, opens: e.opens, closes: e.closes, state_id: e.state_id, state: s.name, color: s.color, county_id: e.county_id, county: e.county_id ? county(e.county_id).name : null, ballots: Object.values(n).reduce((a, b) => a + b, 0), contests: count('SELECT COUNT(*) AS n FROM contests WHERE election_id = ?', e.id), counted_at: e.counted_at, certified_at: e.certified_at }
  }
  function turnout(e) {
    const n = E.boxCounts(e.id), rolls = e.rolls ? JSON.parse(e.rolls) : E.roll(e), given = Object.fromEntries(db.all('SELECT county_id, COUNT(*) AS n FROM stamps WHERE election_id = ? GROUP BY county_id', e.id).map(r => [r.county_id, r.n]))
    const bands = db.all('SELECT age_band, COUNT(*) AS n FROM stamps WHERE election_id = ? GROUP BY age_band', e.id)
    return {
      counties: places(e).map(c => ({ ...c, registered: rolls[c.id] || 0, collected: given[c.id] || 0, ballots: n[c.id] || 0 })),
      hours: db.all('SELECT hour, SUM(ballots) AS ballots FROM hours WHERE election_id = ? GROUP BY hour ORDER BY hour', e.id),
      // Age groups are only shown when they're big enough that they can't point to anyone.
      bands: guard(BAND_NAMES.map(b => ({ name: b, ballots: bands.find(x => x.age_band === b)?.n || 0 })), 'ballots'), unshared: bands.find(x => x.age_band === null)?.n || 0
    }
  }
  function full(e) {
    const certs = db.all('SELECT county_id, at FROM certifications WHERE election_id = ?', e.id)
    return { ...brief(e), counties: places(e), contests: E.contests(e.id), turnout: turnout(e), results: E.results(e), seal: e.seal, groups: e.groups ? JSON.parse(e.groups) : null, opened_at: e.opened_at, closed_at: e.closed_at, holders: db.all('SELECT u.name, u.role, h.halves IS NOT NULL AS done FROM holders h JOIN users u ON u.id = h.user_id WHERE h.election_id = ?', e.id).map(h => ({ ...h, done: !!h.done })), certified: certs, draws: E.drawsFor(e.id).filter(d => d.purpose !== 'check').map(E.publicDraw) }
  }
  const openStates = () => db.all(`SELECT * FROM states WHERE status <> 'practice' ORDER BY name`)
  const publicElections = (where, ...a) => db.all(`SELECT id FROM elections WHERE status NOT IN ('draft') ${where} ORDER BY closes DESC`, ...a).map(r => E.election(r.id))
  const seen = eid => { const e = E.election(eid); if (e.status === 'draft') fail(404, 'There’s no such election.'); return e }

  on('GET', '/public/home', 'any', () => ({
    states: openStates().map(s => ({ ...showState(s), registered: count(`SELECT COUNT(*) AS n FROM registrations WHERE state_id = ? AND status = 'active'`, s.id), elections: publicElections('AND state_id = ?', s.id).map(brief) })),
    people: demo ? db.all('SELECT u.id, u.name, u.role, u.state_id, u.county_id, c.name AS county FROM users u LEFT JOIN counties c ON c.id = u.county_id WHERE sample = 1 AND disabled = 0 ORDER BY u.created_at, u.rowid').map(p => ({ ...p, note: SAMPLES.get(p.id) || '' })) : []
  }))
  const SAMPLES = new Map(JSON.parse(db.setting('samples') || '[]'))
  on('GET', '/public/states/:id', 'any', ({ at }) => { const s = state(at.id); return { state: showState(s), elections: publicElections('AND state_id = ?', s.id).map(brief), roll: Object.fromEntries(db.all(`SELECT county_id, COUNT(*) AS n FROM registrations WHERE state_id = ? AND status = 'active' GROUP BY county_id`, s.id).map(r => [r.county_id, r.n])) } })
  on('GET', '/public/elections/:id', 'any', ({ at }) => full(seen(at.id)))
  on('GET', '/public/elections/:id/board', 'any', ({ at, query }) => E.board(seen(at.id), query.has('keys')))
  on('GET', '/public/elections/:id/box', 'any', ({ at, query }) => {
    const e = seen(at.id), size = 60, page = Math.max(0, Math.min(1e6, Number(query.get('page')) | 0)), total = count('SELECT COUNT(*) AS n FROM ballots WHERE election_id = ?', e.id)
    return { total, page, pages: Math.max(1, Math.ceil(total / size)), ballots: db.all('SELECT tracking, county_id FROM ballots WHERE election_id = ? ORDER BY print LIMIT ? OFFSET ?', e.id, size, page * size) }
  })
  on('GET', '/public/elections/:id/find', 'any', ({ at, query }) => {
    const e = seen(at.id), want = String(query.get('code') || '').toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/[^0-9A-Z]/g, '')
    if (want.length !== 20) fail(422, 'A tracking code has 20 letters and numbers.')
    const b = db.get('SELECT * FROM ballots WHERE election_id = ? AND tracking = ?', e.id, want.match(/.{5}/g).join('-'))
    return { found: !!b, tracking: b?.tracking, county: b && county(b.county_id).name, print: b?.print, status: e.status, votes: b ? JSON.parse(b.votes) : null }
  })
  on('GET', '/public/draws/:id', 'any', ({ at }) => { const d = db.get('SELECT * FROM draws WHERE id = ?', at.id) || fail(404, 'There’s no such draw.'); return { draw: { ...E.publicDraw(d), state: state(d.state_id).name, color: state(d.state_id).color, county: d.county_id ? county(d.county_id).name : null }, trusted: Oracle.state.trusted } })

  // Ballots come in with no name attached. The server doesn't look at who is signed in, and keeps no address.
  on('POST', '/cast/:id', 'nobody', ({ at, body, ip }) => { limit(`cast:${ip}`, 60, 60, 'Too many ballots at once. Wait a minute.'); return E.cast(E.election(at.id), body) })

  // ---------------------------------------------------------- the identity office. A separate organisation with its own records.
  on('GET', '/office/me', 'voter', ({ user }) => ({ home: office.home(user.id) || null, live: office.live }))
  on('POST', '/office/card', 'voter', async ({ user, body }) => {
    limit(`card:${user.id}`, 12, 600, 'Too many cards at once. Wait ten minutes.')
    const s = state(body.state_id), c = county(body.county_id); if (c.state_id !== s.id) fail(422, 'That county is in a different state.')
    return { card: await office.issue(user.id, String(body.subject || ''), { full_name: body.full_name, birth_date: String(body.birth_date || ''), street: body.street, moved_in: String(body.moved_in || ''), citizen: body.citizen === true, state_id: s.id, county_id: c.id }, { state: s.name, county: c.name }) }
  })

  // ---------------------------------------------------------- voters
  const mine = u => db.get(`SELECT * FROM registrations WHERE user_id = ? AND status IN ('active','suspended')`, u.id)
  const showMine = r => r && { number: r.number, state_id: r.state_id, state: state(r.state_id).name, county_id: r.county_id, county: county(r.county_id).name, status: r.status, reason: r.reason, expires: r.expires, proven: JSON.parse(r.proven), age_band: r.age_band, created_at: r.created_at }
  const facts = rules => ['state', 'county', 'person', ...(rules.citizen ? ['citizen'] : []), `age_over_${rules.age}`, ...(rules.stay ? [`resident_${rules.stay}_days`] : [])]
  on('GET', '/voter', 'voter', ({ user }) => {
    const r = mine(user), had = r ? new Set(db.all('SELECT election_id FROM stamps WHERE person = ?', r.person).map(x => x.election_id)) : new Set()
    return { registration: showMine(r), elections: r ? publicElections('AND state_id = ? AND (county_id IS NULL OR county_id = ?)', r.state_id, r.county_id).map(e => ({ ...brief(e), collected: had.has(e.id) })) : [] }
  })
  on('POST', '/voter/ask', 'voter', ({ user, body }) => {
    const s = state(body.state_id); running(s.id); const nonce = randomBytes(16).toString('hex'), rules = JSON.parse(s.rules)
    db.run('DELETE FROM nonces WHERE expires < ?', now()); db.run('INSERT INTO nonces VALUES (?,?,?,?)', nonce, user.id, s.id, now() + 600)
    return { nonce, verifier: `vote:${s.id}`, purpose: 'register-to-vote', facts: facts(rules), optional: ['age_band'], rules, state: s.name }
  })
  on('POST', '/voter/register', 'voter', async ({ user, body }) => {
    limit(`reg:${user.id}`, 30, 600, 'Too many tries. Wait ten minutes.')
    const p = body.presentation; if (!Card.wellFormed(p)) fail(422, 'The card is missing or damaged.')
    const n = db.get('SELECT * FROM nonces WHERE nonce = ?', p.binding.nonce), sid = n?.state_id || String(p.binding.verifier).replace(/^vote:/, ''), s = state(sid), rules = JSON.parse(s.rules); running(sid)
    const refuse = (code, message) => { db.run('INSERT INTO refusals VALUES (?,?,?,?)', id('no'), sid, code, now()); fail(403, message, { code }) }
    // One showing, one use: the number is crossed off before anything else is checked.
    if (!n || n.user_id !== user.id || n.expires < now()) refuse('reused', 'This showing of the card was already used, or is too old. Show the card again.')
    db.run('DELETE FROM nonces WHERE nonce = ?', n.nonce)
    if (p.binding.verifier !== `vote:${sid}` || p.binding.purpose !== 'register-to-vote' || !(Math.abs(Date.now() - new Date(p.binding.presented_at)) < 600e3)) refuse('reused', 'The card was shown for a different purpose.')
    if (!Card.heldBy(p, body.holder_signature)) refuse('borrowed', 'This card was made for a different wallet, so it isn’t yours to show.')
    const c = await office.check(p); if (!c.ok) refuse(c.code, c.reason)
    const f = c.facts, missing = facts(rules).filter(k => !(k in f)); if (missing.length) fail(422, `The card needs to show ${missing.join(', ')}.`)
    const extra = Object.keys(f).filter(k => ![...facts(rules), 'age_band'].includes(k)); if (extra.length) fail(422, `Don’t share ${extra.join(', ')}. The voting system doesn’t need it.`)
    if (f.state !== s.name) refuse('place', `The card says you live in ${f.state}, so you can’t register in ${s.name}.`)
    const home = db.get('SELECT * FROM counties WHERE state_id = ? AND name = ?', sid, f.county) || refuse('place', `${f.county} isn’t a county in ${s.name}.`)
    if (rules.citizen && f.citizen !== true) refuse('citizen', `You have to be a citizen to vote in ${s.name}.`)
    if (f[`age_over_${rules.age}`] !== true) refuse('age', `You have to be ${rules.age} or older to vote in ${s.name}.`)
    if (rules.stay && f[`resident_${rules.stay}_days`] !== true) refuse('stay', `You have to live in ${s.name} for ${rules.stay} days before you can vote here.`)
    if (!/^[0-9a-f]{32}$/.test(String(f.person))) fail(422, 'The card’s person number is damaged.')
    const other = db.get(`SELECT * FROM registrations WHERE person = ? AND status IN ('active','suspended')`, f.person)
    if (other && other.user_id !== user.id) refuse('twice', 'This person is already registered to vote with another account.')
    const old = mine(user); if (old && old.person !== f.person) refuse('twice', 'This account already belongs to a different person.')
    if (old?.status === 'suspended' && !/^Spot check/.test(old.reason)) fail(403, `Your registration is on hold. ${old.reason}`)
    const proven = JSON.stringify(Object.fromEntries(facts(rules).filter(k => k !== 'person').map(k => [k, f[k]]))), band = body.share_age === true && BAND_NAMES.includes(f.age_band) ? f.age_band : null
    db.tx(() => {
      if (old && old.state_id === sid && old.county_id === home.id) {
        db.run(`UPDATE registrations SET card_id = ?, proven = ?, age_band = ?, status = 'active', reason = '', expires = ? WHERE id = ?`, p.credential.envelope.credential_id, proven, band, c.expires, old.id); db.log(null, 'Renewed a registration', old.number, { state_id: sid, county_id: home.id }); return
      }
      if (old) { db.run(`UPDATE registrations SET status = 'moved', reason = ?, user_id = NULL WHERE id = ?`, `Moved to ${home.name}, ${s.name}`, old.id); db.log(null, 'Closed a registration because the voter moved', old.number, old) }
      const number = E.number(); db.run('INSERT INTO registrations VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)', id('reg'), number, user.id, sid, home.id, f.person, p.credential.envelope.credential_id, proven, band, 'active', '', c.expires, now()); db.log(null, 'Registered a voter', number, { state_id: sid, county_id: home.id })
    })
    return { registration: showMine(mine(user)) }
  })
  on('POST', '/voter/stamp/:id', 'voter', ({ user, at, body }) => { const e = E.election(at.id); return { ...E.stamp(e, user, body.hidden), public_key: e.public_key } })
  on('POST', '/voter/cancel', 'voter', ({ user }) => { const r = mine(user) || fail(404, 'You aren’t registered.'); if (r.status === 'suspended') fail(403, 'Your registration is on hold, so it can’t be cancelled here. Talk to your county clerk.'); db.run(`UPDATE registrations SET status = 'cancelled', reason = 'Cancelled by the voter', user_id = NULL WHERE id = ?`, r.id); db.log(null, 'Cancelled a registration at the voter’s request', r.number, r); return { ok: true } })

  // ---------------------------------------------------------- the platform
  function rules(r) { const age = Number(r?.age), stay = Number(r?.stay); if (!AGES.includes(age)) fail(422, 'Choose one of the listed voting ages.'); if (!STAYS.includes(stay)) fail(422, 'Choose one of the listed lengths of stay.'); return { age, stay, citizen: r.citizen === true } }
  on('GET', '/platform', 'platform', () => ({
    states: openStates().map(s => ({ ...showState(s), registered: count(`SELECT COUNT(*) AS n FROM registrations WHERE state_id = ? AND status = 'active'`, s.id), elections: db.all('SELECT id FROM elections WHERE state_id = ?', s.id).map(e => brief(E.election(e.id))), staff: people('u.state_id = ?', s.id) })),
    admins: people(`u.role = 'platform'`), log: db.checkLog(), oracle: oracle(), exiom: office.live
  }))
  on('POST', '/platform/states', 'platform', ({ user, body }) => {
    const name = text(body.name, 'The state’s name', 2, 40), color = Object.hasOwn(COLORS, body.color) ? body.color : fail(422, 'Choose a colour.'), r = rules(body.rules)
    if (db.get('SELECT 1 FROM states WHERE name = ? COLLATE NOCASE', name)) fail(409, 'There’s already a state with that name.')
    const names = [...new Set((Array.isArray(body.counties) ? body.counties : []).map(c => text(c, 'The county’s name', 2, 40)))]; if (!names.length) fail(422, 'Add at least one county.'); if (names.length > 60) fail(422, 'That’s more than 60 counties.')
    const sid = id('state'); db.tx(() => { db.run('INSERT INTO states VALUES (?,?,?,?,?,?,?)', sid, name, text(body.motto ?? '', 'The motto', 0, 80), color, JSON.stringify(r), 'active', now()); for (const c of names) db.run('INSERT INTO counties VALUES (?,?,?,?)', id('county'), sid, c, now()); db.log(user, 'Added a state', `${name}, with ${names.length} ${names.length === 1 ? 'county' : 'counties'}`, { state_id: sid }) })
    return { state: showState(state(sid)) }
  })
  on('POST', '/platform/states/:id/status', 'platform', ({ user, at, body }) => { const s = state(at.id), to = body.status === 'paused' ? 'paused' : 'active'; if (s.status === 'practice') fail(404, 'There’s no such state.'); db.run('UPDATE states SET status = ? WHERE id = ?', to, s.id); db.log(user, to === 'paused' ? 'Paused a state' : 'Started a state again', s.name, { state_id: s.id }); return { ok: true } })

  // ---------------------------------------------------------- staff
  const people = (where, ...a) => db.all(`SELECT u.id, u.name, u.email, u.role, u.state_id, u.county_id, u.disabled, c.name AS county FROM users u LEFT JOIN counties c ON c.id = u.county_id WHERE u.role <> 'voter' AND ${where} ORDER BY instr('platform state county observer', u.role), c.name, u.name`, ...a).map(p => ({ ...p, disabled: !!p.disabled }))
  /** State administrators appoint their own clerks. Observers come from the platform, so a state can't pick who holds the second key. */
  const appoints = (u, role, sid) => (u.role === 'platform' && ['platform', 'state', 'observer'].includes(role)) || (u.role === 'state' && ['state', 'county'].includes(role) && u.state_id === sid)
  const temporary = () => Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => 'abcdefghjkmnpqrstuvwxyz23456789'[randomInt(31)]).join('')).join('-')
  on('GET', '/staff', ['platform', 'state'], ({ user }) => ({ staff: user.role === 'platform' ? people(`(u.state_id IS NULL OR u.state_id NOT IN (SELECT id FROM states WHERE status = 'practice'))`) : people('u.state_id = ?', user.state_id) }))
  on('POST', '/staff', ['platform', 'state'], ({ user, body }) => {
    const role = String(body.role), sid = role === 'platform' ? null : user.role === 'state' ? user.state_id : state(body.state_id).id; if (!appoints(user, role, sid)) fail(403, 'You can’t appoint someone to that job.')
    const cid = role === 'county' ? county(body.county_id).id : null; if (cid && county(cid).state_id !== sid) fail(422, 'That county is in a different state.')
    const email = mail(body.email), name = text(body.name, 'The person’s name', 2, 60); if (db.get('SELECT 1 FROM users WHERE email = ?', email)) fail(409, 'There’s already an account with that email address.')
    const p = temporary(), uid = id('user'); db.run('INSERT INTO users VALUES (?,?,?,?,?,?,?,0,0,?)', uid, email, name, role, sid, cid, hashPassword(p), now()); db.log(user, 'Appointed someone', `${name}, ${({ platform: 'platform administrator', state: 'state administrator', county: 'county clerk', observer: 'observer' })[role]}${cid ? ` for ${county(cid).name}` : sid ? ` for ${state(sid).name}` : ''}`, { state_id: sid, county_id: cid })
    return { id: uid, email, password: p }
  })
  const member = (user, uid) => { const u = db.get(`SELECT * FROM users WHERE id = ? AND role <> 'voter'`, uid) || fail(404, 'There’s no such person.'); if (!appoints(user, u.role, u.state_id)) fail(403, 'That person works for someone else.'); if (u.id === user.id) fail(409, 'You can’t do that to your own account.'); return u }
  on('POST', '/staff/:id/access', ['platform', 'state'], ({ user, at, body }) => { const u = member(user, at.id), off = body.disabled === true; db.run('UPDATE users SET disabled = ? WHERE id = ?', off ? 1 : 0, u.id); if (off) db.run('DELETE FROM sessions WHERE user_id = ?', u.id); db.log(user, off ? 'Took away someone’s access' : 'Gave someone their access back', u.name, u); return { ok: true } })
  on('POST', '/staff/:id/password', ['platform', 'state'], ({ user, at }) => { const u = member(user, at.id), p = temporary(); db.run('UPDATE users SET pass = ? WHERE id = ?', hashPassword(p), u.id); db.run('DELETE FROM sessions WHERE user_id = ?', u.id); db.log(user, 'Gave someone a new temporary password', u.name, u); return { email: u.email, password: p } })

  // ---------------------------------------------------------- one state
  on('GET', '/state', 'staff', ({ user, query }) => { const sid = user.state_id || query.get('state'); mustSee(user, sid); const s = state(sid); return { state: showState(s), staff: user.role === 'state' || user.role === 'platform' ? people('u.state_id = ?', sid) : [] } })
  on('POST', '/state/rules', 'state', ({ user, body }) => {
    running(user.state_id); const r = rules(body), s = state(user.state_id); if (db.get(`SELECT 1 FROM elections WHERE state_id = ? AND status = 'open'`, s.id)) fail(409, 'The rules can’t change while voting is open.')
    db.run('UPDATE states SET rules = ? WHERE id = ?', JSON.stringify(r), s.id); db.log(user, 'Changed who can vote', `Age ${r.age}. ${r.stay ? `${r.stay} days in the state` : 'No minimum stay'}. ${r.citizen ? 'Citizens only' : 'Citizenship not needed'}.`); return { rules: r }
  })
  on('POST', '/state/counties', 'state', ({ user, body }) => { running(user.state_id); const name = text(body.name, 'The county’s name', 2, 40); if (db.get('SELECT 1 FROM counties WHERE state_id = ? AND name = ? COLLATE NOCASE', user.state_id, name)) fail(409, 'There’s already a county with that name.'); const cid = id('county'); db.run('INSERT INTO counties VALUES (?,?,?,?)', cid, user.state_id, name, now()); db.log(user, 'Added a county', name, { state_id: user.state_id, county_id: cid }); return { id: cid, name } })

  // ---------------------------------------------------------- the voter list. No names, birthdays or addresses, because the voting system never had them.
  on('GET', '/roll', ['state', 'county', 'observer'], ({ user, query }) => {
    const cid = user.role === 'county' ? user.county_id : query.get('county') || null; if (cid) { const c = county(cid); mustSee(user, c.state_id, c.id) }
    const st = ['active', 'suspended', 'cancelled', 'moved'].includes(query.get('status')) ? query.get('status') : null, q = String(query.get('q') || '').replace(/[^0-9]/g, '').slice(0, 7), size = 40, page = Math.max(0, Number(query.get('page')) | 0)
    const where = `WHERE r.state_id = ? AND (? IS NULL OR r.county_id = ?) AND (? IS NULL OR r.status = ?) AND r.number LIKE ?`, args = [user.state_id, cid, cid, st, st, `%${q}%`], total = count(`SELECT COUNT(*) AS n FROM registrations r ${where}`, ...args)
    return { total, page, pages: Math.max(1, Math.ceil(total / size)), rows: db.all(`SELECT r.id, r.number, r.county_id, c.name AS county, r.status, r.reason, r.expires, r.created_at, r.proven FROM registrations r JOIN counties c ON c.id = r.county_id ${where} ORDER BY r.created_at DESC, r.number LIMIT ? OFFSET ?`, ...args, size, page * size).map(r => ({ ...r, proven: JSON.parse(r.proven) })) }
  })
  on('POST', '/roll/:id/status', 'county', ({ user, at, body }) => {
    running(user.state_id); const r = db.get('SELECT * FROM registrations WHERE id = ?', at.id) || fail(404, 'There’s no such registration.'); mustSee(user, r.state_id, r.county_id); if (!['active', 'suspended'].includes(r.status)) fail(409, 'That registration is closed.')
    const hold = body.status === 'suspended', why = hold ? text(body.reason, 'The reason', 5, 160) : ''; db.run('UPDATE registrations SET status = ?, reason = ? WHERE id = ?', hold ? 'suspended' : 'active', why, r.id); db.log(user, hold ? 'Put a registration on hold' : 'Took a registration off hold', `${r.number}${why ? `. ${why}` : ''}`); return { ok: true }
  })
  on('GET', '/checks', ['state', 'county', 'observer'], ({ user }) => ({ checks: db.all(`SELECT * FROM draws WHERE purpose = 'check' AND state_id = ? AND (? IS NULL OR county_id = ?) ORDER BY created_at DESC LIMIT 40`, user.state_id, user.county_id, user.county_id).map(d => ({ ...E.publicDraw(d), county: county(d.county_id).name })) }))
  on('POST', '/checks', 'county', ({ user, body }) => {
    running(user.state_id); const list = db.all(`SELECT id, number FROM registrations WHERE county_id = ? AND status = 'active' ORDER BY number`, user.county_id), pick = Number(body.count); if (list.length < 2) fail(409, 'There aren’t enough registrations to choose from.')
    if (!Number.isInteger(pick) || pick < 1 || pick > Math.min(100, list.length)) fail(422, `Choose between 1 and ${Math.min(100, list.length)} registrations.`); if (list.length > FairDraw.MAX.entries) fail(422, 'This demonstration can draw from up to 1,000 registrations.')
    if (db.get(`SELECT 1 FROM draws WHERE purpose = 'check' AND county_id = ? AND status = 'waiting'`, user.county_id)) fail(409, 'A spot check is already waiting for its number.')
    const c = county(user.county_id); return { id: E.startDraw(user, { purpose: 'check', scope: c0(c), lists: [{ key: c.id, title: `Spot check of the ${c.name} voter list`, pick, entries: list.map(r => r.number), refs: list.map(r => r.id) }], last: body.rehearse === true }) }
  })
  const c0 = c => ({ state_id: c.state_id, county_id: c.id })

  // ---------------------------------------------------------- running elections
  const manage = (user, eid) => { const e = E.election(eid); mustSee(user, e.state_id, e.county_id); return e }
  const visible = user => db.all(`SELECT id FROM elections WHERE (? IS NULL OR state_id = ?) AND (? IS NULL OR county_id IS NULL OR county_id = ?) AND state_id NOT IN (SELECT id FROM states WHERE status = 'practice') ORDER BY closes DESC`, user.state_id, user.state_id, user.county_id, user.county_id).map(r => E.election(r.id))
  on('GET', '/manage/elections', 'staff', ({ user }) => ({ elections: visible(user).map(e => ({ ...brief(e), mine: runs(user, e), ...work(user, e) })) }))
  /** What this person can do next in this election. */
  function work(user, e) {
    const t = E.todo(e.id), held = db.all('SELECT h.user_id, h.halves IS NOT NULL AS done, u.name, u.role FROM holders h JOIN users u ON u.id = h.user_id WHERE h.election_id = ?', e.id), role = E.holderRole(e, user), me = held.find(h => h.user_id === user.id), certs = db.all('SELECT county_id FROM certifications WHERE election_id = ?', e.id).map(c => c.county_id)
    const ties = ['counted', 'certified'].includes(e.status) ? E.results(e).filter(c => c.tie) : [], left = e.status === 'counted' ? E.counties(e).filter(c => !certs.includes(c.id)) : []
    return { todo: t, key: { mine: !!me, done: !!me?.done, can: e.status === 'draft' && !!role && !held.some(h => (h.role === 'observer') === (role === 'observer')), held: held.map(h => ({ name: h.name, role: h.role, done: !!h.done })) }, can: { edit: ['draft', 'ready'].includes(e.status) && runs(user, e), county_edit: ['draft', 'ready'].includes(e.status) && !e.county_id && user.role === 'county', open: e.status === 'ready' && runs(user, e), close: e.status === 'open' && runs(user, e), count: e.status === 'closed' && !!me && !me.done, tie: ties.length > 0 && runs(user, e), certify_county: e.status === 'counted' && user.role === 'county' && left.some(c => c.id === user.county_id) && !ties.length, certify: e.status === 'counted' && !e.county_id && runs(user, e) && !left.length && !ties.length }, left: left.map(c => c.name) }
  }
  on('GET', '/manage/elections/:id', 'staff', ({ user, at }) => { const e = manage(user, at.id); return { ...full(e), ...work(user, e), mine: runs(user, e), hint: demo ? passphrases[e.id] || null : null } })
  function dates(b) { const opens = Math.floor(Number(b.opens)), closes = Math.floor(Number(b.closes)); if (!Number.isSafeInteger(opens) || !Number.isSafeInteger(closes)) fail(422, 'Choose when voting opens and closes.'); if (closes <= opens) fail(422, 'Voting has to close after it opens.'); if (closes <= now()) fail(422, 'Voting has to close in the future.'); if (closes - opens > 60 * DAY) fail(422, 'Voting can stay open for up to 60 days.'); return [opens, closes] }
  on('POST', '/manage/elections', ['state', 'county'], ({ user, body }) => { running(user.state_id); const title = text(body.title, 'The election’s name', 3, 80), [o, c] = dates(body), eid = id('vote'); db.run('INSERT INTO elections (id, state_id, county_id, title, opens, closes, created_at) VALUES (?,?,?,?,?,?,?)', eid, user.state_id, user.role === 'county' ? user.county_id : null, title, o, c, now()); db.log(user, 'Set up an election', title); return { id: eid } })
  const editable = e => { if (!['draft', 'ready'].includes(e.status)) fail(409, 'Nothing on the ballot can change once voting has opened.') }
  on('POST', '/manage/elections/:id', ['state', 'county'], ({ user, at, body }) => { const e = manage(user, at.id); mustRun(user, e); running(e.state_id); editable(e); const [o, c] = dates(body), title = text(body.title, 'The election’s name', 3, 80); db.run('UPDATE elections SET title = ?, opens = ?, closes = ? WHERE id = ?', title, o, c, e.id); db.log(user, 'Changed an election’s name or dates', title, e); return { ok: true } })
  on('POST', '/manage/elections/:id/delete', ['state', 'county'], ({ user, at }) => { const e = manage(user, at.id); mustRun(user, e); editable(e); db.tx(() => { db.run('DELETE FROM draws WHERE election_id = ?', e.id); db.run('DELETE FROM elections WHERE id = ?', e.id); db.log(user, 'Deleted an election that hadn’t opened', e.title, e) }); return { ok: true } })
  function contestIn(user, e, b) {
    const local = e.county_id || (user.role === 'county' ? user.county_id : b.county_id || null); if (local && county(local).state_id !== e.state_id) fail(422, 'That county is in a different state.')
    const kind = b.kind === 'measure' ? 'measure' : 'choose', title = text(b.title, 'The question', 3, 120), about = text(b.about ?? '', 'The description', 0, 400)
    const options = kind === 'measure' ? [{ label: 'Yes', note: '' }, { label: 'No', note: '' }] : (Array.isArray(b.options) ? b.options : []).map(o => ({ label: text(o?.label, 'A choice', 1, 80), note: text(o?.note ?? '', 'The note under a choice', 0, 80) }))
    if (options.length < 2) fail(422, 'Add at least two choices.'); if (options.length > 12) fail(422, 'A question can have up to 12 choices.'); if (new Set(options.map(o => o.label.toLowerCase())).size !== options.length) fail(422, 'Two of the choices are the same.')
    const max = kind === 'measure' ? 1 : Number(b.max); if (!Number.isInteger(max) || max < 1 || max >= options.length) fail(422, 'The number to choose has to be smaller than the number of choices.')
    return { county_id: e.county_id ? null : local, kind, title, about, options, max }
  }
  const mayEdit = (user, e, c) => { if (!runs(user, e) && !(user.role === 'county' && !e.county_id && c.county_id === user.county_id)) fail(403, 'That question belongs to someone else.') }
  /** Any change makes a new question, so a changed list always needs a new draw for its order. */
  function writeContest(user, e, c, position) { const cid = id('q'); db.run('INSERT INTO contests VALUES (?,?,?,?,?,?,?,?)', cid, e.id, c.county_id, c.title, c.about, c.kind, c.max, position); c.options.forEach((o, i) => db.run('INSERT INTO options VALUES (?,?,?,?,?)', id('opt'), cid, o.label, o.note, i)); return cid }
  const free = e => { if (E.drawsFor(e.id).some(d => d.purpose === 'order' && d.status === 'waiting')) fail(409, 'The choices are locked until the Oracle’s number arrives.') }
  on('POST', '/manage/elections/:id/contests', ['state', 'county'], ({ user, at, body }) => {
    const e = manage(user, at.id); running(e.state_id); editable(e); free(e); if (count('SELECT COUNT(*) AS n FROM contests WHERE election_id = ?', e.id) >= 40) fail(422, 'That’s more than 40 questions.')
    const c = contestIn(user, e, body); mayEdit(user, e, c); let cid
    db.tx(() => { const old = body.replaces ? db.get('SELECT * FROM contests WHERE id = ? AND election_id = ?', body.replaces, e.id) || fail(404, 'That question is gone.') : null; if (old) { mayEdit(user, e, old); db.run('DELETE FROM contests WHERE id = ?', old.id) } cid = writeContest(user, e, c, old ? old.position : count('SELECT COALESCE(MAX(position), 0) + 1 AS n FROM contests WHERE election_id = ?', e.id)); db.log(user, old ? 'Changed a question' : 'Added a question', `${c.title}, in ${e.title}`, { state_id: e.state_id, county_id: c.county_id }); E.maybeReady(e.id) })
    return { id: cid }
  })
  on('POST', '/manage/elections/:id/contests/:cid/delete', ['state', 'county'], ({ user, at }) => { const e = manage(user, at.id); running(e.state_id); editable(e); free(e); const c = db.get('SELECT * FROM contests WHERE id = ? AND election_id = ?', at.cid, e.id) || fail(404, 'That question is gone.'); mayEdit(user, e, c); db.run('DELETE FROM contests WHERE id = ?', c.id); db.log(user, 'Removed a question', `${c.title}, in ${e.title}`, e); E.maybeReady(e.id); return { ok: true } })
  on('POST', '/manage/elections/:id/order', ['state', 'county'], ({ user, at, body }) => {
    const e = manage(user, at.id); mustRun(user, e); running(e.state_id); editable(e); free(e); const all = E.contests(e.id).filter(c => c.kind === 'choose'); if (!all.length) fail(409, 'There’s nothing to put in order. Yes-or-no questions always go Yes, then No.')
    return { id: E.startDraw(user, { purpose: 'order', scope: e, election_id: e.id, last: body.rehearse === true, lists: all.map(c => { const o = [...c.options].sort((a, b) => (a.label < b.label ? -1 : 1)); return { key: c.id, title: `Ballot order: ${c.title}`.slice(0, FairDraw.MAX.title), pick: o.length, entries: o.map(x => x.label), refs: o.map(x => x.id) } }) }) }
  })
  on('POST', '/manage/elections/:id/key', ['state', 'county', 'observer'], ({ user, at, body }) => { const e = manage(user, at.id); running(e.state_id); E.addKey(e, user, body); return { ok: true } })
  on('GET', '/manage/elections/:id/key', ['state', 'county', 'observer'], ({ user, at }) => { const e = manage(user, at.id), h = db.get('SELECT locked, public FROM holders WHERE election_id = ? AND user_id = ?', e.id, user.id) || fail(404, 'You don’t hold a key for this election.'); return h })
  on('POST', '/manage/elections/:id/open', ['state', 'county'], ({ user, at }) => { const e = manage(user, at.id); mustRun(user, e); running(e.state_id); E.openVoting(e, user); return { ok: true } })
  on('POST', '/manage/elections/:id/close', ['state', 'county'], ({ user, at }) => { const e = manage(user, at.id); mustRun(user, e); E.closeVoting(e, user); return { ok: true } })
  on('POST', '/manage/elections/:id/halves', ['state', 'county', 'observer'], ({ user, at, body }) => { const e = manage(user, at.id); return { counted: E.submitHalves(e, user, body.halves) } })
  on('POST', '/manage/elections/:id/tie', ['state', 'county'], ({ user, at, body }) => {
    const e = manage(user, at.id); mustRun(user, e); if (e.status !== 'counted') fail(409, 'There’s no tie to break.'); const c = E.results(e).find(x => x.id === body.contest && x.tie) || fail(404, 'That question isn’t tied.'); if (c.tie.waiting) fail(409, 'This tie is already waiting for its number.')
    const o = c.options.filter(x => c.tie.options.includes(x.id)).sort((a, b) => (a.label < b.label ? -1 : 1))
    return { id: E.startDraw(user, { purpose: 'tie', scope: e, election_id: e.id, last: body.rehearse === true, lists: [{ key: c.id, title: `Tie-break: ${c.title}`.slice(0, FairDraw.MAX.title), pick: c.tie.seats, entries: o.map(x => x.label), refs: o.map(x => x.id) }] }) }
  })
  on('POST', '/manage/elections/:id/certify', ['state', 'county'], ({ user, at }) => {
    const e = manage(user, at.id), w = work(user, e); if (!w.can.certify && !w.can.certify_county) fail(409, e.status !== 'counted' ? 'There’s nothing to certify yet.' : 'Every tie has to be broken and every county has to certify first.')
    db.tx(() => {
      if (w.can.certify_county) { db.run('INSERT INTO certifications VALUES (?,?,?,?)', e.id, user.county_id, user.id, now()); db.log(user, 'Certified their county’s result', e.title, { state_id: e.state_id, county_id: user.county_id }) }
      if (w.can.certify || e.county_id) { db.run(`UPDATE elections SET status = 'certified', certified_at = ? WHERE id = ?`, now(), e.id); db.log(user, 'Certified the election', e.title, e) }
    }); return { ok: true }
  })

  // ---------------------------------------------------------- statistics and the record
  on('GET', '/stats', 'staff', ({ user, query }) => {
    const sid = user.state_id || query.get('state') || null, cid = user.county_id || null; if (sid) mustSee(user, sid)
    const places = sid ? db.all('SELECT id, name FROM counties WHERE state_id = ? AND (? IS NULL OR id = ?) ORDER BY name', sid, cid, cid) : openStates().map(s => ({ id: s.id, name: s.name, color: s.color })), col = sid ? 'county_id' : 'state_id'
    const rows = db.all(`SELECT ${col} AS place, status, COUNT(*) AS n FROM registrations WHERE (? IS NULL OR state_id = ?) AND (? IS NULL OR county_id = ?) GROUP BY 1, 2`, sid, sid, cid, cid)
    const weeks = db.all(`SELECT created_at / 604800 AS w, COUNT(*) AS n FROM registrations WHERE (? IS NULL OR state_id = ?) AND (? IS NULL OR county_id = ?) AND state_id NOT IN (SELECT id FROM states WHERE status = 'practice') GROUP BY 1 ORDER BY 1`, sid, sid, cid, cid)
    const bands = db.all(`SELECT age_band, COUNT(*) AS n FROM registrations WHERE status = 'active' AND (? IS NULL OR state_id = ?) AND (? IS NULL OR county_id = ?) AND state_id NOT IN (SELECT id FROM states WHERE status = 'practice') GROUP BY 1`, sid, sid, cid, cid)
    return {
      places: places.map(p => ({ ...p, ...Object.fromEntries(['active', 'suspended', 'cancelled', 'moved'].map(s => [s, rows.find(r => r.place === p.id && r.status === s)?.n || 0])) })), kind: sid ? 'county' : 'state',
      weeks: weeks.map(r => ({ week: r.w * 604800, n: r.n })), bands: guard(BAND_NAMES.map(b => ({ name: b, n: bands.find(x => x.age_band === b)?.n || 0 })), 'n'), unshared: bands.find(x => x.age_band === null)?.n || 0,
      refusals: cid ? null : db.all(`SELECT reason, COUNT(*) AS n FROM refusals WHERE (? IS NULL OR state_id = ?) AND state_id NOT IN (SELECT id FROM states WHERE status = 'practice') GROUP BY 1 ORDER BY 2 DESC`, sid, sid).map(r => ({ reason: REASONS[r.reason] || r.reason, n: r.n })),
      elections: visible({ state_id: sid, county_id: cid }).filter(e => !['draft', 'ready'].includes(e.status)).map(e => { const t = turnout(e), c = cid ? t.counties.filter(x => x.id === cid) : t.counties; return { ...brief(e), registered: c.reduce((a, x) => a + x.registered, 0), cast: c.reduce((a, x) => a + x.ballots, 0), counties: c } })
    }
  })
  on('GET', '/log', 'staff', ({ user, query }) => {
    const size = 60, page = Math.max(0, Number(query.get('page')) | 0), hide = `(state_id IS NULL OR state_id NOT IN (SELECT id FROM states WHERE status = 'practice'))`, where = `WHERE ${user.role === 'platform' ? hide : 'state_id = ?'} ${user.county_id ? 'AND (county_id = ? OR county_id IS NULL)' : ''}`, args = user.role === 'platform' ? [] : user.county_id ? [user.state_id, user.county_id] : [user.state_id], total = count(`SELECT COUNT(*) AS n FROM log ${where}`, ...args)
    return { total, page, pages: Math.max(1, Math.ceil(total / size)), check: db.checkLog(), entries: db.all(`SELECT n, at, who, state_id, county_id, action, detail, hash FROM log ${where} ORDER BY n DESC LIMIT ? OFFSET ?`, ...args, size, page * size) }
  })

  // ---------------------------------------------------------- the practice room, where people can try to cheat. Its votes are kept apart from every real count.
  on('POST', '/practice', 'any', ({ ip }) => {
    if (!demo) fail(404, 'Not found'); limit(`lab:${ip}`, 30, 600, 'Too many practice runs. Wait a few minutes.')
    const s = db.get(`SELECT * FROM states WHERE status = 'practice'`) || fail(404, 'Not found'), e = E.election(db.get('SELECT id FROM elections WHERE state_id = ?', s.id).id)
    const make = (role, label) => { const uid = id('user'); db.run('INSERT INTO users VALUES (?,?,?,?,?,?,?,0,0,?)', uid, `${uid}@practice.invalid`, label, role, role === 'voter' ? null : s.id, null, BLANK, now()); return session({ id: uid }) }
    return { state: showState(s), election: full(e), public_key: e.public_key, voter: make('voter', 'Practice voter'), second: make('voter', 'Practice voter'), admin: make('state', 'Practice administrator'), other: db.get(`SELECT id FROM elections WHERE state_id <> ? AND status <> 'draft' LIMIT 1`, s.id)?.id }
  })

  // ---------------------------------------------------------- finding the right handler
  function find(method, path) {
    const want = path.split('/').filter(Boolean)
    for (const r of routes) { if (r.method !== method || r.parts.length !== want.length) continue; const at = {}; if (r.parts.every((p, i) => (p[0] === ':' ? ((at[p.slice(1)] = want[i]), true) : p === want[i]))) return { r, at } }
    return null
  }
  async function handle({ method, path, query, body, token, ip }) {
    const f = find(method, path); if (!f) fail(404, 'Not found')
    const w = f.r.who, user = w === 'nobody' ? null : whose(token)
    if (w !== 'any' && w !== 'nobody') { if (!user) fail(401, 'Sign in first.'); if (w === 'staff' ? !staff(user) : w !== 'signed-in' && ![].concat(w).includes(user.role)) fail(403, 'Your job here doesn’t include that.') }
    if (method === 'POST' && staff(user) && w !== 'any' && user.state_id && !path.startsWith('/manage/elections/') && state(user.state_id).status === 'practice') fail(403, 'The practice room can’t be changed.')
    if (method === 'POST' && (typeof body !== 'object' || body === null || Array.isArray(body))) fail(400, 'The request is damaged.')
    return f.r.run({ user, at: f.at, body, query, token, ip })
  }
  return { handle, routes, facts, session }
}
