import test from 'node:test'
import assert from 'node:assert/strict'
await import('../vendor/noble.min.js'); await import('../lib/ballot.js'); await import('../lib/card.js')
const B = Ballot, copy = structuredClone, flip = h => (h[0] === '0' ? '1' : '0') + h.slice(1)
const a = B.makeKey('e1'), b = B.makeKey('e1'), pk = B.jointKey([a.public, b.public]), contests = [{ id: 'c1', options: 3, max: 1 }, { id: 'c2', options: 4, max: 2 }]
const vote = (c1, c2, serial = B.newSerial()) => ({ serial, votes: B.seal(pk, 'e1', serial, contests, { c1, c2 }) })

test('key holders must prove they know their key', () => {
  assert.ok(B.goodKey(a, 'e1')); assert.ok(!B.goodKey(a, 'e2')); assert.ok(!B.goodKey({ ...a, public: b.public }, 'e1'))
})
test('an honest ballot is accepted, including a blank one', () => {
  for (const v of [vote([1], [0, 3]), vote([], []), vote([2], [1])]) assert.ok(B.goodBallot(pk, 'e1', v.serial, contests, v.votes))
})
test('a dishonest ballot can’t be made or passed off', () => {
  assert.throws(() => vote([0, 1], [])); assert.throws(() => vote([5], [])); assert.throws(() => vote([], [1, 1]))
  const v = vote([1], [0, 3]), bad = f => { const x = copy(v.votes); f(x); return B.goodBallot(pk, 'e1', v.serial, contests, x) }
  assert.ok(!bad(x => { x.c1.choices[0] = copy(x.c1.choices[1]) }), 'one vote copied into another')
  assert.ok(!bad(x => { x.c1.choices[1].b = x.c1.choices[0].b }))
  assert.ok(!bad(x => { x.c1.choices[1].p[0] = flip(x.c1.choices[1].p[0]) }))
  assert.ok(!bad(x => { x.c1.sum[1] = flip(x.c1.sum[1]) }))
  assert.ok(!bad(x => { x.c1 = copy(x.c2) })); assert.ok(!bad(x => { delete x.c2 })); assert.ok(!bad(x => { x.c3 = copy(x.c1) }))
  assert.ok(!bad(x => { x.c1.choices.pop() })); assert.ok(!bad(x => { x.c1.choices[0].a = 'zz' }))
  assert.ok(!B.goodBallot(pk, 'e1', B.newSerial(), contests, v.votes), 'someone else’s ballot sent again under a new number')
  assert.ok(!B.goodBallot(pk, 'e2', v.serial, contests, v.votes)); assert.ok(!B.goodBallot(a.public, 'e1', v.serial, contests, v.votes))
  assert.ok(!B.goodBallot(pk, 'e1', v.serial, [{ ...contests[0] }, { ...contests[1], max: 1 }], v.votes))
})
test('two votes for one person can’t hide behind a fresh proof', () => {
  // A cheat who builds a valid ballot for a contest that allows two can't reuse it where only one is allowed.
  const s = B.newSerial(), loose = B.seal(pk, 'e1', s, [{ id: 'c1', options: 3, max: 2 }], { c1: [0, 1] })
  assert.ok(!B.goodBallot(pk, 'e1', s, [{ id: 'c1', options: 3, max: 1 }], loose))
})
test('totals are right, and need both key holders', () => {
  const picks = [[0], [1], [1], [2], [], [1]], all = picks.map(p => vote(p, [0, 1]).votes), total = B.add('c1', 3, all)
  const halves = k => total.map((t, i) => B.openHalf(k.secret, t.a, 'e1|c1|' + i)), ha = halves(a), hb = halves(b)
  total.forEach((t, i) => { assert.ok(B.goodHalf(a.public, t.a, ha[i], 'e1|c1|' + i)); assert.ok(!B.goodHalf(b.public, t.a, ha[i], 'e1|c1|' + i)); assert.ok(!B.goodHalf(a.public, t.a, hb[i], 'e1|c1|' + i)) })
  assert.deepEqual(total.map((t, i) => B.open(t.b, [ha[i].d, hb[i].d], 6)), [1, 3, 1])
  assert.throws(() => B.open(total[0].b, [ha[0].d], 6), 'one half alone')
})
test('stamps: one county, one ballot number, and the county never sees it', () => {
  const k = B.stampKey(), other = B.stampKey(), s = B.newSerial(), h = B.hide('e1', s), stamp = B.reveal(B.stampHidden(k.secret, h.hidden), h.r)
  assert.ok(B.goodStamp(k.public, 'e1', s, stamp)); assert.ok(!B.goodStamp(other.public, 'e1', s, stamp)); assert.ok(!B.goodStamp(k.public, 'e2', s, stamp)); assert.ok(!B.goodStamp(k.public, 'e1', B.newSerial(), stamp)); assert.ok(!B.goodStamp(k.public, 'e1', s, 'nonsense'))
  assert.notEqual(B.hide('e1', s).hidden, h.hidden, 'the same number looks different every time')
  const many = Array.from({ length: 5 }, () => { const serial = B.newSerial(), x = B.hide('e1', serial); return { serial, stamp: B.reveal(B.stampHidden(k.secret, x.hidden), x.r) } })
  assert.ok(B.goodStamps(k.public, 'e1', many)); assert.ok(!B.goodStamps(k.public, 'e1', [...many, { serial: B.newSerial(), stamp: many[0].stamp }])); assert.ok(!B.goodStamps(k.public, 'e1', [{ ...many[0], stamp: many[1].stamp }, { ...many[1], stamp: many[0].stamp }]))
})
test('tracking codes', () => { const v = vote([1], []), x = { election: 'e1', county: 'k', serial: v.serial, stamp: 's', votes: v.votes }, f = B.fingerprint(x); assert.match(B.tracking(f), /^([0-9A-Z]{5}-){3}[0-9A-Z]{5}$/); assert.notEqual(f, B.fingerprint({ ...x, county: 'z' })); assert.equal(B.boxSeal(['b', 'a']), B.boxSeal(['a', 'b'])) })

