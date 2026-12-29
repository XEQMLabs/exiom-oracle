// The voting mathematics, shared by the server, the voter's browser, the public checker and the tests.
//
//  - A ballot is encrypted in the voter's browser. Every choice is an ElGamal encryption of 0 or 1.
//  - Proofs show each choice is 0 or 1 and that nobody picked too many, without showing the choices.
//  - Encrypted ballots are added together, and only the totals are decrypted. No single ballot is ever opened.
//  - Decrypting takes both key holders, and each proves their half was done honestly.
//  - A county stamps each voter's ballot number without seeing it, so a ballot can't be traced to a voter.
{
  const { RistrettoPoint: R, ed25519, bls12_381: bls, sha256, sha512 } = globalThis.Noble
  const L = ed25519.CURVE.n, G = R.BASE, O = R.ZERO, STAMP = 'EXIOM_DEMO_BALLOT_STAMP_V1_BLS12381G1_XMD:SHA-256_SSWU_RO_'

  // ---------------------------------------------------------- bytes and numbers
  const utf8 = s => new TextEncoder().encode(s)
  const hex = b => { let s = ''; for (const x of b) s += x.toString(16).padStart(2, '0'); return s }
  function bytes(h, n) { if (typeof h !== 'string' || !/^([0-9a-f]{2})*$/.test(h) || (n && h.length !== n * 2)) throw new Error('bad hex'); return Uint8Array.from(h.match(/../g) || [], x => parseInt(x, 16)) }
  const mod = a => { const r = a % L; return r < 0n ? r + L : r }
  const big = b => BigInt('0x' + (hex(b) || '0'))
  const random = () => { for (;;) { const s = mod(big(crypto.getRandomValues(new Uint8Array(64)))); if (s) return s } }
  const num = s => s.toString(16).padStart(64, '0')
  function scalar(h) { const s = big(bytes(h, 32)); if (s >= L) throw new Error('bad number'); return s }
  const hash = (label, ...parts) => mod(big(sha512(utf8(JSON.stringify(['exiom-ballot-1', label, ...parts])))))
  const code = value => hex(sha256(utf8(JSON.stringify(value))))

  const seen = new Map()
  /** Keys are used thousands of times, so their tables are worked out once. */
  function key(h) { if (!seen.has(h)) { const p = R.fromHex(bytes(h, 32)); if (p.equals(O)) throw new Error('bad key'); seen.set(h, p.precompute ? p.precompute(8, false) : p) } return seen.get(h) }
  const point = h => R.fromHex(bytes(h, 32))
  const times = (p, s) => (s === 0n ? O : p.multiply(s)), fast = (p, s) => (s === 0n ? O : p.multiplyUnsafe(s))
  const out = p => p.toHex()

  // ---------------------------------------------------------- key holders
  /** Proof that you know the private key, so nobody can pick a key that cancels out the other holder's. */
  function makeKey(context) {
    const secret = random(), pub = out(times(G, secret)), w = random(), a = out(times(G, w)), c = hash('key', context, pub, a)
    return { secret: num(secret), public: pub, proof: [num(c), num(mod(w + c * secret))] }
  }
  function goodKey(k, context) { try { const [c, s] = k.proof.map(scalar), P = key(k.public); return c === hash('key', context, k.public, out(fast(G, s).add(fast(P, mod(-c))))) } catch { return false } }
  const jointKey = publics => out(publics.map(key).reduce((a, b) => a.add(b)))

  // ---------------------------------------------------------- encrypting and proving
  /** Proves (A, B) hides one of 0…top, without saying which. */
  function prove(pk, A, B, r, value, top, context) {
    const P = key(pk), a = [], b = [], c = [], s = [], w = random(); let rest = 0n
    for (let v = 0; v <= top; v++) {
      if (v === value) { a.push(times(G, w)); b.push(times(P, w)); c.push(0n); s.push(0n); continue }
      const cv = random(), sv = random(), T = v ? B.subtract(times(G, BigInt(v))) : B
      a.push(times(G, sv).add(times(A, mod(-cv)))); b.push(times(P, sv).add(times(T, mod(-cv)))); c.push(cv); s.push(sv); rest += cv
    }
    c[value] = mod(hash('range', context, pk, top, out(A), out(B), a.map(out), b.map(out)) - rest); s[value] = mod(w + c[value] * r)
    return c.flatMap((x, i) => [num(x), num(s[i])])
  }
  function proven(pk, A, B, proof, top, context) {
    if (!Array.isArray(proof) || proof.length !== (top + 1) * 2) return false
    const P = key(pk), a = [], b = []; let total = 0n
    for (let v = 0; v <= top; v++) {
      const c = scalar(proof[v * 2]), s = scalar(proof[v * 2 + 1]), n = mod(-c), T = v ? B.subtract(fast(G, BigInt(v))) : B
      a.push(fast(G, s).add(fast(A, n))); b.push(fast(P, s).add(fast(T, n))); total += c
    }
    return mod(total) === hash('range', context, pk, top, out(A), out(B), a.map(out), b.map(out))
  }
  /** picks = the positions chosen, for example [2]. An empty list is a blank vote and is allowed. */
  function sealContest(pk, picks, options, max, context) {
    if (picks.length > max || new Set(picks).size !== picks.length || picks.some(p => !Number.isInteger(p) || p < 0 || p >= options)) throw new Error('Too many choices')
    const P = key(pk); let rs = 0n, As = O, Bs = O
    const choices = Array.from({ length: options }, (_, i) => {
      const v = picks.includes(i) ? 1 : 0, r = random(), A = times(G, r), B = times(P, r).add(v ? G : O); rs = mod(rs + r); As = As.add(A); Bs = Bs.add(B)
      return { a: out(A), b: out(B), p: prove(pk, A, B, r, v, 1, `${context}|${i}`) }
    })
    return { choices, sum: prove(pk, As, Bs, rs, picks.length, max, `${context}|sum`) }
  }
  function goodContest(pk, sealed, options, max, context) {
    try {
      if (sealed.choices.length !== options) return false
      let As = O, Bs = O
      for (let i = 0; i < options; i++) { const x = sealed.choices[i], A = point(x.a), B = point(x.b); if (!proven(pk, A, B, x.p, 1, `${context}|${i}`)) return false; As = As.add(A); Bs = Bs.add(B) }
      return proven(pk, As, Bs, sealed.sum, max, `${context}|sum`)
    } catch { return false }
  }
  const contextOf = (election, serial, contest) => `${election}|${serial}|${contest}`
  /** contests = [{ id, options: how many, max }], picks = { contest id: [positions] } */
  const seal = (pk, election, serial, contests, picks) => Object.fromEntries(contests.map(c => [c.id, sealContest(pk, picks[c.id] || [], c.options, c.max, contextOf(election, serial, c.id))]))
  function goodBallot(pk, election, serial, contests, votes) {
    if (!votes || typeof votes !== 'object' || Object.keys(votes).length !== contests.length) return false
    return contests.every(c => votes[c.id] && goodContest(pk, votes[c.id], c.options, c.max, contextOf(election, serial, c.id)))
  }

  // ---------------------------------------------------------- counting
  /** Adds up one contest across many ballots. */
  function add(contest, options, ballots) {
    const total = Array.from({ length: options }, () => [O, O])
    for (const v of ballots) v[contest].choices.forEach((x, i) => { total[i][0] = total[i][0].add(point(x.a)); total[i][1] = total[i][1].add(point(x.b)) })
    return total.map(([a, b]) => ({ a: out(a), b: out(b) }))
  }
  /** One key holder's half of opening a total, with proof that it was done with their real key. */
  function openHalf(secretHex, a, context) {
    const x = scalar(secretHex), A = point(a), D = times(A, x), w = random(), P = out(times(G, x)), c = hash('open', context, P, a, out(D), out(times(G, w)), out(times(A, w)))
    return { d: out(D), p: [num(c), num(mod(w + c * x))] }
  }
  function goodHalf(pub, a, half, context) {
    try { const [c, s] = half.p.map(scalar), n = mod(-c), A = point(a), D = point(half.d); return c === hash('open', context, pub, a, half.d, out(fast(G, s).add(fast(key(pub), n))), out(fast(A, s).add(fast(D, n)))) } catch { return false }
  }
  /** Both halves together give the number of votes, and nothing about who cast them. */
  function open(b, halves, limit) {
    const M = halves.reduce((p, h) => p.subtract(point(h)), point(b)); let T = O
    for (let v = 0; v <= limit; v++) { if (T.equals(M)) return v; T = T.add(G) }
    throw new Error('The total doesn’t open')
  }

  // ---------------------------------------------------------- stamps
  const Q = bls.fields.Fr.ORDER, stampPoint = (election, serial) => bls.shortSignatures.hash(utf8(JSON.stringify([election, serial])), utf8(STAMP))
  const g1 = h => { const p = bls.G1.ProjectivePoint.fromHex(h); p.assertValidity(); return p }, g2 = h => { const p = bls.G2.ProjectivePoint.fromHex(h); p.assertValidity(); return p }
  const randomQ = () => { for (;;) { const s = big(crypto.getRandomValues(new Uint8Array(64))) % Q; if (s) return s } }
  function stampKey() { const s = randomQ(); return { secret: s.toString(16).padStart(64, '0'), public: bls.G2.ProjectivePoint.BASE.multiply(s).toHex() } }
  const newSerial = () => hex(crypto.getRandomValues(new Uint8Array(20)))
  /** The voter hides the ballot number before asking for a stamp. */
  function hide(election, serial) { const r = randomQ(); return { hidden: stampPoint(election, serial).multiply(r).toHex(), r: r.toString(16) } }
  const stampHidden = (secretHex, hidden) => g1(hidden).multiply(BigInt('0x' + secretHex)).toHex()
  function reveal(stamped, rHex) { return g1(stamped).multiply(bls.fields.Fr.inv(BigInt('0x' + rHex))).toHex() }
  function goodStamp(pub, election, serial, stamp) { try { return bls.shortSignatures.verify(g1(stamp), stampPoint(election, serial), g2(pub)) } catch { return false } }
  /** Many stamps from one county in a single check, each weighted by a random number so errors can't cancel out. */
  function goodStamps(pub, election, list) {
    if (!list.length) return true
    try {
      let S = bls.G1.ProjectivePoint.ZERO, H = S
      for (const { serial, stamp } of list) { const w = big(crypto.getRandomValues(new Uint8Array(16))) + 1n; S = S.add(g1(stamp).multiply(w)); H = H.add(stampPoint(election, serial).multiply(w)) }
      return bls.shortSignatures.verify(S, H, g2(pub))
    } catch { return false }
  }

  // ---------------------------------------------------------- tracking codes
  const ABC = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
  /** A ballot's fingerprint, and the short form a person can read out. 100 bits, so two ballots can't share one. */
  const fingerprint = b => code([b.election, b.county, b.serial, b.stamp, b.votes])
  function tracking(print) { let n = BigInt('0x' + print.slice(0, 25)), s = ''; for (let i = 0; i < 20; i++) { s = ABC[Number(n & 31n)] + s; n >>= 5n } return s.match(/.{5}/g).join('-') }
  /** The seal on a closed ballot box: one fingerprint for every ballot in it, in a fixed order. */
  const boxSeal = prints => code([...prints].sort())

  globalThis.Ballot = { hex, bytes, code, makeKey, goodKey, jointKey, seal, goodBallot, add, openHalf, goodHalf, open, stampKey, newSerial, hide, stampHidden, reveal, goodStamp, goodStamps, fingerprint, tracking, boxSeal }
}
