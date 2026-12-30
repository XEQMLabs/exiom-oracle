// Reads the Oracle's public data. No key needed. Falls back to recorded.js when the API can't be reached.
globalThis.Oracle = (() => {
  const API = 'https://api.exiom.network/v1/oracle', EVERY = 1800
  // The gate's own chain RPC. Point this at your own node for full assurance.
  const RPC = 'https://rpc.mainnet.chain.robinhood.com'
  const TYPE = FairDraw.typeId(FairDraw.BEACON), saved = RECORDED
  // `live`    — the API answered, so members/rounds are current rather than recorded.
  // `signing` — the Oracle is actually producing FRESH beacon rounds right now; only
  //             then can a real draw complete. The two differ: the API can be reachable
  //             while the beacon is paused, in which case the newest round is stale and a
  //             real draw would wait for a number that never comes.
  const state = { live: false, signing: false, trusted: saved.trusted, largest: saved.largest_operator, last: saved.rounds[0], open: null }

  async function get(path) {
    const r = await fetch(API + path, { signal: AbortSignal.timeout(12000) })
    if (!r.ok) throw new Error(`The Oracle answered ${r.status}`)
    return r.json()
  }
  const isGood = o => FairDraw.checkRound(o, state.trusted).ok

  /**
   * The members and their keys. The contract address is pinned to the saved one, so
   * an answer can't swap the Oracle for another. The threshold and the set of valid
   * member keys are read from the gate on-chain; the API only supplies the
   * address→key mapping, and only for a key the chain shows — so a compromised API
   * can't lower the threshold or add a key the committee never held. In the browser
   * the chain read may be blocked by CORS, in which case this falls back to the API
   * (convenient, not independent); check.mjs always reads the chain directly.
   */
  async function members() {
    const [c, g, k] = await Promise.all([get('/config'), get('/gate/members'), get('/concentration').catch(() => null)])
    if (c.gate_address.toLowerCase() !== saved.trusted.gate_address.toLowerCase() || c.chain_id !== saved.trusted.chain_id) throw new Error('The Oracle has moved to a new contract')
    let threshold = c.threshold, onchain = null
    try {
      const chain = await OracleChain.committeeFromChain(RPC, saved.trusted.gate_address)
      threshold = chain.threshold; onchain = new Set(chain.keys); state.onchain = true
    } catch { state.onchain = false }
    const now = Object.fromEntries(g.members
      .filter(m => m.gate_member_index !== null && m.bls_pubkey && (!onchain || onchain.has(m.bls_pubkey.toLowerCase())))
      .sort((a, b) => a.gate_member_index - b.gate_member_index)
      .map(m => [m.oracle_address.toLowerCase(), m.bls_pubkey]))
    // When the chain read succeeded, trust ONLY the roster pinned on-chain (names from
    // the API, keys gated by the chain) — do not union it with the saved list, or a key
    // the committee has since dropped would still be accepted for a live draw. We fall
    // back to saved∪current only when the chain could not be read (not independent, and
    // flagged by state.onchain === false), so a historical receipt still resolves.
    state.current = Object.keys(now)
    state.trusted = { ...saved.trusted, threshold, members: state.onchain ? now : { ...saved.trusted.members, ...now } }
    if (k?.forge?.max) state.largest = k.forge.max
  }
  /** What's happening now: the newest finished round, and the one being signed, if any. */
  async function refresh() {
    const { duties } = await get('/duties?limit=3'), open = duties.find(d => d.status === 'open' && !d.mask), done = duties.find(d => d.status === 'posted' && !d.mask)
    state.open = open ? { signed: open.signatures, of: open.committee_size } : null
    if (!done || done.duty_id !== state.last.duty_id || !state.live) {
      const o = FairDraw.roundFromApi(await get(`/attestations/${TYPE}/latest`))
      if (!isGood(o)) throw new Error('The newest round doesn’t check out')
      state.last = o
    }
    state.live = true
    // A real draw can only complete if the beacon is still signing. Treat it as signing
    // when a round is open now, or the newest posted round is younger than two intervals;
    // otherwise the beacon is paused and "Draw for real" must stay off (the number it
    // would wait for is never produced).
    state.signing = !!state.open || (Date.now() / 1000 - state.last.timestamp) < EVERY * 2
    return state
  }
  /** Finds a round that finished while the page was closed. null means it isn't signed yet; it throws if it never was. */
  async function find(round) {
    const newest = FairDraw.roundOf(state.last)
    if (round > newest) return null
    if (round === newest) return state.last
    const { duties } = await get('/duties?limit=200'), done = duties.filter(d => d.status === 'posted' && !d.mask)
    let i = Math.min(newest - round, done.length - 1)
    for (let tries = 0; tries < 12 && done[i]; tries++) {
      const o = FairDraw.roundFromApi(await get('/attestations/duty/' + done[i].duty_id)), here = o.type_id === TYPE ? FairDraw.roundOf(o) : null
      if (here === round) { if (!isGood(o)) throw new Error('That round doesn’t check out'); return o }
      const next = here === null ? i + 1 : i + (here - round)
      if (next === i || next < 0) break
      i = next
    }
    throw new Error('missing')
  }
  /** Which round to promise: the next one, or the one after if the next is being signed already or due within three minutes. Rounds can come a little early. */
  function next(now = Date.now() / 1000) {
    const round = FairDraw.roundOf(state.last), due = state.last.timestamp + EVERY, late = state.open || now > due - 180
    return { round: round + (late ? 2 : 1), due: due + (late ? EVERY : 0) }
  }
  const dueAt = round => state.last.timestamp + (round - FairDraw.roundOf(state.last)) * EVERY
  const list = () => state.current || Object.keys(saved.trusted.members)

  return { state, members, refresh, find, next, dueAt, list, API, TYPE }
})()
