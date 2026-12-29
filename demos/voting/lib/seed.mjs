// Fills an empty database with made-up states, people and elections. The people are invented. The ballots are real
// encrypted ballots, made the same way a voter's browser makes them, so the counts and the checks are real too.
import { randomBytes, randomInt } from 'node:crypto'
import { id, now, hashPassword } from './db.mjs'
import { SCHEMA } from './office.mjs'
const DAY = 86400, day = (n, base = Date.now()) => new Date(base - n * 864e5).toISOString().slice(0, 10)
const born = (years, extra = 40) => { const d = new Date(); d.setUTCFullYear(d.getUTCFullYear() - years); return day(extra, +d) }

const STATES = [
  { name: 'Alder', color: 'green', motto: 'Steady as the river', rules: { age: 18, stay: 30, citizen: true }, admin: 'Walter Okafor', observer: 'Greta Lindholm', phrase: 'lantern river stone', counties: { Birchfield: ['June Halloran', 46], Crane: ['Luis Mbeki', 31], Dunmore: ['Hana Petrov', 22], Ellery: ['Tom Ferreira', 13] } },
  { name: 'Marlow', color: 'plum', motto: 'Many hands, one harbour', rules: { age: 18, stay: 90, citizen: true }, admin: 'Adaeze Quinn', observer: 'Felix Brandt', phrase: 'copper gate winter', counties: { Ashby: ['Rosa Teller', 24], Corran: ['Ivan Marsh', 19], Lune: ['Bea Kowalski', 14] } },
  { name: 'Tern', color: 'blue', motto: 'Open sky, open doors', rules: { age: 16, stay: 60, citizen: false }, admin: 'Soren Achebe', observer: 'Mina Duarte', phrase: 'paper kite morning', counties: { Gannet: ['Olive Strand', 15], Inlet: ['Carl Nyberg', 12], Skerry: ['Dina Rahal', 9] } }
]
const VOTERS = [
  ['Nadia Brandt', 'Alder', 'Birchfield', born(34), 900, true, 'Can vote'],
  ['Theo Lindqvist', 'Alder', 'Crane', born(17), 2000, true, 'Is 17, and Alder’s voting age is 18'],
  ['Marisol Vega', 'Alder', 'Dunmore', born(41), 1500, false, 'Isn’t a citizen, and Alder requires it'],
  ['Owen Pryce', 'Marlow', 'Ashby', born(29), 20, true, 'Moved in 20 days ago, and Marlow asks for 90'],
  ['Ines Calloway', 'Marlow', 'Lune', born(52), 4000, true, 'Can vote'],
  ['Kit Sorensen', 'Tern', 'Inlet', born(16), 1200, false, 'Is 16 and not a citizen, and can vote in Tern']
]
const choose = (title, max, about, ...options) => ({ kind: 'choose', title, max, about, options: options.map(o => (Array.isArray(o) ? { label: o[0], note: o[1] } : { label: o, note: '' })) })
const measure = (title, about) => ({ kind: 'measure', title, max: 1, about, options: [{ label: 'Yes', note: '' }, { label: 'No', note: '' }] })
const BANDS = ['18 to 24', '25 to 34', '35 to 49', '50 to 64', '65 and over']
/** Picks a position, with bigger weights picked more often. */
const weighted = w => { let r = randomInt(w.reduce((a, b) => a + b, 0)); return w.findIndex(x => (r -= x) < 0) }

