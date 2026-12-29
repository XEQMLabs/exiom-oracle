// Reads the committee — each member's BLS key and the signing threshold — straight
// from the gate contract on-chain, so a verifier trusts the chain rather than the
// platform's own API. The gate address is pinned (recorded.js); point RPC at your
// own node for full assurance. No key needed; these are public view calls.
globalThis.OracleChain = (() => {
  const { keccak_256: keccak } = globalThis.Noble
  const utf8 = s => new TextEncoder().encode(s)
  const hex = b => Array.from(b, x => x.toString(16).padStart(2, '0')).join('')
  const sel = sig => hex(keccak(utf8(sig))).slice(0, 8)         // 4-byte function selector
  const uint = h => BigInt('0x' + (h || '0'))

  /**
   * The authoritative committee, read from the gate: { threshold, keys } where keys
   * is the set of active members' BLS public keys (lowercased 0x-hex). The gate keys
   * members by index + pubkey and records only the enroller address, not each
   * member's signing address — so the address↔key mapping still comes from the API,
   * but it is only trusted for a key that appears in this on-chain set, and the
   * threshold is this on-chain value, not the API's.
   */
  async function committeeFromChain(rpcUrl, gate) {
    const rpc = async (method, params) => {
      const r = await fetch(rpcUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
        signal: AbortSignal.timeout(12000),
      })
      if (!r.ok) throw new Error(`The chain RPC answered ${r.status}`)
      const j = await r.json()
      if (j.error) throw new Error(j.error.message || `${method} failed`)
      return j.result
    }

    // Pin every read to ONE block, so a membership change part-way through the scan
    // can't hand back an inconsistent committee. Prefer a finalized block; fall back
    // to the latest block number (still a single pinned number, not the moving tag).
    let block = null
    try { const b = await rpc('eth_getBlockByNumber', ['finalized', false]); block = b && b.number ? b.number : null } catch { /* tag unsupported */ }
    if (!block) { const b = await rpc('eth_getBlockByNumber', ['latest', false]); block = b && b.number }
    if (!block) throw new Error('The chain RPC would not name a block to read at')
    const call = async (data) =>
      String(await rpc('eth_call', [{ to: gate, data: '0x' + data }, block]) || '').replace(/^0x/, '')

    const memberCount = Number(uint(await call(sel('memberCount()'))))
    const nextIndex = Number(uint(await call(sel('nextIndex()'))))
    const threshold = Number(uint(await call(sel('threshold()'))))
    const keys = []
    // A removal leaves its slot vacant (active = false) and new members take the next
    // free index, so active members can sit at ANY slot below nextIndex, not only the
    // first memberCount of them. Scan the whole assigned range and keep the active ones;
    // iterating to memberCount alone would miss a live member sitting above a hole.
    for (let i = 0; i < nextIndex; i++) {
      // getMember(uint256) returns (bytes pubkey, address operator, bool active).
      const ret = await call(sel('getMember(uint256)') + i.toString(16).padStart(64, '0'))
      const w = (n) => ret.slice(n * 64, n * 64 + 64)
      if (uint(w(2)) === 0n) continue                            // skip vacant / inactive slot
      const off = Number(uint(w(0))) * 2                         // hex offset to the pubkey bytes
      const len = Number(uint(ret.slice(off, off + 64)))         // its length prefix
      keys.push(('0x' + ret.slice(off + 64, off + 64 + len * 2)).toLowerCase())
    }
    if (keys.length === 0) throw new Error('The gate returned no members')
    // The active slots we found must reconcile with the gate's own memberCount; a
    // mismatch means the view is inconsistent (e.g. the block moved under us) and we
    // refuse it rather than verify against a partial roster.
    if (keys.length !== memberCount)
      throw new Error(`The gate shows ${keys.length} active members but reports memberCount ${memberCount}`)
    return { threshold, keys, block, memberCount }
  }

  return { committeeFromChain }
})()
