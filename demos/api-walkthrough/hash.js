// SHA-256 and Keccak-256, written out so the page needs no library and works
// when it is opened straight from disk. Checked against known values in
// hash.test.mjs. For the demo only: use a maintained library in real code.
(function (root) {
  const utf8 = s => new TextEncoder().encode(s)
  const hex = b => Array.from(b, x => x.toString(16).padStart(2, '0')).join('')
  const unhex = h => Uint8Array.from((h.replace(/^0x/, '').match(/../g) || []), x => parseInt(x, 16))

  const primes = []
  for (let n = 2; primes.length < 64; n++) if (primes.every(p => n % p)) primes.push(n)
  const frac = x => ((x - Math.floor(x)) * 2 ** 32) | 0
  const K = primes.map(p => frac(Math.cbrt(p)))
  const H0 = primes.slice(0, 8).map(p => frac(Math.sqrt(p)))
  const rotr = (x, n) => (x >>> n) | (x << (32 - n))

  function sha256(bytes) {
    const h = H0.slice(), len = bytes.length
    const m = new Uint8Array(((len + 8) >> 6) * 64 + 64)
    m.set(bytes); m[len] = 0x80
    const view = new DataView(m.buffer)
    view.setUint32(m.length - 8, Math.floor(len / 2 ** 29)); view.setUint32(m.length - 4, len << 3)
    const w = new Int32Array(64)
    for (let off = 0; off < m.length; off += 64) {
      for (let i = 0; i < 16; i++) w[i] = view.getInt32(off + i * 4)
      for (let i = 16; i < 64; i++) {
        const a = w[i - 15], b = w[i - 2]
        w[i] = (w[i - 16] + (rotr(a, 7) ^ rotr(a, 18) ^ (a >>> 3)) + w[i - 7] + (rotr(b, 17) ^ rotr(b, 19) ^ (b >>> 10))) | 0
      }
      let [a, b, c, d, e, f, g, j] = h
      for (let i = 0; i < 64; i++) {
        const t1 = (j + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0
        const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0
        j = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0
      }
      ;[a, b, c, d, e, f, g, j].forEach((v, i) => { h[i] = (h[i] + v) | 0 })
    }
    return hex(h.flatMap(v => [v >>> 24, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]))
  }

  const M64 = (1n << 64n) - 1n
  const rotl = (x, n) => n ? ((x << BigInt(n)) | (x >> BigInt(64 - n))) & M64 : x
  const RC = []
  for (let r = 0, lfsr = 1; r < 24; r++) {
    let c = 0n
    for (let j = 0; j < 7; j++) {
      if (lfsr & 1) c |= 1n << BigInt(2 ** j - 1)
      lfsr = (lfsr << 1) ^ (lfsr & 0x80 ? 0x171 : 0)
    }
    RC.push(c)
  }

  function keccak256(bytes) {
    const rate = 136, m = new Uint8Array(Math.floor(bytes.length / rate) * rate + rate)
    m.set(bytes); m[bytes.length] ^= 0x01; m[m.length - 1] ^= 0x80
    let s = Array(25).fill(0n)
    for (let off = 0; off < m.length; off += rate) {
      for (let i = 0; i < rate / 8; i++) {
        let v = 0n
        for (let k = 7; k >= 0; k--) v = (v << 8n) | BigInt(m[off + i * 8 + k])
        s[i] ^= v
      }
      for (let r = 0; r < 24; r++) {
        const c = [0, 1, 2, 3, 4].map(x => s[x] ^ s[x + 5] ^ s[x + 10] ^ s[x + 15] ^ s[x + 20])
        s = s.map((v, i) => v ^ c[(i + 4) % 5] ^ rotl(c[(i + 1) % 5], 1))
        const b = Array(25)
        b[0] = s[0]
        for (let t = 0, x = 1, y = 0; t < 24; t++) {
          const nx = y, ny = (2 * x + 3 * y) % 5
          b[nx + 5 * ny] = rotl(s[x + 5 * y], ((t + 1) * (t + 2) / 2) % 64)
          x = nx; y = ny
        }
        s = b.map((v, i) => { const y = i - i % 5; return v ^ (~b[y + (i + 1) % 5] & M64 & b[y + (i + 2) % 5]) })
        s[0] ^= RC[r]
      }
    }
    const out = []
    for (let i = 0; i < 4; i++) for (let k = 0n; k < 8n; k++) out.push(Number((s[i] >> (8n * k)) & 255n))
    return hex(out)
  }

  // keccak256(abi.encode(uint256 jurisdictionId, bytes32 salt))
  const commitment = (bit, salt) => '0x' + keccak256(unhex(BigInt(bit).toString(16).padStart(64, '0') + salt.replace(/^0x/, '')))
  // sha256 of the canonical JSON array [salt, field name, value]; values here are strings
  const fingerprint = (salt, key, value) => sha256(utf8(JSON.stringify([salt, key, value])))

  root.Hash = { utf8, hex, unhex, sha256, keccak256, commitment, fingerprint }
})(globalThis)