export async function seed({ db, office, engine: E, say }) {
  const t0 = now(), notes = [], phrases = {}, diary = [], pass = hashPassword(randomBytes(16).toString('hex')), write = db.log
  db.log = () => {}   // The engine's own notes would all carry today's date. The diary below is written with the right dates.
  const note = (at, user, action, detail, scope) => diary.push({ at, user, action, detail, scope })
  const person = (name, role, state_id, county_id, about) => { const u = { id: id('user'), name, role, state_id, county_id }; db.run('INSERT INTO users VALUES (?,?,?,?,?,?,?,0,1,?)', u.id, `${name.toLowerCase().replace(/[^a-z]+/g, '.')}@example.org`, name, role, state_id, county_id, pass, t0); if (about) notes.push([u.id, about]); return u }
  say('Setting up made-up states, voters and elections. This happens once and takes about 20 seconds.')

  const boss = person('Priya Anand', 'platform', null, null), places = {}
  for (const [i, s] of STATES.entries()) {
    const sid = id('state'), at = t0 - (150 - i * 6) * DAY; db.run('INSERT INTO states VALUES (?,?,?,?,?,?,?)', sid, s.name, s.motto, s.color, JSON.stringify(s.rules), 'active', at); note(at, boss, 'Added a state', `${s.name}, with ${Object.keys(s.counties).length} counties`, { state_id: sid })
    const here = places[s.name] = { ...s, id: sid, admin: person(s.admin, 'state', sid, null), counties: {}, regs: [] }
    note(at + 3600, boss, 'Appointed someone', `${s.admin}, state administrator for ${s.name}`, { state_id: sid })
    for (const [name, [clerk, voters]] of Object.entries(s.counties)) {
      const cid = id('county'); db.run('INSERT INTO counties VALUES (?,?,?,?)', cid, sid, name, at); here.counties[name] = { id: cid, name, clerk: person(clerk, 'county', sid, cid) }
      note(at + 7200, here.admin, 'Appointed someone', `${clerk}, county clerk for ${name}`, { state_id: sid, county_id: cid })
      for (let k = 0; k < voters; k++) {
        const ref = randomBytes(16).toString('hex'), card = id('card'), number = E.number(), when = randomInt(7) ? at + 5 * DAY + randomInt(t0 - at - 65 * DAY) : t0 - 3 * DAY - randomInt(57 * DAY), band = randomInt(4) ? BANDS[weighted([2, 3, 4, 4, 3])] : null, expires = t0 + (20 + randomInt(65)) * DAY
        office.db.run('INSERT INTO cards VALUES (?,?,?,?,?,?,?,?,?)', card, `sample:${ref.slice(0, 12)}`, ref, sid, 'sample', 'demo', when - 600, expires, randomInt(9) ? null : t0 - randomInt(20 * DAY))
        const proven = { state: s.name, county: name, ...(s.rules.citizen ? { citizen: true } : {}), [`age_over_${s.rules.age}`]: true, [`resident_${s.rules.stay}_days`]: true }
        db.run('INSERT INTO registrations VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)', id('reg'), number, null, sid, cid, ref, card, JSON.stringify(proven), band, 'active', '', expires, when)
        here.regs.push({ person: ref, county: cid, band, when }); note(when, null, 'Registered a voter', number, { state_id: sid, county_id: cid })
      }
    }
    here.observer = person(s.observer, 'observer', sid, null); note(at + 9000, boss, 'Appointed someone', `${s.observer}, observer for ${s.name}`, { state_id: sid })
    for (const [why, n] of [['age', 3], ['stay', 4], ['citizen', s.rules.citizen ? 2 : 0], ['altered', 1], ['twice', 2], ['expired', 2]]) for (let k = 0; k < n; k++) db.run('INSERT INTO refusals VALUES (?,?,?,?)', id('no'), sid, why, t0 - randomInt(90 * DAY))
  }
  for (const [name, s, c, birth_date, days, citizen, about] of VOTERS) { const u = person(name, 'voter', null, null, `${c}, ${s}. ${about}.`); office.record(u.id, { full_name: name, birth_date, street: `${2 + randomInt(90)} ${['Mill Lane', 'Quay Street', 'Orchard Road', 'Station Road'][randomInt(4)]}`, moved_in: day(days), citizen, state_id: places[s].id, county_id: places[s].counties[c].id }) }

  // ---------------------------------------------------------- elections
  async function election(s, { title, opens, closes, county, contests, managers, upto }) {
    const eid = id('vote'), at = t0 + (opens - 14) * DAY, mgr = county ? s.counties[county].clerk : s.admin; db.run('INSERT INTO elections (id, state_id, county_id, title, opens, closes, created_at) VALUES (?,?,?,?,?,?,?)', eid, s.id, county ? s.counties[county].id : null, title, Math.floor(t0 + opens * DAY), Math.floor(t0 + closes * DAY), Math.min(at, t0 - 3600))
    note(Math.min(at, t0 - 3600), mgr, 'Set up an election', title, { state_id: s.id })
    contests.forEach(([where, c], i) => { const q = id('q'); db.run('INSERT INTO contests VALUES (?,?,?,?,?,?,?,?)', q, eid, where ? s.counties[where].id : null, c.title, c.about, c.kind, c.max, i + 1); c.options.forEach((o, k) => db.run('INSERT INTO options VALUES (?,?,?,?,?)', id('opt'), q, o.label, o.note, k)); c.id = q })
    if (upto === 'draft') return { id: eid }
    const all = E.contests(eid).filter(c => c.kind === 'choose')
    E.startDraw(mgr, { purpose: 'order', scope: { state_id: s.id, county_id: null }, election_id: eid, last: true, lists: all.map(c => { const o = [...c.options].sort((a, b) => (a.label < b.label ? -1 : 1)); return { key: c.id, title: `Ballot order: ${c.title}`, pick: o.length, entries: o.map(x => x.label), refs: o.map(x => x.id) } }) })
    const secrets = {}; for (const h of [mgr, s.observer]) { const k = Ballot.makeKey(eid); secrets[h.id] = k.secret; E.addKey(db.get('SELECT * FROM elections WHERE id = ?', eid), h, { public: k.public, proof: k.proof, locked: await Keys.lock(k.secret, s.phrase) }); note(at + 2 * DAY, h, 'Made their half of the counting key', title, { state_id: s.id }) }
    phrases[eid] = s.phrase; const start = Math.floor(t0 + opens * DAY); db.run(`UPDATE elections SET status = 'open', opened_at = ? WHERE id = ?`, start, eid); note(start, null, 'Opened voting', title, { state_id: s.id })
    return { id: eid, secrets, start, mgr }
  }
  /** The voter list as it was when an election closed. */
  const rolls = (s, at) => JSON.stringify(Object.fromEntries(Object.values(s.counties).map(c => [c.id, s.regs.filter(r => r.county === c.id && r.when < at).length])))
  const row = eid => db.get('SELECT * FROM elections WHERE id = ?', eid)
  /** One made-up voter collects a stamp, seals a ballot and puts it in the box. */
  function vote(e, v, answers, at) {
    const el = row(e.id), serial = Ballot.newSerial(), h = Ballot.hide(e.id, serial), k = db.get('SELECT secret FROM stamp_keys WHERE election_id = ? AND county_id = ?', e.id, v.county), list = E.contests(e.id), shape = E.shape(list, v.county), picks = {}
    for (const c of list) if (!c.county_id || c.county_id === v.county) picks[c.id] = answers(c).map(label => c.options.findIndex(o => o.label === label))
    db.run('INSERT INTO stamps VALUES (?,?,?,?,?)', e.id, v.person, v.county, h.hidden, v.band)
    E.put(el, { county: v.county, serial, stamp: Ballot.reveal(Ballot.stampHidden(k.secret, h.hidden), h.r), votes: Ballot.seal(el.public_key, e.id, serial, shape, picks) }, at)
  }
  /** Chooses by weight, leaving a question blank now and then. */
  const lean = weights => c => { if (!randomInt(16)) return []; const w = [...weights[c.title]], names = Object.keys(LABELS[c.title]), out = []; for (let k = 0; k < c.max; k++) { if (k && !randomInt(4)) break; const i = weighted(w); out.push(names[i]); w[i] = 0 } return out }
  const LABELS = {}, know = list => list.forEach(([, c]) => { LABELS[c.title] = Object.fromEntries(c.options.map(o => [o.label, 1])) })
  const HOURS = [1, 3, 5, 4, 3, 3, 4, 3, 3, 4, 7, 6, 3]   // 7 in the morning to 7 in the evening
  const moment = (start, days) => { const midnight = start - (start % DAY) + 5 * 3600; return midnight + weighted(Array.from({ length: days }, (_, i) => 2 + (i === days - 1 ? 5 : i ? 0 : 2))) * DAY + (7 + weighted(HOURS)) * 3600 + randomInt(3600) }
  const shuffled = list => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = randomInt(i + 1);[a[i], a[j]] = [a[j], a[i]] } return a }
  let made = 0; const tell = () => { if (++made % 40 === 0) say(`  ${made} ballots sealed`) }

  const alder = places.Alder, marlow = places.Marlow, tern = places.Tern
  // 1. Alder: finished, counted and certified.
  const general = [
    [null, choose('Governor', 1, '', ['Amara Oduya', 'Bridge engineer'], ['Colin Hartwell', 'Farmer'], ['Lena Vasquez', 'Judge'], ['Peter Nakagawa', 'Ship’s pilot'])],
    [null, measure('Measure 1: Night ferries', 'Should the state pay for the river ferries to run until 2 a.m.?')],
    ['Birchfield', choose('Birchfield library board', 2, 'Two seats.', 'Edith Rowan', 'Samir Haddad', 'Josie Lund', 'Marcus Bell')],
    ['Crane', choose('Crane road commissioner', 1, '', 'Dana Whitlock', 'Ray Castellano')]
  ]; know(general)
  const g = await election(alder, { title: 'Alder general election', opens: -47, closes: -41, contests: general }), taste = lean({ Governor: [34, 21, 29, 12], 'Measure 1: Night ferries': [58, 42], 'Birchfield library board': [30, 25, 28, 14], 'Crane road commissioner': [55, 45] }), turnout = { Birchfield: .66, Crane: .74, Dunmore: .55, Ellery: .62 }
  for (const [name, c] of Object.entries(alder.counties)) { const who = shuffled(alder.regs.filter(r => r.county === c.id && r.when < g.start)), n = Math.round(who.length * turnout[name]); for (const v of who.slice(0, n)) { vote(g, v, taste, moment(g.start, 6)); tell() } }
  E.closeVoting(row(g.id), null); const shut = Math.floor(t0 - 41 * DAY); db.run('UPDATE elections SET closed_at = ?, closes = ?, rolls = ? WHERE id = ?', shut, shut, rolls(alder, shut), g.id); note(shut, null, 'Closed voting and sealed the ballot box', `Alder general election. ${E.board(row(g.id)).ballots.length} ballots. Seal ${row(g.id).seal.slice(0, 16)}`, { state_id: alder.id })
  for (const h of [alder.admin, alder.observer]) { const b = E.board(row(g.id)); E.submitHalves(row(g.id), h, Recount.halves(b, Recount.sums(b), g.secrets[h.id])); note(shut + 1800, h, 'Used their key to count', 'Alder general election', { state_id: alder.id }) }
  note(shut + 1900, null, 'Counted the votes', 'Alder general election', { state_id: alder.id })
  // The odds of a tie are small, but if one happens the Oracle's saved number breaks it like any other.
  for (const c of E.results(row(g.id)).filter(c => c.tie)) { const o = c.options.filter(x => c.tie.options.includes(x.id)).sort((a, b) => (a.label < b.label ? -1 : 1)); E.startDraw(alder.admin, { purpose: 'tie', scope: { state_id: alder.id }, election_id: g.id, last: true, lists: [{ key: c.id, title: `Tie-break: ${c.title}`, pick: c.tie.seats, entries: o.map(x => x.label), refs: o.map(x => x.id) }] }) }
  Object.values(alder.counties).forEach((c, i) => { db.run('INSERT INTO certifications VALUES (?,?,?,?)', g.id, c.id, c.clerk.id, shut + (1 + i) * DAY); note(shut + (1 + i) * DAY, c.clerk, 'Certified their county’s result', 'Alder general election', { state_id: alder.id, county_id: c.id }) })
  db.run(`UPDATE elections SET status = 'certified', counted_at = ?, certified_at = ? WHERE id = ?`, shut + 1900, shut + 6 * DAY, g.id); note(shut + 6 * DAY, alder.admin, 'Certified the election', 'Alder general election', { state_id: alder.id })

  // 2. Alder: open for voting right now.
  const winter = [
    [null, choose('Secretary of waterways', 1, 'Looks after the rivers, locks and flood walls.', ['Hollis Grant', 'Lock keeper'], ['Maeve Adeyemi', 'River scientist'], ['Tobias Renn', 'Harbour master'])],
    [null, measure('Measure 2: Free buses', 'Should everyone under 19 ride the bus for free?')],
    ['Birchfield', choose('Birchfield school board', 2, 'Two seats.', 'Anneliese Ford', 'Desmond Achterberg', 'Priscilla Yuen', 'Walt Simmons')]
  ]; know(winter)
  const w = await election(alder, { title: 'Alder winter special election', opens: -1.4, closes: 6, contests: winter }), chilly = lean({ 'Secretary of waterways': [30, 38, 24], 'Measure 2: Free buses': [61, 39], 'Birchfield school board': [24, 26, 28, 18] })
  for (const v of shuffled(alder.regs).slice(0, 34)) { vote(w, v, chilly, t0 - randomInt(Math.floor(1.3 * DAY))); tell() }

  // 3. Marlow: voting has closed with a tie in it, and nobody has counted yet.
  const harbour = [[null, choose('Harbour master', 1, '', ['Ellis Moreau', 'Tug captain'], ['Rhoda Finch', 'Dock foreman'], ['Stefan Ilic', 'Net maker'])], [null, measure('Question A: Longer market hours', 'Should the harbour market open on Sundays?')]]; know(harbour)
  const m = await election(marlow, { title: 'Marlow harbour election', opens: -6, closes: -0.2, contests: harbour }), crew = shuffled(marlow.regs.filter(r => r.when < m.start)).slice(0, 32), exact = shuffled([...Array(13).fill('Ellis Moreau'), ...Array(13).fill('Rhoda Finch'), ...Array(5).fill('Stefan Ilic'), null]), sunday = lean({ 'Question A: Longer market hours': [48, 52] })
  crew.forEach((v, i) => { vote(m, v, c => (c.kind === 'measure' ? sunday(c) : exact[i % exact.length] ? [exact[i % exact.length]] : []), moment(m.start, 5)); tell() })
  E.closeVoting(row(m.id), null); db.run('UPDATE elections SET closed_at = closes, rolls = ? WHERE id = ?', rolls(marlow, t0 - 0.2 * DAY), m.id); note(Math.floor(t0 - 0.2 * DAY), null, 'Closed voting and sealed the ballot box', `Marlow harbour election. ${crew.length} ballots. Seal ${row(m.id).seal.slice(0, 16)}`, { state_id: marlow.id })

  // 4 and 5. Still being set up: a county election in Alder, and Tern's first state election.
  await election(alder, { title: 'Crane water board election', opens: 9, closes: 14, county: 'Crane', upto: 'draft', contests: [[null, choose('Water board', 2, 'Two seats.', 'Alma Dunning', 'Gideon Park', 'Rosalind Frye')], [null, measure('Monthly water tests', 'Should the county publish water tests every month?')]] })
  await election(tern, { title: 'Tern first state election', opens: 5, closes: 12, upto: 'draft', contests: [[null, choose('First minister', 1, '', ['Harriet Vole', 'Schoolteacher'], ['Jonas Pike', 'Boat builder'], ['Yusra Amin', 'Doctor'])], [null, measure('Proposal 1: State bird', 'Should the arctic tern be the state bird?')], ['Skerry', choose('Skerry lighthouse keeper', 1, '', 'Bram Oster', 'Nell Gray')]] })

  // The practice room, where people can try to cheat.
  const lab = id('state'), hall = id('county'); db.run('INSERT INTO states VALUES (?,?,?,?,?,?,?)', lab, 'Practice', '', 'teal', JSON.stringify({ age: 18, stay: 30, citizen: true }), 'practice', t0); db.run('INSERT INTO counties VALUES (?,?,?,?)', hall, lab, 'Practice Hall', t0)
  const p = { id: lab, counties: { 'Practice Hall': { id: hall } }, admin: { id: id('user'), name: 'Practice administrator', role: 'state', state_id: lab, county_id: null }, observer: { id: id('user'), name: 'Practice observer', role: 'observer', state_id: lab, county_id: null }, phrase: 'practice' }
  for (const u of [p.admin, p.observer]) db.run('INSERT INTO users VALUES (?,?,?,?,?,?,?,1,0,?)', u.id, `${u.id}@practice.invalid`, u.name, u.role, lab, null, pass, t0)
  await election(p, { title: 'Practice election', opens: -1, closes: 3650, contests: [[null, choose('Best biscuit', 1, '', 'Shortbread', 'Ginger snap', 'Oat')], [null, measure('Tea at four', 'Should tea be served at four?')]] })

  db.log = write; diary.sort((a, b) => a.at - b.at)
  db.tx(() => { for (const d of diary) if (d.scope?.state_id !== lab) db.log(d.user, d.action, d.detail, { ...d.scope, at: d.at }) })
  db.setting('samples', () => JSON.stringify(notes)); db.setting('passphrases', () => JSON.stringify(phrases))
  say(`  ${made} ballots sealed. Ready.`)
}