const secret = '11'.repeat(32), issuer = Card.issuerAddress(secret), me = Card.newHolder(), thief = Card.newHolder()
const card = Card.issue(secret, { id: 'card-1', subject: me.subject, schema: 'us.voter-id.v1', days: 90, claims: { full_name: 'Ada', birth_date: '1990-01-01', state: 'Alder', age_over_18: true } })
test('a card shows only what its holder picks', () => {
  const { presentation: p, holder_signature: h } = Card.present(card, me.secret, ['state', 'age_over_18'], 'votes', 'register', 'nonce-123'), r = Card.verify(p, issuer)
  assert.deepEqual(r, { valid: true, disclosed: { state: 'Alder', age_over_18: true } }); assert.ok(Card.wellFormed(p)); assert.ok(Card.heldBy(p, h)); assert.ok(!JSON.stringify(p).includes('1990')); assert.ok(!JSON.stringify(p).includes('Ada'))
})
test('an altered, stolen or homemade card is refused', () => {
  const { presentation: p, holder_signature: h } = Card.present(card, me.secret, ['state', 'age_over_18'], 'votes', 'register', 'nonce-123'), t = f => { const x = copy(p); f(x); return x }
  assert.equal(Card.verify(t(x => { x.disclosed[0].value = 'Marlow' }), issuer).valid, false); assert.equal(Card.verify(t(x => { x.credential.envelope.expires_at = '2099-01-01T00:00:00.000Z' }), issuer).valid, false)
  assert.ok(!Card.heldBy(p, Card.present(card, thief.secret, ['state', 'age_over_18'], 'votes', 'register', 'nonce-123').holder_signature)); assert.ok(!Card.heldBy(t(x => { x.binding.nonce = 'another' }), h))
  const own = Card.issue('22'.repeat(32), { id: 'card-1', subject: thief.subject, schema: 'us.voter-id.v1', days: 90, claims: { age_over_18: true } })
  assert.equal(Card.verify(Card.present(own, thief.secret, ['age_over_18'], 'v', 'r', 'n').presentation, issuer).valid, false)
  assert.equal(Card.wellFormed({}), false); assert.equal(Card.wellFormed(null), false)
})
