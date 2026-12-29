// The page: the steps, the receipt, the checks and the attempts to cheat.
{
  const $ = id => document.getElementById(id), { esc, TICKETS, DARK } = Stage, F = FairDraw
  const still = matchMedia('(prefers-reduced-motion: reduce)'), wait = ms => new Promise(r => setTimeout(r, still.matches ? Math.min(ms, 60) : ms))
  const clock = s => new Date(s * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).replace(/\s/g, '\u00a0')
  const day = s => new Date(s * 1000).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
  const nth = n => ['', 'First', 'Second', 'Third'][n] || `${n}th`
  const many = (n, one, more = one + 's') => `${n.toLocaleString()} ${n === 1 ? one : more}`
  const say = t => { $('status').textContent = t }
  const groups = h => h.match(/.{1,8}/g).join(' ')

  const EXAMPLES = [
    { id: 'raffle', label: 'Raffle', title: 'School fair raffle', pick: 1, names: 'Amara Obi\nBen Kowalski\nChloe Martin\nDev Patel\nElena Rossi\nFarid Haddad\nGrace Kim\nHugo Lindqvist\nIsla Murray\nJonah Weiss\nKeiko Mori\nLiam O’Brien\nMaya Singh\nNoah Dubois\nOlive Chen\nPedro Alves\nQuinn Harper\nRosa Jimenez\nSami Aalto\nTess Novak' },
    { id: 'order', label: 'Running order', title: 'Talent show running order', pick: 8, names: 'The Tap Dancers\nMr. Okafor’s Yo-yos\nGrade 5 Choir\nLena on Violin\nThe Unicyclists\nMagic by Milo\nTwo Left Feet\nGrandpa’s Accordion' },
    { id: 'volunteers', label: 'Volunteers', title: 'Saturday park clean-up', pick: 3, names: 'Aisha\nBruno\nCarmen\nDaniel\nEsther\nFinn\nGita\nHenrik\nImani\nJules\nKofi\nLucia' },
    { id: 'checks', label: 'Spot checks', title: 'Kitchens to inspect this week', pick: 2, names: 'Blue Door Diner\nCopper Kettle\nThe Noodle Stand\nHarvest Table\nLittle Lisbon\nNorth Star Grill\nOlive & Thyme\nPepper Pot\nRed Lantern\nSaffron House\nThe Pie Shop\nTwo Rivers Café' }
  ]
  const START = 'fair-draw-pending'
  const keep = { get() { try { return JSON.parse(localStorage.getItem(START)) } catch { return null } }, set(v) { try { v ? localStorage.setItem(START, JSON.stringify(v)) : localStorage.removeItem(START) } catch { } } }

  let step = 'names', form = { ...EXAMPLES[0] }, pending = null, receipt = null, shown = null, sent = '', cheat = null, tried = 0, problem = '', timer = null

  // ---------------------------------------------------------- the panel
  const entries = () => F.names(form.names)
  function limits() {
    const e = entries()
    if (e.length < 2) return 'Add at least two names.'
    if (e.length > F.MAX.entries) return `That’s ${e.length.toLocaleString()} names. This page takes up to ${F.MAX.entries.toLocaleString()}.`
    const long = e.find(x => x.length > F.MAX.name); if (long) return `“${long.slice(0, 24)}…” is too long. Keep each name under ${F.MAX.name} characters.`
    return ''
  }
  function namesPanel() {
    return `<h1>Pick a name.<br>Let everyone check it.</h1>
      <p class="intro">The XEQM Oracle’s members sign a random number together that no one can predict or rig on their own. Put some names in the drum and let the number choose.</p>
      <div class="chips" role="group" aria-label="Examples">${EXAMPLES.map(x => `<button type="button" id="ex-${x.id}" data-ex="${x.id}" aria-pressed="${form.id === x.id}">${x.label}</button>`).join('')}</div>
      <label class="field">What’s the draw for?<input id="title" maxlength="${F.MAX.title}" value="${esc(form.title)}" autocomplete="off"></label>
      <label class="field">Names, one on each line<textarea id="names" rows="6" spellcheck="false" autocomplete="off">${esc(form.names)}</textarea></label>
      <div class="row"><p id="count"></p><div class="stepper" role="group" aria-label="How many to pick"><span>Pick</span><button type="button" id="less" aria-label="Pick one fewer">−</button><output id="pick"></output><button type="button" id="more" aria-label="Pick one more">+</button></div></div>
      <p id="problem" class="problem" role="alert"></p>
      <div class="go"><button type="button" id="try" class="main">Try it now<small>${`Uses the last number, from ${clock(Oracle.state.last.timestamp)}`}</small></button>
      <button type="button" id="real">Draw for real<small id="real-when"></small></button></div>`
  }
  function waitingPanel() {
    const d = pending.d
    return `<h1>Locked. Now send everyone the code.</h1>
      <p class="intro">People need this <b>before</b> the number arrives. It’s how they’ll know the list didn’t change.</p>
      <div class="lockcode"><p>Lock code for <b>${esc(d.title)}</b><br>${many(d.entries.length, 'ticket')}, ${d.pick === d.entries.length ? 'all put in order' : many(d.pick, 'name') + ' to be picked'}</p><code>${groups(pending.lock)}</code></div>
      <div class="go"><button type="button" id="copy" class="main">Copy a message to send</button><button type="button" id="cancel">Cancel this draw</button></div>
      <p class="due"><span id="countdown"></span></p>
      <p class="note">You can close this page and come back. The draw is saved in this browser.</p>
      <p id="problem" class="problem" role="alert">${esc(problem)}</p>`
  }
  const drawingPanel = () => `<h1 id="drawing">The members are turning their keys.</h1><p class="intro" id="drawing-text"></p>`
  function donePanel() {
    const r = receipt, w = r.winners, all = r.pick === r.entries.length
    return `<h1>${w.length === 1 ? `${esc(w[0].name)} wins` : all ? 'Here’s the order' : `${esc(w.slice(0, 3).map(x => x.name).join(', '))}${w.length > 3 ? ` and ${w.length - 3} more` : ''}`}</h1>
      ${w.length > 1 ? `<ol class="winners">${w.slice(0, 12).map(x => `<li><b>${esc(x.name)}</b><span>ticket ${x.ticket}</span></li>`).join('')}</ol>${w.length > 12 ? `<p class="note">The receipt lists all ${w.length}.</p>` : ''}` : ''}
      <p class="intro">${F.isRehearsal(r) ? 'That was a rehearsal. The number was public before you locked the list, so it shows how a draw works but doesn’t prove this one was fair. For that, draw for real.' : `Round ${r.round} was signed at ${clock(r.oracle.timestamp)}, after you locked the list. Anyone with the lock code and the receipt can check the result.`}</p>
      <div class="go"><button type="button" id="see" class="main">Check the receipt</button><button type="button" id="again">Start a new draw</button></div>`
  }
  function show(next, focus = true) {
    step = next; clearInterval(timer)
    $('panel').innerHTML = { names: namesPanel, waiting: waitingPanel, drawing: drawingPanel, done: donePanel }[step]()
    if (step === 'names') counts()
    if (step === 'waiting') { countdown(); timer = setInterval(countdown, 1000) }
    if (focus) $('panel').focus({ preventScroll: true })
    boards()
  }
  // What to say under "Draw for real": when the beacon is signing, the next number's
  // due time; when the API is reachable but the beacon is paused, say so plainly; when
  // the Oracle can't be reached, say that. Never promise a number that won't come.
  function realWhen() {
    if (Oracle.state.signing) return `Uses the next number, due about ${clock(Oracle.next().due)}`
    if (Oracle.state.live) return 'The Oracle isn’t signing new numbers right now'
    return 'Needs a connection to the Oracle'
  }
  function counts() {
    const n = entries().length, p = form.pick = Math.max(1, Math.min(form.pick, Math.max(1, n)))
    $('count').textContent = many(n, 'ticket'); $('pick').textContent = n > 1 && p === n ? 'all' : p; $('less').disabled = p <= 1; $('more').disabled = p >= n
    const bad = limits(); $('problem').textContent = problem || bad; $('try').disabled = !!bad; $('real').disabled = !!bad || !Oracle.state.signing
    $('real-when').textContent = realWhen()
    Stage.tickets(n)
  }
  function boards() {
    const s = Oracle.state, r = step === 'waiting' ? pending.d.round : step === 'done' || step === 'drawing' ? receipt?.round ?? F.roundOf(s.last) : F.roundOf(s.last)
    const left = Math.max(0, Math.round(Oracle.dueAt(F.roundOf(s.last) + 1) - Date.now() / 1000))
    Stage.boards(step === 'waiting' ? ['Next number', s.open ? 'signing' : left ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : 'any time'] : ['Oracle round', String(r)], [`Keys turned`, `${Stage.lit} of ${Stage.members}`])
  }
  function countdown() {
    const due = Oracle.dueAt(pending.d.round), left = Math.round(due - Date.now() / 1000), el = $('countdown'); if (!el) return
    const s = Oracle.state.open && F.roundOf(Oracle.state.last) + 1 === pending.d.round
    const text = s ? `Round ${pending.d.round} is being signed now.` : left > 0 ? `Round ${pending.d.round} is due about ${clock(due)}, in ${left >= 60 ? many(Math.ceil(left / 60), 'minute') : 'under a minute'}.` : `Round ${pending.d.round} is due any minute now.`
    if (el.textContent !== text) el.textContent = text
    boards()
  }

  // ---------------------------------------------------------- drawing
  const details = round => ({ title: F.tidy(form.title) || 'Untitled draw', pick: form.pick, round, locked_at: Math.floor(Date.now() / 1000), entries: entries() })
  async function rehearse() {
    // Each rehearsal steps back one saved number, so trying again shows a different result.
    const pool = [Oracle.state.last, ...RECORDED.rounds.filter(o => F.roundOf(o) < F.roundOf(Oracle.state.last))], o = pool[tried++ % pool.length]
    await reveal(F.draw(details(F.roundOf(o)), o))
  }
  function lockIt() {
    const { round } = Oracle.next(), d = details(round); problem = ''
    pending = { d, lock: F.lockCode(d) }; keep.set(pending); Stage.locks([]); show('waiting'); say('The list is locked.')
  }
  async function reveal(r) {
    receipt = r; $('prize').hidden = true; Stage.cheer(false); Stage.hatch(false); show('drawing')
    const list = Oracle.list(), signed = list.map(a => r.oracle.signers.map(s => s.toLowerCase()).includes(a))
    $('drawing-text').textContent = `Round ${r.round}. At least ${Oracle.state.trusted.threshold} of ${list.length} must sign.`
    $('panel').scrollIntoView({ block: 'nearest' })
    if (Stage.lit < signed.filter(Boolean).length) { const from = Stage.lit; if (!from) Stage.locks([]); for (let i = 0, k = 0; i < signed.length; i++) if (signed[i]) { if (++k <= from) { Stage.turn(i, true); continue } Stage.locks(signed.map((s, j) => s && j <= i)); boards(); await wait(260) } }
    Stage.locks(signed); boards(); await wait(300)
    $('drawing').textContent = 'The drum is turning.'; await Stage.tumble(2.4)
    Stage.hatch(true); await wait(350)
    const w = r.winners[0], c = (w.ticket - 1) % 4, size = w.name.length > 22 ? 'long' : w.name.length > 13 ? 'mid' : ''
    $('prize').innerHTML = `<div class="stub">No.<b>${String(w.ticket).padStart(3, '0')}</b></div><div class="who ${size}"><span>${r.pick > 1 ? 'First out' : esc(r.title)}</span><b>${esc(w.name)}</b></div>`
    $('prize').style.setProperty('--t', TICKETS[c]); $('prize').style.setProperty('--td', DARK[c]); $('prize').hidden = false; Stage.cheer(true)
    await wait(500); shown = structuredClone(r); sent = r.lock; cheat = null
    show('done'); proof(); scores(); members(); say(`${r.winners.slice(0, 3).map(x => x.name).join(', ')} picked.`)
  }

  // ---------------------------------------------------------- the receipt
  const CHEATS = [
    ['add', 'Slip in an extra name', r => { r.entries.push('My best friend') }],
    ['swap', 'Swap the winner', r => { const i = r.entries.findIndex((_, k) => !r.winners.some(w => w.ticket === k + 1)); r.winners[0] = i < 0 ? { ...r.winners.at(-1) } : { ticket: i + 1, name: r.entries[i] } }],
    ['number', 'Change the number', r => { r.number = r.number.slice(0, -1) + (r.number.endsWith('7') ? '3' : '7') }],
    ['round', 'Use a luckier round', r => { const o = RECORDED.rounds.find(x => F.roundOf(x) !== r.round), again = F.draw(r, structuredClone(o)); Object.assign(r, { oracle: again.oracle, number: again.number, winners: again.winners }) }],
    ['signers', 'Get by with five signers', r => { r.oracle.signers = r.oracle.signers.slice(0, 5) }],
    ['relock', 'Change the list and lock it again', r => { const again = F.draw({ ...r, entries: [...r.entries.slice(0, -1), 'My best friend'] }, r.oracle); Object.assign(r, again) }]
  ]
  function paper(r, was) {
    const diff = (a, b) => (was && JSON.stringify(a) !== JSON.stringify(b) ? ' class="forged"' : ''), o = r.oracle, names = r.entries, cut = names.length > 14
    const row = (k, v, cls = '') => `<div${cls}><dt>${k}</dt><dd>${v}</dd></div>`
    const line = i => `<li value="${i + 1}"${diff(names[i], was?.entries[i])}>${esc(names[i])}</li>`
    return `<article class="paper" aria-label="Receipt"><h3>${esc(r.title)}</h3><p class="picked">${r.winners.slice(0, 12).map((w, i) => `<b${diff(w, was?.winners[i])}>${r.winners.length > 1 ? `${i + 1}. ` : ''}${esc(w.name)}</b>`).join('')}${r.winners.length > 12 ? `<span>and ${r.winners.length - 12} more</span>` : ''}</p>
      <dl>${row('Locked', day(r.locked_at), diff(r.locked_at, was?.locked_at))}${row('Oracle round', r.round, diff(r.round, was?.round))}${row('Signed', day(o.timestamp), diff(o.timestamp, was?.oracle.timestamp))}${row('Signed by', many(o.signers.length, 'member'), diff(o.signers, was?.oracle.signers))}
      ${row('Lock code', `<code>${esc(groups(r.lock))}</code>`, diff(r.lock, was?.lock))}${row('Oracle’s number', `<code>${esc(groups(r.number.replace(/^0x/, '')))}</code>`, diff(r.number, was?.number))}</dl>
      <details${cut ? '' : ' open'}><summary>${many(names.length, 'ticket')}</summary><ol>${names.slice(0, 400).map((_, i) => line(i)).join('')}</ol>${names.length > 400 ? `<p>and ${names.length - 400} more in the saved file</p>` : ''}</details></article>`
  }
  function proof() {
    if (!shown) {
      $('proof').innerHTML = `<div class="empty"><p>Your receipt prints here after a draw. Been sent one? Open it and check it yourself.</p>${opener()}</div>`; return
    }
    const answers = F.check(shown, Oracle.state.trusted, sent), bad = answers.filter(a => a.ok === false), open = answers.some(a => a.ok === null), was = cheat ? receipt : null
    $('proof').innerHTML = `<div class="desk"><div class="slip">${paper(shown, was)}${bad.length ? '<p class="void" aria-hidden="true">Void</p>' : ''}</div>
      <div class="answers"><p class="verdict ${bad.length ? 'no' : 'yes'}" id="verdict">${bad.length ? `Caught. ${bad.length === 1 ? 'One check fails' : `${bad.length} checks fail`}.` : open ? 'So far, so good. One question is still open.' : 'All six checks pass.'}</p>
      <ul class="checks">${answers.map(a => `<li class="${a.ok === null ? 'open' : a.ok ? 'yes' : 'no'}"><b>${a.title}</b><span class="mark">${a.ok === null ? 'Not checked' : a.ok ? 'Pass' : 'Fail'}</span><p>${esc(a.detail)}</p></li>`).join('')}</ul>
      <label class="field code-in">The lock code you were sent<input id="sent" value="${esc(sent)}" autocomplete="off" spellcheck="false" placeholder="Paste it here"></label>
      ${F.isRehearsal(shown) ? '<p class="note">This is a rehearsal receipt. Its number was already public when the list was locked, so passing these checks doesn’t prove the draw was fair.</p>' : ''}
      <h3>Now try to cheat</h3><div class="cheats">${CHEATS.map(([id, t]) => `<button type="button" id="cheat-${id}" data-cheat="${id}" aria-pressed="${cheat === id}">${t}</button>`).join('')}<button type="button" id="undo"${cheat ? '' : ' disabled'}>Put it back</button></div>
      <details class="raw"><summary>Edit the receipt yourself</summary><textarea id="raw" spellcheck="false" aria-label="The receipt’s contents" rows="12">${esc(JSON.stringify(shown, null, 2))}</textarea><p id="raw-problem" class="problem" role="alert"></p><button type="button" id="recheck">Check my version</button></details>
      <div class="file"><button type="button" id="save">Save the receipt</button><button type="button" id="print">Print it</button>${opener()}</div></div></div>`
  }
  const opener = () => '<label class="open-file">Open a receipt<input type="file" id="file" accept=".json,application/json"></label><p id="file-problem" class="problem" role="alert"></p>'
  function refocus(id) { proof(); $(id)?.focus({ preventScroll: true }) }

  // ---------------------------------------------------------- scores, members, code
  function scores() {
    const r = receipt; $('scores').hidden = !r; if (!r) return
    const all = F.rank(r.number, r.lock, r.entries), top = all.slice(0, Math.max(8, Math.min(r.pick, 12)))
    $('score-list').innerHTML = `<ol>${top.map((t, i) => `<li class="${i < r.pick ? 'win' : ''}"><span class="t" style="--t:${TICKETS[(t.ticket - 1) % 4]}">${t.ticket}</span><b>${esc(t.name)}</b><span class="bar"><i style="width:${(parseInt(t.score.slice(0, 8), 16) / 4294967295 * 100).toFixed(1)}%"></i></span><code>${t.score.slice(0, 8)}…</code></li>`).join('')}</ol>${all.length > top.length ? `<p class="note">The other ${all.length - top.length} tickets scored higher.</p>` : ''}`
  }
  function members() {
    const s = Oracle.state, o = receipt?.oracle || s.last, list = Oracle.list(), by = o.signers.map(x => x.toLowerCase())
    $('keys-text').textContent = `The Oracle has ${list.length} members today. Each is a computer run by an operator on the XEQM network, who locks up XEQM to take part. At least ${s.trusted.threshold} must sign, or there’s no number.`
    $('members').innerHTML = list.map((a, i) => `<li class="${by.includes(a) ? 'on' : ''}"><b>${i + 1}</b><code title="${a}">${a.slice(0, 8)}…${a.slice(-4)}</code><span>${by.includes(a) ? 'Signed' : 'Didn’t sign'}</span></li>`).join('')
    $('keys-note').textContent = `Signatures shown are for round ${F.roundOf(o)}. ${s.largest > 1 ? `${s.largest} of these seats share one payout address (the platform groups by payout address, not operator identity). ` : ''}${s.live ? 'This is live data.' : `The Oracle can’t be reached right now, so this is saved data from ${new Date(RECORDED.saved_at).toLocaleDateString([], { dateStyle: 'medium' })}.`}`
  }
  const CODE = [
    ['get', 'Get the number', 'One request. The answer holds the number, the signature and who signed.', () => `curl ${Oracle.API}/attestations/${Oracle.TYPE}/latest`],
    ['js', 'Draw in JavaScript', 'Load vendor/noble.min.js and draw.js from this demo. They work in a browser and in Node.', () => `const API = '${Oracle.API}'
const get = path => fetch(API + path).then(r => r.json())

// 1. Before the number exists: choose the round and lock the list.
const type = FairDraw.typeId(FairDraw.BEACON)
const last = FairDraw.roundFromApi(await get(\`/attestations/\${type}/latest\`))
const list = {
  title: 'School fair raffle', pick: 1,
  round: FairDraw.roundOf(last) + 1,
  locked_at: Math.floor(Date.now() / 1000),
  entries: ['Amara Obi', 'Ben Kowalski', 'Chloe Martin']
}
console.log('Send this to everyone:', FairDraw.lockCode(list))

// 2. About half an hour later: fetch that round, check who signed it, and draw.
const round = FairDraw.roundFromApi(await get(\`/attestations/\${type}/latest\`))
const [config, gate] = await Promise.all([get('/config'), get('/gate/members')])
const members = Object.fromEntries(gate.members
  .filter(m => m.gate_member_index !== null)
  .map(m => [m.oracle_address.toLowerCase(), m.bls_pubkey]))

if (FairDraw.roundOf(round) !== list.round) throw new Error('Not that round yet')
if (!FairDraw.checkRound(round, { ...config, members }).ok) throw new Error('Not signed properly')
console.log(FairDraw.draw(list, round).winners)`],
    ['py', 'Check in Python', 'Works out the lock code and the winners again with nothing but the standard library.', () => `import hashlib, json, sys

r = json.load(open(sys.argv[1], encoding="utf-8"))
sha = lambda b: hashlib.sha256(b).hexdigest()

text = json.dumps(["exiom-fair-draw-1", r["title"], r["pick"], r["round"], r["locked_at"], r["entries"]],
                  ensure_ascii=False, separators=(",", ":"))
print("List matches its lock code:", sha(text.encode()) == r["lock"])

seed = bytes.fromhex(r["number"][2:]) + bytes.fromhex(r["lock"])
scores = sorted((sha(seed + (i + 1).to_bytes(32, "big")), i + 1) for i in range(len(r["entries"])))
print("Number picks these tickets:", [t for _, t in scores[:r["pick"]]] == [w["ticket"] for w in r["winners"]])`],
    ['cli', 'Check a receipt', 'Runs all six checks from a terminal, with Node 20 or newer.', () => 'node check.mjs receipt.json <the lock code you were sent>']
  ]
  let tab = 'get'
  function code() {
    $('code-tabs').innerHTML = CODE.map(([id, t]) => `<button type="button" role="tab" id="code-${id}" data-code="${id}" aria-selected="${id === tab}" aria-controls="code-panel" tabindex="${id === tab ? 0 : -1}">${t}</button>`).join('')
    const [id, , note, text] = CODE.find(c => c[0] === tab); $('code-panel').setAttribute('aria-labelledby', 'code-' + id)
    $('code-panel').innerHTML = `<p>${note}</p><div class="block"><pre tabindex="0">${esc(text())}</pre><button type="button" id="copy-code">Copy</button></div>`
  }
  async function copy(button, text) { const was = button.textContent; try { await navigator.clipboard.writeText(text); button.textContent = 'Copied' } catch { button.textContent = 'Your browser blocked copying' } setTimeout(() => { button.textContent = was }, 1800) }

  // ---------------------------------------------------------- what the buttons do
  document.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return
    const on = {
      try: rehearse, real: lockIt, less: () => { form.pick--; counts() }, more: () => { form.pick++; counts() },
      copy: () => copy(b, `“${pending.d.title}” is locked. ${many(pending.d.entries.length, 'ticket')}, ${many(pending.d.pick, 'name')} to be picked.\nLock code: ${pending.lock}\nXEQM Oracle round ${pending.d.round} decides it, due about ${clock(Oracle.dueAt(pending.d.round))}.\nKeep this message. You can use the code to check the result.`),
      cancel: () => { pending = null; problem = ''; keep.set(null); show('names') },
      see: () => $('receipt-title').scrollIntoView({ behavior: still.matches ? 'auto' : 'smooth' }),
      again: () => { $('prize').hidden = true; Stage.cheer(false); Stage.hatch(false); Stage.locks([]); show('names') },
      undo: () => { cheat = null; shown = structuredClone(receipt); refocus('receipt-title') },
      recheck: () => { try { shown = F.parse($('raw').value); cheat = 'own'; proof(); $('verdict').scrollIntoView({ block: 'center', behavior: still.matches ? 'auto' : 'smooth' }); say($('verdict').textContent) } catch (x) { $('raw-problem').textContent = x.message } },
      save: () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(shown, null, 1)], { type: 'application/json' })); a.download = `receipt ${shown.title.replace(/[^\p{L}\p{N} -]/gu, '').trim().slice(0, 40) || 'draw'}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000) },
      print: () => window.print(), 'copy-code': () => copy(b, CODE.find(c => c[0] === tab)[3]())
    }[b.id]
    if (on) return on()
    if (b.dataset.ex) { form = { ...EXAMPLES.find(x => x.id === b.dataset.ex) }; problem = ''; show('names', false); $(b.id).focus() }
    if (b.dataset.cheat) { shown = structuredClone(receipt); cheat = b.dataset.cheat; CHEATS.find(c => c[0] === cheat)[2](shown); refocus(b.id); say($('verdict').textContent) }
    if (b.dataset.code) { tab = b.dataset.code; code(); $(b.id).focus() }
  })
  $('code-tabs').addEventListener('keydown', e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); const i = CODE.findIndex(c => c[0] === tab); tab = CODE[(i + d + CODE.length) % CODE.length][0]; code(); $('code-' + tab).focus() } })
  document.addEventListener('input', e => {
    if (e.target.id === 'title') form.title = e.target.value
    if (e.target.id === 'names') { form.names = e.target.value; form.id = null; problem = ''; for (const b of document.querySelectorAll('[data-ex]')) b.setAttribute('aria-pressed', 'false'); counts() }
  })
  document.addEventListener('change', async e => {
    if (e.target.id === 'sent') { sent = e.target.value; refocus('sent') }
    if (e.target.id === 'file' && e.target.files[0]) {
      try {
        const f = e.target.files[0]; if (f.size > 2e6) throw new Error('This file is too big to be a receipt.')
        receipt = F.parse(await f.text()); shown = structuredClone(receipt); sent = ''; cheat = null; proof(); scores(); members(); $('sent').focus()
      } catch (x) { $('file-problem').textContent = x.message }
    }
  })

  // ---------------------------------------------------------- keeping up with the Oracle
  async function settle() {
    if (step !== 'waiting' || !pending) return
    const { d } = pending; let o
    try { o = await Oracle.find(d.round) } catch (x) { if (x.message !== 'missing') return; return voided(`Round ${d.round} was never signed, or it’s too old to look up. Lock the list again for a new round.`) }
    if (!o || step !== 'waiting') return
    keep.set(null); pending = null
    if (o.timestamp <= d.locked_at) return voided('The members had already started on that round when you locked the list. Lock it again for the next one.')
    await reveal(F.draw(d, o))
  }
  function voided(text) { pending = null; keep.set(null); problem = text; show('names'); say(text) }
  async function tick() {
    let next = 60000
    try {
      await Oracle.refresh()
      const due = Oracle.dueAt(F.roundOf(Oracle.state.last) + 1) - Date.now() / 1000
      if (step === 'waiting') {
        next = due < 150 ? 5000 : 20000
        const now = Oracle.state.open && F.roundOf(Oracle.state.last) + 1 === pending.d.round
        if (now) Stage.locks(Array.from({ length: Stage.members }, (_, i) => i < Oracle.state.open.signed))
        countdown(); await settle()
      }
      if (step === 'names') { $('real').disabled = !!limits() || !Oracle.state.signing; $('real-when').textContent = realWhen(); $('try').querySelector('small').textContent = `Uses the last number, from ${clock(Oracle.state.last.timestamp)}`; boards() }
      if (!receipt) members()
    } catch { next = 30000; if (!Oracle.state.live) members() }
    setTimeout(tick, next)
  }

  Stage.mount($('stage'), Oracle.list().length)
  const saved = keep.get()
  if (saved?.d && saved.lock === F.lockCode(saved.d)) { pending = saved; form = { id: null, title: saved.d.title, pick: saved.d.pick, names: saved.d.entries.join('\n') }; Stage.tickets(saved.d.entries.length); show('waiting', false) } else show('names', false)
  proof(); members(); code()
  Oracle.members().catch(() => { }).then(() => { if (Oracle.list().length !== Stage.members) { Stage.mount($('stage'), Oracle.list().length); Stage.tickets(entries().length) } tick() })
}
