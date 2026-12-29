// Puts the town, the scenes and the idea mixer on the page.
{
  const { $, esc, json, code, badge, LANGS, data, P, duty, call, src, API } = Core
  const scenes = Object.fromEntries(Scenes.all.map(x => [x.id, x]))
  const still = matchMedia('(prefers-reduced-motion: reduce)')
  let now = scenes[location.hash.slice(1)] ? location.hash.slice(1) : 'concert'
  let lang = 'ts', buyer = null, opened = null
  const tab = Object.fromEntries(Scenes.all.map(x => [x.id, 0])), replies = {}
  const icon = n => `<svg class="icon" viewBox="-36 -36 72 72" aria-hidden="true">${Art.ICON[n]}</svg>`

  // ---------------------------------------------------------- the town
  function drawTown() {
    const d = data[duty()]
    $('town').innerHTML = Art.town({ open: Scenes.list().filter(c => Scenes.isOpen(c.bit)).map(c => c.bit), total: Scenes.list().length + 1, signed: d.signatures, signers: d.committee_size })
    $('town-note').textContent = `Real data in this picture: each lit window in the share office is one of the ${Scenes.list().filter(c => Scenes.isOpen(c.bit)).length} countries open ${Scenes.mask.edited === null ? 'today' : 'on your edited list'}, and each glowing buoy is one of the ${d.signatures} signers behind that list. ${src(P.mask)[1]}.`
  }
  $('town').addEventListener('click', e => { const g = e.target.closest('[data-go]'); if (g) go(g.dataset.go, true) })
  $('places').innerHTML = Scenes.all.map(x => `<a href="#${x.id}" id="to-${x.id}">${icon(x.icon)}<span>${x.place}</span></a>`).join('')

  function go(id, scroll) {
    now = id
    if (location.hash !== '#' + id) history.replaceState(null, '', '#' + id)
    drawScene(true)
    if (scroll) $('stage').scrollIntoView({ behavior: still.matches ? 'auto' : 'smooth' })
  }
  $('places').addEventListener('click', e => { const a = e.target.closest('a'); if (a) { e.preventDefault(); go(a.hash.slice(1), true) } })
  addEventListener('hashchange', () => { const id = location.hash.slice(1); if (scenes[id]) go(id, true) })

  // ---------------------------------------------------------- a scene
  const best = { concert: 2, post: 3, robot: 1, cafe: 2, shares: 99, light: 0 }
  function drawScene(controls, keep) {
    const x = scenes[now], s = x.state
    for (const y of Scenes.all) $('to-' + y.id).setAttribute('aria-current', String(y.id === now))
    if ($('scene-title').textContent !== x.title) { $('scene-title').textContent = x.title; $('scene-text').textContent = x.text; $('more').innerHTML = x.more.map(m => `<li>${esc(m)}</li>`).join('') }
    if (controls) { $('controls').innerHTML = x.controls(s); if (keep) $(keep)?.focus({ preventScroll: true }) }
    $('art').innerHTML = x.art(s)
    const o = x.outcome(s), w = $('art').querySelector('.walker')
    if (w) {
      // A new buyer, or one who no longer gets as far, starts again from the left, so nobody walks backwards.
      const to = w.style.getPropertyValue('--x'), from = buyer?.who === s.who && parseFloat(to) >= parseFloat(buyer.x) ? buyer.x : '-50px'
      if (buyer && from !== to && !still.matches) { w.style.setProperty('--x', from); w.getBoundingClientRect(); requestAnimationFrame(() => w.style.setProperty('--x', to)) }
      buyer = { who: s.who, x: to }
    }
    // The letter slides out when the envelope opens, and not again with every key.
    if (o.ok && opened === now) $('art').querySelector('.rise')?.classList.remove('rise')
    opened = o.ok ? now : null
    $('outcome').textContent = o.text; $('outcome').className = 'outcome ' + (o.ok ? 'ok' : 'no')
    drawCalls()
  }
  let shownCalls = []
  function drawCalls() {
    const x = scenes[now]; shownCalls = x.calls(x.state)
    const i = tab[now] = Math.min(tab[now], shownCalls.length - 1), c = shownCalls[i], r = replies[now + i]
    $('call-tabs').innerHTML = shownCalls.map((y, k) => `<button type="button" role="tab" id="call-${k}" data-call="${k}" aria-controls="call" aria-selected="${k === i}" tabindex="${k === i ? 0 : -1}" class="${y.status >= 400 ? 'bad' : ''}"><i>${k + 1}</i>${esc(y.name)}</button>`).join('')
    const langs = c.code ? '' : `<div class="langs" role="group" aria-label="Language">${LANGS.map(([k, t]) => `<button type="button" id="lang-${k}" data-lang="${k}" aria-pressed="${k === lang}">${t}</button>`).join('')}</div>`
    $('call').setAttribute('aria-labelledby', 'call-' + i)
    $('call').innerHTML = `<p class="say">${esc(c.say)}</p>
      <div class="bar">${c.path ? `<p class="req"><b>${c.method}</b> <code>${esc(c.path.replace(/(did:xeqm:.{6})[^/]+/, '$1…').replace(/([0-9a-f]{8})-[0-9a-f-]{27}/g, '$1…'))}</code></p>` : '<p class="req"><b>On your side</b></p>'}<div class="tools">${langs}<button type="button" class="copy" id="copy">Copy</button></div></div>
      <div class="block"><pre class="code" tabindex="0">${esc(sample(c))}</pre></div>
      <p class="stat ${c.status >= 400 ? 'bad' : ''}">${c.path ? `${c.status >= 400 ? 'Refused' : 'Answer'}, HTTP ${c.status}` : 'Result'}</p>
      <div class="block"><pre tabindex="0">${c.path ? c.res === null ? '<i>No content. It worked.</i>' : json(c.res, c.hot) : json(c.answer)}</pre></div>
      ${badge(c.src)}
      <div class="asks">${c.ask ? '<button type="button" id="ask">Ask the real API</button>' : ''}${c.refresh ? '<button type="button" id="refresh">Fetch it again</button>' : ''}${now === 'concert' && localKey ? '<button type="button" id="real">Run all three with your key</button>' : ''}</div>
      <div id="reply" role="status">${r || ''}</div>`
  }
  const sample = c => {
    if (!c.cap) return code(c, lang)
    return code({ ...c, key: true }, lang).replace(/'X-XEQM-Api-Key': process\.env\.EXIOM_API_KEY!/, "'X-XEQM-Cap-Token': badge.token").replace(/"X-XEQM-Api-Key": os\.environ\["EXIOM_API_KEY"\]/, '"X-XEQM-Cap-Token": badge["token"]').replace('X-XEQM-Api-Key: $EXIOM_API_KEY', 'X-XEQM-Cap-Token: $BADGE').replace(/^import os, /, 'import ')
  }
  const forget = () => { for (const k in replies) delete replies[k] }
  function changed(e) {
    const x = scenes[now], t = e.target
    if (e.type === 'input' && t.tagName !== 'TEXTAREA') return
    if (e.type === 'change' && t.tagName === 'TEXTAREA') return
    x.read(x.state, t); forget(); tab[now] = best[now]; scenes.concert.real = null
    drawScene(t.tagName !== 'TEXTAREA', t.id)
  }
  $('controls').addEventListener('change', changed); $('controls').addEventListener('input', changed)
  $('controls').addEventListener('click', e => { const b = e.target.closest('button'), x = scenes[now]; if (b && x.press?.(x.state, b)) { drawScene(true, b.id); drawTown() } })
  $('call-tabs').addEventListener('click', e => { const b = e.target.closest('[data-call]'); if (b) { tab[now] = +b.dataset.call; drawCalls(); $('call-' + tab[now]).focus() } })
  $('call-tabs').addEventListener('keydown', e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); tab[now] = (tab[now] + d + shownCalls.length) % shownCalls.length; drawCalls(); $('call-' + tab[now]).focus() } })
  $('call').addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return
    const c = shownCalls[tab[now]], where = now + tab[now]
    if (b.dataset.lang) { lang = b.dataset.lang; drawCalls(); $('lang-' + lang).focus() }
    if (b.id === 'copy') copy(b, sample(c))
    if (b.id === 'refresh') { b.disabled = true; b.textContent = 'Fetching'; try { await call(c.refresh) } catch { replies[where] = '<p class="src recorded">The API couldn’t be reached from here, so this is still the recorded answer.</p>' } drawAll() }
    if (b.id === 'ask') {
      b.disabled = true; b.textContent = 'Asking'
      try { const r = await call(c.path, c.body); replies[where] = `<p class="say">${esc(r.body.valid === false ? c.ask : 'The real API answered:')}</p><div class="block"><pre>${json(r.body, ['valid', 'reason'])}</pre></div>${badge(['live', `Live answer, HTTP ${r.status}, fetched at ${Core.clock(Date.now())}`])}` }
      catch { replies[where] = '<p class="src recorded">The API couldn’t be reached from here. Open this page from your computer to try it.</p>' }
      drawCalls()
    }
    if (b.id === 'real') runReal(b)
  })
  async function copy(b, text) { const was = b.textContent; try { await navigator.clipboard.writeText(text); b.textContent = 'Copied' } catch { b.textContent = 'Blocked by the browser' } setTimeout(() => { b.textContent = was }, 1500) }

  // ---------------------------------------------------------- your own key, through serve.mjs
  let localKey = false, issued = null
  async function local(path, body) {
    const r = await fetch('/exiom' + path, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Demo': '1' }, body: JSON.stringify(body) })
    const j = await r.json(); if (!r.ok) throw new Error(j.detail || `HTTP ${r.status}`); return { status: r.status, body: j }
  }
  async function runReal(b) {
    const x = scenes.concert, [c1, c2] = x.calls(x.state)
    b.disabled = true; b.textContent = 'Running'
    try {
      issued ??= await local('/v1/credentials', c1.body)
      if (!c2) throw new Error('Reveal at least one fact first')
      const shown = await local(`/v1/credentials/${issued.body.credential_id}/present`, { ...c2.body, nonce: Core.uuid() })
      const p = structuredClone(shown.body); if (x.state.copied) for (const f of p.disclosed) if (f.key === 'over_18') f.salt = Core.rand(16)
      x.real = [issued, shown, await local('/v1/credential-presentations/verify', { presentation: p }), p]; tab.concert = 2
    } catch (err) { replies['concert' + tab.concert] = `<p class="src recorded">It didn’t work: ${esc(err.message)}</p>` }
    drawScene()
  }
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) fetch('/exiom/status').then(r => r.json()).then(j => { localKey = j.key === true; if (localKey) { $('own-key').textContent = 'Your key is connected. Open the concert hall and choose “Run all three with your key”.'; drawCalls() } }).catch(() => {})

  // ---------------------------------------------------------- the idea mixer
  let pair = ['badge', 'letter']
  function drawMix() {
    const [a, b] = pair, idea = Ideas.get(a, b), A = Ideas.BLOCKS[a], B = Ideas.BLOCKS[b]
    $('blocks').innerHTML = Object.entries(Ideas.BLOCKS).map(([k, x]) => `<button type="button" id="mix-${k}" data-block="${k}" aria-pressed="${pair.includes(k)}">${icon(k)}<b>${x.name}</b><span>${x.does}</span></button>`).join('')
    $('idea-pic').innerHTML = `<svg viewBox="0 0 300 150" aria-hidden="true"><path d="M95 75h110" class="wire"/><g transform="translate(80 75) scale(1.5)" class="icon">${Art.ICON[a]}</g><g transform="translate(220 75) scale(1.5)" class="icon">${Art.ICON[b]}</g><circle cx="150" cy="75" r="15" class="plus"/><path d="M150 67v16M142 75h16" class="cross"/></svg>`
    $('idea-title').textContent = idea[0]; $('idea-text').textContent = idea[1]
    $('idea-see').innerHTML = `See each half working: <a href="#${A.scene}">${scenes[A.scene].place}</a> and <a href="#${B.scene}">${scenes[B.scene].place}</a>`
    $('idea-code').textContent = mixCode()
  }
  const mixCode = () => { const needs = pair.includes('letter') ? "import sealedbox from 'tweetnacl-sealedbox-js'\n\n" : ''; return `${needs}${Ideas.HELPER}\n\n${pair.map(k => Ideas.BLOCKS[k].code).join('\n\n')}` }
  $('blocks').addEventListener('click', e => { const b = e.target.closest('[data-block]'); if (!b) return; const k = b.dataset.block; if (pair.includes(k)) return; pair = [pair[1], k]; drawMix(); $('mix-' + k).focus() })
  $('surprise').addEventListener('click', () => {
    const all = Object.keys(Ideas.IDEAS).filter(k => k !== [...pair].sort().join('+')), n = crypto.getRandomValues(new Uint32Array(1))[0] % all.length
    pair = all[n].split('+'); drawMix()
  })
  $('copy-idea').addEventListener('click', e => copy(e.target, mixCode()))

  // ---------------------------------------------------------- open endpoints
  const OPEN = () => [[P.mask, 'The country list on the blockchain'], [P.jur, 'What each position in it means'], [duty(), 'Who signed the list'], [P.policies, 'Checking policies'], [P.cap, 'Possible outcomes'], [P.config, 'Signing rules'], [P.contracts, 'Contract addresses'], [P.signer, 'Who signs claims']]
  function drawOpen(note) {
    const was = $('ep').value; $('ep').innerHTML = OPEN().map(([p, t]) => `<option value="${esc(p)}">${esc(t)}</option>`).join(''); if (OPEN().some(([p]) => p === was)) $('ep').value = was
    const p = $('ep').value; $('ep-out').innerHTML = `<p class="req"><b>GET</b> <code>${esc(p)}</code></p><div class="block"><pre tabindex="0">${json(data[p])}</pre></div>${note ? `<p class="src recorded">${note}</p>` : badge(src(p))}`
  }
  $('ep').addEventListener('change', () => drawOpen())
  $('send').addEventListener('click', async () => { const p = $('ep').value; $('send').disabled = true; let note = ''; try { await call(p) } catch { note = 'The API couldn’t be reached from here. This is the recorded answer.' } $('send').disabled = false; drawAll(); drawOpen(note) })

  // ---------------------------------------------------------- start
  function drawAll() { drawTown(); if (!$('controls').contains(document.activeElement)) drawScene(true); else drawScene(); drawOpen() }
  drawTown(); drawScene(true); drawMix(); drawOpen()
  ;(async () => {
    const got = await Promise.allSettled([P.mask, P.jur, P.policies, P.config].map(p => call(p)))
    if (got.every(r => r.status === 'rejected')) return
    try { await call(duty()) } catch { /* the recorded round stays */ }
    if (!data[duty()]?.committee) { data[P.mask] = RECORDED.answers[P.mask]; delete Core.liveAt[P.mask] }
    drawAll()
  })()
}
