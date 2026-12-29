// Shared pieces: API access, recorded answers, code samples and drawing JSON.
(function (root) {
  const API = 'https://api.exiom.network'
  const $ = id => document.getElementById(id)
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
  const rand = n => Hash.hex(crypto.getRandomValues(new Uint8Array(n)))
  const uuid = () => { const h = rand(16); return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20)}` }
  const iso = ms => new Date(ms).toISOString()
  const day = t => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
  const clock = t => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  const b64 = u => btoa(String.fromCharCode(...u))
  const b64url = u => b64(u).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  // Canonical JSON: keys sorted at every level.
  const jcs = v => Array.isArray(v) ? `[${v.map(jcs).join(',')}]` : v && typeof v === 'object' ? `{${Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + jcs(v[k])).join(',')}}` : JSON.stringify(v)
  const base58 = bytes => { const A = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'; let n = BigInt('0x' + Hash.hex(bytes)), s = ''; while (n > 0n) { s = A[Number(n % 58n)] + s; n /= 58n } for (const b of bytes) { if (b) break; s = '1' + s } return s }

  const P = { mask: '/v1/oracle/mask/onchain', jur: '/v1/jurisdictions', policies: '/v1/verification/policies', cap: '/v1/verification/capability', config: '/v1/oracle/config', contracts: '/v1/contracts', signer: '/v1/compliance/signer' }
  const data = { ...RECORDED.answers }, liveAt = {}
  const duty = () => `/v1/oracle/duties/${encodeURIComponent(data[P.mask].duty_id)}`
  const shape = {
    [P.mask]: a => /^0x[0-9a-f]{64}$/i.test(a.mask) && a.duty_id != null,
    [P.jur]: a => Array.isArray(a.jurisdictions) && a.jurisdictions.length > 1,
    [P.policies]: a => Array.isArray(a.policies),
    [P.config]: a => a.threshold > 0 && a.member_count > 0,
  }
  async function call(path, body) {
    const r = await fetch(API + path, { signal: AbortSignal.timeout(9000), ...(body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) })
    const json = await r.json()
    if (!body && r.ok && (!shape[path] || shape[path](json))) { data[path] = json; liveAt[path] = Date.now() }
    return { status: r.status, body: json }
  }
  const src = path => liveAt[path] ? ['live', `Live answer, fetched at ${clock(liveAt[path])}`] : ['recorded', `Recorded answer, ${day(RECORDED.at)}`]
  const SIM = ['simulated', 'Simulated. The real call needs a key, and the ids and signatures here are made up.']
  const badge = ([kind, text]) => `<span class="src ${kind}">${esc(text)}</span>`

  // ------------------------------------------------------------ JSON and code
  function json(v, hot = [], ind = 0) {
    const pad = '  '.repeat(ind + 1), end = '  '.repeat(ind)
    if (Array.isArray(v)) return v.length ? `[\n${v.map(x => pad + json(x, hot, ind + 1)).join(',\n')}\n${end}]` : '[]'
    if (v && typeof v === 'object') {
      const e = Object.entries(v)
      return e.length ? `{\n${e.map(([k, x]) => { const t = `<i>"${esc(k)}"</i>: ${json(x, hot, ind + 1)}`; return pad + (hot.includes(k) ? `<mark>${t}</mark>` : t) }).join(',\n')}\n${end}}` : '{}'
    }
    return `<b>${esc(JSON.stringify(v))}</b>`
  }
  const js = (v, ind = 0) => JSON.stringify(v, null, 2).replace(/"([A-Za-z_]\w*)":/g, '$1:').replace(/"((?:[^"\\]|\\.)*)"/g, (m, x) => x.includes("'") ? m : `'${x}'`).replace(/\n/g, '\n' + ' '.repeat(ind))
  const py = (v, ind = 0) => JSON.stringify(v, null, 4).replace(/: true/g, ': True').replace(/: false/g, ': False').replace(/: null/g, ': None').replace(/\n/g, '\n' + ' '.repeat(ind))
  const LANGS = [['ts', 'TypeScript'], ['py', 'Python'], ['curl', 'curl']]
  function code(c, lang) {
    if (c.code) return c.code
    const url = API + c.path, post = c.method !== 'GET', idem = c.key && post
    if (lang === 'curl') return [`curl ${post ? `-X ${c.method} ` : ''}${url}`, ...(c.key ? ['-H "X-XEQM-Api-Key: $EXIOM_API_KEY"'] : []), ...(c.body ? ['-H "Content-Type: application/json"'] : []), ...(idem ? ['-H "Idempotency-Key: $(uuidgen)"'] : []), ...(c.body ? [`-d '${JSON.stringify(c.body).replace(/'/g, "'\\''")}'`] : [])].join(' \\\n  ')
    if (lang === 'py') {
      const h = [...(c.key ? ['"X-XEQM-Api-Key": os.environ["EXIOM_API_KEY"]'] : []), ...(idem ? ['"Idempotency-Key": str(uuid.uuid4())'] : [])]
      return `import ${[...(c.key ? ['os'] : []), ...(idem ? ['uuid'] : []), 'requests'].join(', ')}\n\nr = requests.${c.method.toLowerCase()}(\n    "${url}",\n${h.length ? `    headers={${h.length > 1 ? '\n        ' + h.join(',\n        ') + ',\n    ' : h[0]}},\n` : ''}${c.body ? `    json=${py(c.body, 4)},\n` : ''}    timeout=20,\n)\nanswer = r.json()`
    }
    const h = [...(c.key ? ["'X-XEQM-Api-Key': process.env.EXIOM_API_KEY!"] : []), ...(c.body ? ["'Content-Type': 'application/json'"] : []), ...(idem ? ["'Idempotency-Key': crypto.randomUUID()"] : [])]
    return post || h.length ? `const r = await fetch('${url}', {\n${post ? `  method: '${c.method}',\n` : ''}${h.length ? `  headers: {\n    ${h.join(',\n    ')},\n  },\n` : ''}${c.body ? `  body: JSON.stringify(${js(c.body, 2)}),\n` : ''}})\nconst answer = await r.json()` : `const r = await fetch('${url}')\nconst answer = await r.json()`
  }

  root.Core = { API, $, esc, rand, uuid, iso, day, clock, b64, b64url, jcs, base58, P, data, liveAt, duty, call, src, SIM, badge, json, code, LANGS, HOUR: 3600e3 }
})(globalThis)
