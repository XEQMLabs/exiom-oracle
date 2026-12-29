// The count, worked out again from what's public. The key holders' browsers, the server, the public checker and
// the command-line checker all run this file. Nobody has to take the voting system's word for a total.
{
  const FEWEST = 5
  const shape = (board, county) => board.contests.filter(c => !c.county_id || c.county_id === county).map(c => ({ id: c.id, options: c.options.length, max: c.max }))
  /** Every total that may be decrypted: one per contest and part of the state. */
  function sums(board) {
    const box = Map.groupBy(board.ballots, b => b.county), out = []
    for (const c of board.contests) for (const g of c.county_id ? [{ part: c.county_id, counties: [c.county_id] }] : board.groups) {
      const b = g.counties.flatMap(x => box.get(x) || []).map(x => x.votes)
      // Never decrypt a total that covers fewer than FEWEST ballots. State-wide
      // groups are pre-merged to at least FEWEST, but a county-scoped contest is a
      // single county, which can be tiny — opening its total would reveal a handful
      // of people's votes. So it is withheld, not opened.
      if (b.length >= FEWEST) out.push({ key: `${c.id}|${g.part}`, contest: c.id, part: g.part, ballots: b.length, totals: Ballot.add(c.id, c.options.length, b) })
    }
    return out
  }
  const where = (board, s, i) => `${board.id}|${s.key}|${i}`
  /** A key holder's half of every total. */
  const halves = (board, list, secret) => Object.fromEntries(list.map(s => [s.key, s.totals.map((t, i) => Ballot.openHalf(secret, t.a, where(board, s, i)))]))
  const goodHalves = (board, list, pub, mine) => list.every(s => Array.isArray(mine?.[s.key]) && mine[s.key].length === s.totals.length && s.totals.every((t, i) => Ballot.goodHalf(pub, t.a, mine[s.key][i], where(board, s, i))))
  const printOf = (board, b) => Ballot.fingerprint({ election: board.id, county: b.county, serial: b.serial, stamp: b.stamp, votes: b.votes })

  /** What a key holder's browser checks before using the key, so it can never be tricked into opening one person's ballot. */
  function boxProblem(board, fewest) {
    if (Ballot.boxSeal(board.ballots.map(b => printOf(board, b))) !== board.seal) return 'The ballots don’t match the seal put on the box when voting closed.'
    if (new Set(board.ballots.map(b => b.serial)).size !== board.ballots.length) return 'A ballot is in the box twice.'
    const placed = board.groups.flatMap(g => g.counties); if (new Set(placed).size !== placed.length || board.ballots.some(b => !placed.includes(b.county))) return 'The counties are grouped wrongly.'
    if (board.groups.length > 1 && board.groups.some(g => board.ballots.filter(b => g.counties.includes(b.county)).length < fewest)) return 'One of the totals covers too few ballots.'
    return null
  }

  /** The whole check. tell(done, of) reports progress. Returns questions with answers, in the order they're asked. */
  function check(board, tell = () => {}) {
    const out = [], ask = (id, title, ok, detail) => out.push({ id, title, ok, detail }), n = board.ballots.length, names = Object.fromEntries(board.counties.map(c => [c.id, c.name]))
    const finished = !!board.results, plural = (k, w) => `${k.toLocaleString('en-CA')} ${w}${k === 1 ? '' : 's'}`

    const wrong = board.ballots.filter(b => { const p = printOf(board, b); return p !== b.print || Ballot.tracking(p) !== b.tracking })
    ask('prints', 'Every ballot matches its tracking code', !wrong.length, wrong.length ? `${plural(wrong.length, 'ballot')} changed after being cast.` : `${plural(n, 'ballot')}, all as they were cast.`)
    if (board.seal) { const ok = Ballot.boxSeal(board.ballots.map(b => printOf(board, b))) === board.seal; ask('seal', 'The seal on the box is unbroken', ok, ok ? 'No ballot was added, removed or changed after voting closed.' : 'The box isn’t the one that was sealed when voting closed.') }

    const bad = [], extra = []
    for (const c of board.counties) { const b = board.ballots.filter(x => x.county === c.id); if (b.length && !Ballot.goodStamps(c.stamp_key, board.id, b)) bad.push(names[c.id]); if (b.length > c.stamps) extra.push(names[c.id]) }
    const twice = new Set(board.ballots.map(b => b.serial)).size !== n
    ask('stamps', 'Every ballot came from a registered voter', !bad.length && !twice, twice ? 'The same ballot is in the box twice.' : bad.length ? `A ballot in ${bad.join(', ')} has a stamp the county didn’t give.` : 'Each one has a genuine county stamp, and a voter can only get one.')
    ask('extra', 'There are no more ballots than voters who collected one', !extra.length, extra.length ? `${extra.join(', ')} has more ballots than stamps.` : `${plural(board.counties.reduce((a, c) => a + c.stamps, 0), 'stamp')} given out, ${plural(n, 'ballot')} in the box.`)

    let broken = 0; board.ballots.forEach((b, i) => { if (!Ballot.goodBallot(board.public_key, board.id, b.serial, shape(board, b.county), b.votes)) broken++; tell(i + 1, n) })
    ask('proofs', 'Nobody voted for more choices than allowed', !broken, broken ? `${plural(broken, 'ballot')} can’t prove it follows the rules.` : 'Every ballot proves this without showing what was chosen.')

    if (finished) {
      let list = null; try { list = sums(board) } catch { }   // A damaged ballot can't be added up.
      const keysOk = !!list && board.holders.length === 2 && board.holders.every(h => Ballot.goodKey(h, board.id)) && Ballot.jointKey(board.holders.map(h => h.public)) === board.public_key
      const honest = keysOk && board.holders.every(h => goodHalves(board, list, h.public, h.halves))
      ask('keys', 'Both key holders opened the totals honestly', honest, honest ? `${board.holders.map(h => h.name).join(' and ')} each proved they used their real key on the real totals.` : 'One key holder’s half doesn’t fit the key or the totals.')
      const mine = {}; let same = honest
      if (honest) try {
        for (const s of list) s.totals.forEach((t, i) => { const o = board.contests.find(c => c.id === s.contest).options[i].id, k = `${s.contest}|${o}`; mine[k] = (mine[k] || 0) + Ballot.open(t.b, board.holders.map(h => h.halves[s.key][i].d), s.ballots) })
        for (const c of board.results) for (const o of c.options) { if (o.votes == null) continue; if ((mine[`${c.id}|${o.id}`] || 0) !== o.votes) same = false }
      } catch { same = false }
      ask('totals', 'The published totals are right', same, same ? 'Your computer added everything up again and got the same numbers.' : 'The published numbers aren’t what the ballots add up to.')
    }
    return out
  }
  globalThis.Recount = { shape, sums, halves, goodHalves, boxProblem, check, FEWEST }
}
