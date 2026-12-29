// Elections from first draft to certified result, and the choices made by the Oracle's numbers.
import { randomInt } from 'node:crypto'
import { id, now } from './db.mjs'
import { Refused } from './office.mjs'
const fail = (status, message) => { throw new Refused(status, message) }
export const FEWEST = Recount.FEWEST   // County totals smaller than this are added to a neighbour's, so they can't give away anyone's vote.

export function makeElections({ votes: db, office }) {
  const totals = new Map()
  const raw = eid => db.get('SELECT * FROM elections WHERE id = ?', eid) || fail(404, 'There’s no such election.')
  function contests(eid) {
    const options = Map.groupBy(db.all('SELECT o.* FROM options o JOIN contests c ON c.id = o.contest_id WHERE c.election_id = ? ORDER BY o.position', eid), o => o.contest_id)
    return db.all('SELECT * FROM contests WHERE election_id = ? ORDER BY county_id IS NOT NULL, position', eid).map(c => ({ id: c.id, county_id: c.county_id, title: c.title, about: c.about, kind: c.kind, max: c.max, options: (options.get(c.id) || []).map(o => ({ id: o.id, label: o.label, note: o.note })) }))
  }
  /** The counties taking part. A county added after the keys were made isn't in this election. */
  const counties = e => (e.public_key ? db.all('SELECT c.* FROM counties c JOIN stamp_keys k ON k.county_id = c.id WHERE k.election_id = ? ORDER BY c.name', e.id) : e.county_id ? db.all('SELECT * FROM counties WHERE id = ?', e.county_id) : db.all('SELECT * FROM counties WHERE state_id = ? ORDER BY name', e.state_id))
  const shape = (all, county) => Recount.shape({ contests: all }, county)
  const boxCounts = eid => Object.fromEntries(db.all('SELECT county_id, COUNT(*) AS n FROM ballots WHERE election_id = ? GROUP BY county_id', eid).map(r => [r.county_id, r.n]))
  /** How many people are registered in each county today. */
  const roll = e => Object.fromEntries(db.all(`SELECT county_id, COUNT(*) AS n FROM registrations WHERE state_id = ? AND status = 'active' GROUP BY county_id`, e.state_id).filter(r => !e.county_id || r.county_id === e.county_id).map(r => [r.county_id, r.n]))
  const drawsFor = eid => db.all('SELECT * FROM draws WHERE election_id = ? ORDER BY created_at', eid)

  // ---------------------------------------------------------- opening and closing
  function openVoting(e, user) {
    if (e.status !== 'ready') fail(409, 'This election isn’t ready to open.')
    db.run('UPDATE elections SET status = ?, opened_at = ? WHERE id = ?', 'open', now(), e.id); db.log(user, 'Opened voting', e.title, e)
  }
  function closeVoting(e, user) {
    if (e.status !== 'open') fail(409, 'Voting isn’t open.')
    const n = boxCounts(e.id), parts = Object.entries(n).map(([c, ballots]) => ({ counties: [c], ballots }))
    for (;;) { parts.sort((a, b) => a.ballots - b.ballots || (a.counties[0] < b.counties[0] ? -1 : 1)); if (parts.length < 2 || parts[0].ballots >= FEWEST) break; const small = parts.shift(); parts[0].counties.push(...small.counties); parts[0].ballots += small.ballots }
    const groups = parts.map(p => ({ part: p.counties.sort().join('+'), counties: p.counties, ballots: p.ballots })), seal = Ballot.boxSeal(db.all('SELECT print FROM ballots WHERE election_id = ?', e.id).map(r => r.print))
    db.run('UPDATE elections SET status = ?, closed_at = ?, closes = MIN(closes, ?), seal = ?, groups = ?, rolls = ? WHERE id = ?', 'closed', now(), now(), seal, JSON.stringify(groups), JSON.stringify(roll(e)), e.id)
    db.log(user, 'Closed voting and sealed the ballot box', `${e.title}. ${Object.values(n).reduce((a, b) => a + b, 0)} ballots. Seal ${seal.slice(0, 16)}`, e)
  }
  /** Brings an election up to date with the clock. */
  function election(eid) {
    let e = raw(eid)
    if (e.status === 'ready' && now() >= e.opens && now() < e.closes) { openVoting(e, null); e = raw(eid) }
    if (e.status === 'open' && now() >= e.closes) { closeVoting(e, null); e = raw(eid) }
    return e
  }

  // ---------------------------------------------------------- counting
  /** Every total to be decrypted: one per contest and part of the state. */
  function sums(e) { if (!totals.has(e.id)) totals.set(e.id, Recount.sums(board(e))); return totals.get(e.id) }
  function submitHalves(e, user, halves) {
    if (e.status !== 'closed') fail(409, 'The count can start once voting is closed.')
    const h = db.get('SELECT * FROM holders WHERE election_id = ? AND user_id = ?', e.id, user.id) || fail(403, 'You don’t hold a key for this election.')
    if (h.halves) fail(409, 'You’ve already done your half.')
    const need = sums(e); if (!Recount.goodHalves(e, need, h.public, halves)) fail(422, 'Your half of the count doesn’t check out against your key.')
    const clean = Object.fromEntries(need.map(s => [s.key, halves[s.key].map(x => ({ d: x.d, p: [x.p[0], x.p[1]] }))]))
    db.run('UPDATE holders SET halves = ? WHERE election_id = ? AND user_id = ?', JSON.stringify(clean), e.id, user.id); db.log(user, 'Used their key to count', e.title, e)
    const all = db.all('SELECT halves FROM holders WHERE election_id = ?', e.id); if (all.some(x => !x.halves)) return false
    const parsed = all.map(x => JSON.parse(x.halves)), options = Object.fromEntries(contests(e.id).map(c => [c.id, c.options]))
    db.tx(() => {
      for (const s of need) s.totals.forEach((t, i) => db.run('INSERT INTO results VALUES (?,?,?,?,?)', e.id, s.contest, s.part, options[s.contest][i].id, Ballot.open(t.b, parsed.map(p => p[s.key][i].d), s.ballots)))
      db.run('UPDATE elections SET status = ?, counted_at = ? WHERE id = ?', 'counted', now(), e.id); db.log(null, 'Counted the votes', e.title, e)
    })
    return true
  }
  function results(e) {
    if (!['counted', 'certified'].includes(e.status)) return null
    const rows = db.all('SELECT * FROM results WHERE election_id = ?', e.id), n = boxCounts(e.id), groups = JSON.parse(e.groups), ties = Object.fromEntries(drawsFor(e.id).filter(d => d.purpose === 'tie' && d.status === 'done').map(d => [JSON.parse(d.outcome).contest, JSON.parse(d.outcome)]))
    const waiting = new Set(drawsFor(e.id).filter(d => d.purpose === 'tie' && d.status === 'waiting').map(d => JSON.parse(d.lists)[0].key))
    return contests(e.id).map(c => {
      const mine = rows.filter(r => r.contest_id === c.id), ballots = c.county_id ? n[c.county_id] || 0 : Object.values(n).reduce((a, b) => a + b, 0)
      // Too few ballots to publish a total without giving individuals' votes away.
      // Its total was never decrypted (Recount.sums skips groups below FEWEST), so a
      // county-scoped contest in a tiny county is withheld rather than exposed.
      if (ballots < FEWEST) return { id: c.id, title: c.title, about: c.about, kind: c.kind, max: c.max, county_id: c.county_id, ballots, options: c.options.map(o => ({ ...o, votes: null })), won: [], tie: null, by_lot: null, parts: [], withheld: true }
      const options = c.options.map(o => ({ ...o, votes: mine.filter(r => r.option_id === o.id).reduce((a, r) => a + r.votes, 0) })), ranked = [...options].sort((a, b) => b.votes - a.votes)
      let won = [], tie = null
      if (c.kind === 'measure') won = ballots && options[0].votes > options[1].votes ? [options[0].id] : [options[1].id]
      else if (ranked[0]?.votes) {
        const edge = ranked[Math.min(c.max, ranked.length) - 1].votes, over = ranked.filter(o => o.votes > edge), level = ranked.filter(o => o.votes === edge && edge > 0), seats = c.max - over.length
        won = over.map(o => o.id)
        if (level.length <= seats) won.push(...level.map(o => o.id)); else if (ties[c.id]) won.push(...ties[c.id].winners); else tie = { options: level.map(o => o.id), seats, waiting: waiting.has(c.id) }
      }
      const parts = c.county_id ? [] : groups.map(g => ({ counties: g.counties, ballots: g.ballots, votes: Object.fromEntries(c.options.map(o => [o.id, mine.find(r => r.part === g.part && r.option_id === o.id)?.votes || 0])) }))
      return { id: c.id, title: c.title, about: c.about, kind: c.kind, max: c.max, county_id: c.county_id, ballots, options, won, tie, by_lot: ties[c.id] ? ties[c.id].draw : null, parts, withheld: false }
    })
  }

  // ---------------------------------------------------------- draws by the Oracle's numbers
  function startDraw(user, { purpose, scope, election_id = null, lists, last }) {
    const at = now(), round = last ? FairDraw.roundOf(Oracle.state.last) : Oracle.next().round
    if (!last && !Oracle.state.live) fail(503, 'The Oracle can’t be reached right now, so a real draw can’t be promised. You can rehearse with a saved number.')
    const full = lists.map(l => { const d = { title: l.title, pick: l.pick, round, locked_at: at, entries: l.entries }; return { key: l.key, refs: l.refs, d, lock: FairDraw.lockCode(d) } }), did = id('draw')
    db.run('INSERT INTO draws VALUES (?,?,?,?,?,?,?,?,NULL,NULL,?,?,NULL)', did, purpose, scope.state_id, scope.county_id ?? null, election_id, 'waiting', round, JSON.stringify(full), user.id, at)
    db.log(user, 'Locked a list for the Oracle to choose from', `${lists.map(l => l.title).join('; ')}. Round ${round}. Lock code${full.length > 1 ? 's' : ''} ${full.map(l => l.lock.slice(0, 16)).join(', ')}`, scope)
    if (last) finishDraw(db.get('SELECT * FROM draws WHERE id = ?', did), Oracle.state.last)
    return did
  }
  function finishDraw(w, o) {
    const lists = JSON.parse(w.lists), receipts = lists.map(l => FairDraw.draw(l.d, o)), chosen = i => receipts[i].winners.map(x => lists[i].refs[x.ticket - 1])
    db.tx(() => {
      let outcome
      if (w.purpose === 'order') {
        lists.forEach((l, i) => chosen(i).forEach((oid, k) => db.run('UPDATE options SET position = ? WHERE id = ?', k, oid))); outcome = { contests: lists.map(l => l.key) }
      }
      if (w.purpose === 'tie') outcome = { contest: lists[0].key, winners: chosen(0), draw: w.id }
      if (w.purpose === 'check') outcome = chosen(0).map(rid => {
        const r = db.get('SELECT * FROM registrations WHERE id = ?', rid), standing = office.standing(r.card_id), ok = standing === 'good'
        if (!ok && r.status === 'active') db.run('UPDATE registrations SET status = ?, reason = ? WHERE id = ?', 'suspended', `Spot check: the voter’s card is ${standing}.`, rid)
        return { number: r.number, county_id: r.county_id, standing, ok }
      })
      db.run('UPDATE draws SET status = ?, receipts = ?, outcome = ?, done_at = ? WHERE id = ?', 'done', JSON.stringify(receipts), JSON.stringify(outcome), now(), w.id)
      if (w.purpose === 'order') maybeReady(w.election_id)
      db.log(null, 'The Oracle’s number decided a draw', `${lists.map(l => l.d.title).join('; ')}. Round ${w.round}${FairDraw.isRehearsal(receipts[0]) ? ', a rehearsal with a number that was already public' : ''}`, w)
    })
  }
  async function settleDraws() {
    for (const w of db.all('SELECT * FROM draws WHERE status = ?', 'waiting')) {
      let o; try { o = await Oracle.find(w.round) } catch (e) { if (e.message !== 'missing') continue; o = 'missing' }
      if (!o) continue
      if (o === 'missing' || o.timestamp <= JSON.parse(w.lists)[0].d.locked_at) { db.run('UPDATE draws SET status = ?, done_at = ? WHERE id = ?', 'void', now(), w.id); db.log(null, 'Called off a draw', `Round ${w.round} was missed or had already started. The list has to be locked again.`, w); continue }
      finishDraw(w, o)
    }
  }
  const publicDraw = w => w && ({ id: w.id, purpose: w.purpose, status: w.status, round: w.round, state_id: w.state_id, county_id: w.county_id, election_id: w.election_id, created_at: w.created_at, done_at: w.done_at, due: w.status === 'waiting' ? Oracle.dueAt(w.round) : null, locks: JSON.parse(w.lists).map(l => ({ title: l.d.title, lock: l.lock, tickets: l.d.entries.length, pick: l.d.pick })), receipts: w.receipts ? JSON.parse(w.receipts) : null, rehearsal: w.receipts ? FairDraw.isRehearsal(JSON.parse(w.receipts)[0]) : null, outcome: w.outcome ? JSON.parse(w.outcome) : null })

  // ---------------------------------------------------------- getting an election ready
  /** What still has to happen before voting can open. */
  function todo(eid) {
    const e = raw(eid), all = contests(eid), names = all.filter(c => c.kind === 'choose' && c.options.length > 1), drawn = drawsFor(eid).filter(d => d.purpose === 'order' && d.status === 'done').flatMap(d => JSON.parse(d.outcome).contests), keys = db.all('SELECT user_id FROM holders WHERE election_id = ?', eid).length
    return { contests: all.length > 0 && all.every(c => c.options.length >= 2), order: all.length > 0 && names.every(c => drawn.includes(c.id)), drawing: drawsFor(eid).some(d => d.purpose === 'order' && d.status === 'waiting'), keys, dates: e.closes > now() }
  }
  function maybeReady(eid) { const e = raw(eid), t = todo(eid), ok = t.contests && t.order && t.keys === 2; if (['draft', 'ready'].includes(e.status)) db.run('UPDATE elections SET status = ? WHERE id = ?', ok ? 'ready' : 'draft', eid) }
  /** The two people who hold a key: whoever runs the election, and the state's observer. */
  const holderRole = (e, user) => (user.state_id !== e.state_id ? null : user.role === 'observer' ? 'observer' : e.county_id ? (user.role === 'county' && user.county_id === e.county_id ? 'manager' : null) : user.role === 'state' ? 'manager' : null)
  function addKey(e, user, k) {
    if (!['draft'].includes(e.status)) fail(409, 'Keys are set before voting opens.')
    const role = holderRole(e, user); if (!role) fail(403, 'Only the election’s manager and the observer hold keys.')
    const held = db.all('SELECT h.*, u.role FROM holders h JOIN users u ON u.id = h.user_id WHERE election_id = ?', e.id)
    if (held.some(h => (h.role === 'observer') === (role === 'observer'))) fail(409, role === 'observer' ? 'An observer already holds a key.' : 'The manager’s key is already set.')
    if (typeof k?.locked !== 'string' || k.locked.length > 2000 || !Ballot.goodKey(k, e.id)) fail(422, 'That key doesn’t check out.')
    db.tx(() => {
      db.run('INSERT INTO holders VALUES (?,?,?,?,?,NULL)', e.id, user.id, k.public, JSON.stringify([k.proof[0], k.proof[1]]), k.locked)
      const all = db.all('SELECT public FROM holders WHERE election_id = ? ORDER BY public', e.id)
      if (all.length === 2) { db.run('UPDATE elections SET public_key = ? WHERE id = ?', Ballot.jointKey(all.map(h => h.public)), e.id); for (const c of counties(e)) { const s = Ballot.stampKey(); db.run('INSERT INTO stamp_keys VALUES (?,?,?,?)', e.id, c.id, s.secret, s.public) } }
      db.log(user, 'Made their half of the counting key', e.title, e); maybeReady(e.id)
    })
  }

  // ---------------------------------------------------------- stamps and ballots
  function stamp(e, user, hidden) {
    if (e.status !== 'open') fail(409, 'Voting isn’t open.')
    const r = db.get(`SELECT * FROM registrations WHERE user_id = ? AND status IN ('active','suspended')`, user.id) || fail(403, 'Register to vote first.')
    if (r.status === 'suspended') fail(403, `Your registration is on hold. ${r.reason}`)
    if (r.expires < now()) fail(403, 'Your ID card has expired. Show a new one to keep your registration up to date.')
    if (r.state_id !== e.state_id || (e.county_id && r.county_id !== e.county_id)) fail(403, 'You’re not registered where this election is held.')
    const k = db.get('SELECT secret FROM stamp_keys WHERE election_id = ? AND county_id = ?', e.id, r.county_id) || fail(409, 'Your county joined after this election was set up, so it isn’t part of it.')
    if (!/^[0-9a-f]{96}$/.test(hidden || '')) fail(422, 'The ballot number is missing.')
    const old = db.get('SELECT hidden FROM stamps WHERE election_id = ? AND person = ?', e.id, r.person)
    if (old && old.hidden !== hidden) fail(409, 'You’ve already collected your one ballot for this election.')
    let out; try { out = Ballot.stampHidden(k.secret, hidden) } catch { fail(422, 'The ballot number is damaged.') }
    if (!old) db.run('INSERT INTO stamps VALUES (?,?,?,?,?)', e.id, r.person, r.county_id, hidden, r.age_band)
    return { stamped: out, county_id: r.county_id }
  }
  function cast(e, b) {
    if (e.status !== 'open') fail(409, 'Voting isn’t open.')
    const k = db.get('SELECT public FROM stamp_keys WHERE election_id = ? AND county_id = ?', e.id, String(b?.county)) || fail(422, 'That county isn’t part of this election.')
    if (!/^[0-9a-f]{40}$/.test(b.serial || '') || !/^[0-9a-f]{96}$/.test(b.stamp || '')) fail(422, 'The ballot’s number or stamp is missing.')
    if (!Ballot.goodStamp(k.public, e.id, b.serial, b.stamp)) fail(403, 'This ballot doesn’t have a genuine stamp from that county.')
    if (db.get('SELECT 1 FROM ballots WHERE election_id = ? AND serial = ?', e.id, b.serial)) fail(409, 'This ballot is already in the box.')
    if (!Ballot.goodBallot(e.public_key, e.id, b.serial, shape(contests(e.id), b.county), b.votes)) fail(422, 'The ballot’s proofs don’t check out, so it can’t be counted.')
    return put(e, { county: b.county, serial: b.serial, stamp: b.stamp, votes: b.votes }, now())
  }
  function put(e, b, at) {
    // Keep only the known parts, in a known order, so the fingerprint can be worked out again by anyone.
    const votes = Object.fromEntries(shape(contests(e.id), b.county).map(c => [c.id, { choices: b.votes[c.id].choices.map(x => ({ a: x.a, b: x.b, p: x.p })), sum: b.votes[c.id].sum }])), print = Ballot.fingerprint({ election: e.id, county: b.county, serial: b.serial, stamp: b.stamp, votes }), tracking = Ballot.tracking(print), hour = at - (at % 3600)
    db.tx(() => { db.run('INSERT INTO ballots VALUES (?,?,?,?,?,?,?)', e.id, print, tracking, b.county, b.serial, b.stamp, JSON.stringify(votes)); db.run('INSERT INTO hours VALUES (?,?,?,1) ON CONFLICT DO UPDATE SET ballots = ballots + 1', e.id, b.county, hour) })
    return { tracking, print }
  }
  /** Everything anyone needs to check the count for themselves. */
  function board(e, keysOnly) {
    const holders = db.all('SELECT h.*, u.name, u.role FROM holders h JOIN users u ON u.id = h.user_id WHERE election_id = ? ORDER BY h.public', e.id), done = ['counted', 'certified'].includes(e.status)
    return { id: e.id, title: e.title, status: e.status, public_key: e.public_key, seal: e.seal, groups: e.groups ? JSON.parse(e.groups) : null, contests: contests(e.id), counties: counties(e).map(c => ({ id: c.id, name: c.name, stamp_key: db.get('SELECT public FROM stamp_keys WHERE election_id = ? AND county_id = ?', e.id, c.id)?.public || null, stamps: db.get('SELECT COUNT(*) AS n FROM stamps WHERE election_id = ? AND county_id = ?', e.id, c.id).n })), holders: holders.map(h => ({ name: h.name, role: h.role, public: h.public, proof: JSON.parse(h.proof), halves: done && h.halves ? JSON.parse(h.halves) : null })), ballots: keysOnly ? [] : db.all('SELECT county_id AS county, serial, stamp, votes, print, tracking FROM ballots WHERE election_id = ?', e.id).map(b => ({ ...b, votes: JSON.parse(b.votes) })), results: done ? results(e).map(c => ({ id: c.id, options: c.options.map(o => ({ id: o.id, votes: o.votes })) })) : null }
  }
  const number = () => { for (;;) { const n = 'V-' + String(randomInt(1e7)).padStart(7, '0'); if (!db.get('SELECT 1 FROM registrations WHERE number = ?', n)) return n } }
  return { election, contests, roll, counties, shape, boxCounts, drawsFor, publicDraw, openVoting, closeVoting, sums, submitHalves, results, startDraw, settleDraws, todo, maybeReady, holderRole, addKey, stamp, cast, put, board, number }
}
