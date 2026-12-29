// Locks a key holder's half of the counting key with a passphrase, on their own device. The server only ever stores the locked form.
{
  const hex = b => Array.from(new Uint8Array(b), x => x.toString(16).padStart(2, '0')).join(''), bytes = h => Uint8Array.from(h.match(/../g), x => parseInt(x, 16)), ROUNDS = 310000
  async function stretch(pass, salt, rounds) { const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']); return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds }, k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']) }
  async function lock(secret, pass) {
    const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12)), k = await stretch(pass, salt, ROUNDS)
    return JSON.stringify({ v: 1, rounds: ROUNDS, salt: hex(salt), iv: hex(iv), box: hex(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, new TextEncoder().encode(secret))) })
  }
  async function unlock(locked, pass) {
    const l = JSON.parse(locked), k = await stretch(pass, bytes(l.salt), l.rounds)
    try { return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(l.iv) }, k, bytes(l.box))) } catch { throw new Error('That passphrase doesn’t open this key.') }
  }
  globalThis.Keys = { lock, unlock }
}
