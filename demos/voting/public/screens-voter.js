// The voter's own screens: the ID card, registering, voting and the receipt.
import { $, $$, html, app, api, get, post, route, on, go, draw, toast, store, work, sure, save, n, many, date, stamp, when, join, Problem } from './app.js'
import { oval, chip, standing } from './parts.js'

const key = (what, extra = '') => `${what}:${extra ? extra + ':' : ''}${app.me.id}`, wallet = () => store.read(key('wallet'))
const yes = v => (v === true ? 'Yes' : v === false ? 'No' : v)
/** Turns the card's field names into plain questions. */
function plain(k) { const a = /^age_over_(\d+)$/.exec(k), r = /^resident_(\d+)_days$/.exec(k); return a ? `${a[1]} or older` : r ? `Lived here ${r[1]} days or more` : { full_name: 'Name', birth_date: 'Birthday', street_address: 'Address', moved_in: 'Moved in', state: 'State', county: 'County', citizen: 'Citizen', person: 'Person number', age_band: 'Age group' }[k] || k }
const value = (k, v) => (k === 'person' ? `${String(v).slice(0, 8)}…` : yes(v))
/** The card, drawn with everything that isn't being shown blacked out. */
export function idCard(card, showing) {
  const f = Object.fromEntries(card.disclosures.map(d => [d.key, d.value])), rows = ['full_name', 'birth_date', 'street_address', 'moved_in', 'state', 'county', 'citizen', ...Object.keys(f).filter(k => /^(age_over|resident)_/.test(k)).filter(k => !showing || showing.includes(k)), 'person', 'age_band']
  return html`<div class="idcard"><header><b>${f.state} identity office</b><span>Digital ID card</span></header><dl>${rows.map(k => { const seen = !showing || showing.includes(k); return html`<div class="${seen ? '' : 'hidden'}"><dt>${plain(k)}</dt><dd>${seen ? value(k, f[k]) : html`<span class="black">Not shown</span>`}</dd></div>` })}</dl><footer>Good until ${date(new Date(card.envelope.expires_at) / 1000)}</footer></div>`
}

route('/vote', async () => {
  if (!app.me) throw new Problem('Sign in as a voter to vote.', 401); if (app.me.role !== 'voter') throw new Problem('Only voters have ballots. Your job here is to run elections.', 403)
  const [{ registration: r, elections }, office] = await Promise.all([get('/voter'), get('/office/me')]), w = wallet(), good = w && office.home?.card?.card_id === w.card.envelope.credential_id && new Date(w.card.envelope.expires_at) > new Date()
  const place = office.home ? (await get('/public/home')).states.find(s => s.id === office.home.state_id) : null, old = r && r.expires < Date.now() / 1000
  return { title: 'Your vote', color: r ? undefined : place?.color, body: html`<h1>Hello, ${app.me.name.split(' ')[0]}</h1><ol class="steps">
    <li class="${good ? 'done' : ''}"><h2>Get your ID card</h2>${good ? html`<p>Your card is on this device. Only you can see what’s on it.</p><details><summary>See your card</summary>${idCard(w.card)}<p class="row"><a class="button plain" href="#/office">Change your details</a></p></details>` : html`<p>${w ? 'The card on this device has been replaced or has expired.' : 'The identity office checks who you are and puts a card on this device.'}</p><p class="row"><a class="button" href="#/office">Go to the identity office</a></p>`}</li>
    <li class="${r?.status === 'active' && !old ? 'done' : ''}"><h2>Register to vote</h2>${r ? html`<p>${chip(r.status)} You’re registered in <b>${r.county}, ${r.state}</b>. Your number is ${r.number}.</p>${r.status === 'suspended' ? html`<p class="answer no">${r.reason} ${/^Spot check/.test(r.reason) ? 'Get a new card and show it again to clear this.' : 'Talk to your county clerk.'}</p>` : ''}${good ? html`<p class="row"><a class="button plain" href="#/register">Show your card again</a>${r.status === 'active' ? html`<button class="plain" data-do="unregister">Cancel your registration</button>` : ''}</p>` : ''}` : good ? html`<p>Show a few yes-or-no facts from your card. Your name, birthday and address stay with you.</p><p class="row"><a class="button" href="#/register">Register in ${place?.name}</a></p>` : html`<p>You need your card first.</p>`}</li>
    <li><h2>Vote</h2>${!r ? html`<p>Your elections will show up here.</p>` : !elections.length ? html`<p>There are no elections in ${r.state} right now.</p>` : html`<ul class="list">${elections.map(e => { const got = store.read(key('receipt', e.id)), started = store.read(key('ballot', e.id)); return html`<li><a class="lead" href="#/election/${e.id}">${e.title}</a>${chip(e.status)}<span class="soft">${standing(e)}</span>${got ? html`<p><b>You voted.</b> <a href="#/receipt/${e.id}">See your receipt</a></p>` : e.status !== 'open' ? '' : e.collected && !started ? html`<p>You collected your ballot for this election on another device or browser. Finish it there.</p>` : r.status === 'active' ? html`<p class="row"><a class="button" href="#/ballot/${e.id}">${started ? 'Finish voting' : 'Vote now'}</a></p>` : ''}</li>` })}</ul>`}</li></ol>` }
})
on({ unregister: async () => { if (await sure('Cancel your registration?', 'You won’t be able to vote until you register again. Ballots you’ve already cast still count.', 'Cancel my registration')) { await post('/voter/cancel'); toast('Registration cancelled'); draw() } } })

// ---------------------------------------------------------- the identity office
route('/office', async () => {
  if (app.me?.role !== 'voter') throw new Problem('Sign in as a voter first.', 401)
  const [{ home: h, live }, { states }] = await Promise.all([get('/office/me'), get('/public/home')]), places = states.filter(s => s.status === 'active'), today = new Date().toISOString().slice(0, 10)
  return { title: 'Identity office', color: 'none', body: html`<p class="crumb"><a href="#/vote">Your vote</a></p><h1>Identity office</h1><p class="lede">This is a separate organisation from the voting system, with its own records. It’s the only one that sees these details.</p>
    <form data-do="card" class="narrow"><label class="field"><span>Full name</span><input name="full_name" required maxlength="80" value="${h?.full_name || ''}" autocomplete="off"></label><label class="field"><span>Birthday</span><input name="birth_date" type="date" required max="${today}" value="${h?.birth_date || ''}"></label><label class="field"><span>Street address</span><input name="street" required maxlength="120" value="${h?.street || ''}" autocomplete="off"></label>
      <label class="field"><span>County</span><select name="county_id" required><option value="">Choose</option>${places.map(s => html`<optgroup label="${s.name}">${s.counties.map(c => html`<option value="${c.id}" ${h?.county_id === c.id ? 'selected' : ''}>${c.name}, ${s.name}</option>`)}</optgroup>`)}</select></label><label class="field"><span>Date you moved in</span><input name="moved_in" type="date" required max="${today}" value="${h?.moved_in || ''}"></label><label class="tick"><input type="checkbox" name="citizen" ${h?.citizen ? 'checked' : ''}><span>I’m a citizen</span></label>
      <p class="soft">A real office would check your documents. This one takes your word for it, so you can try different ages and addresses. ${live ? 'Exiom issues the card, so use made-up details.' : ''}</p><p class="trouble" role="alert"></p><p class="row"><button>Put the card on this device</button></p></form>` }
})
on({ card: async f => {
  const { states } = await get('/public/home'), holder = Card.newHolder(), { card } = await post('/office/card', { ...f, state_id: states.find(s => s.counties.some(c => c.id === f.county_id))?.id, subject: holder.subject })
  if (!store.write(key('wallet'), { secret: holder.secret, card })) throw new Problem('This browser won’t keep the card. Turn off private browsing and try again.'); toast('Your card is on this device'); go('/vote')
} })

// ---------------------------------------------------------- registering
route('/register', async () => {
  const w = wallet(); if (!app.me || !w) throw new Problem('Get your ID card first.', 403)
  const home = Object.fromEntries(w.card.disclosures.map(d => [d.key, d.value])).state, s = (await get('/public/home')).states.find(s => s.name === home); if (!s) throw new Problem('The state on your card is gone.', 404)
  const facts = ['state', 'county', 'person', ...(s.rules.citizen ? ['citizen'] : []), `age_over_${s.rules.age}`, ...(s.rules.stay ? [`resident_${s.rules.stay}_days`] : [])]
  return { title: 'Register to vote', color: s.color, body: html`<p class="crumb"><a href="#/vote">Your vote</a></p><h1>Register to vote in ${s.name}</h1><p class="lede">This is all ${s.name} will see. The rest of your card stays on this device.</p><div class="pair"><div id="showing">${idCard(w.card, facts)}</div><form data-do="register"><input type="hidden" name="state" value="${s.id}"><label class="tick"><input type="checkbox" name="share_age" data-change="band"><span>Also share my age group, for turnout figures. This is up to you.</span></label><p class="soft">The person number stops anyone registering twice. It’s made by the identity office and says nothing about you.</p><p class="trouble" role="alert"></p><p class="row"><button>Show these facts and register</button></p></form></div>`,
    after: el => { el.querySelector('#showing').dataset.facts = facts.join() } }
})
on({
  band: el => { const s = $('#showing'); s.innerHTML = idCard(wallet().card, [...s.dataset.facts.split(','), ...(el.checked ? ['age_band'] : [])]).s },
  register: async f => { const w = wallet(), a = await post('/voter/ask', { state_id: f.state }), shown = Card.present(w.card, w.secret, [...a.facts, ...(f.share_age ? ['age_band'] : [])], a.verifier, a.purpose, a.nonce); const { registration: r } = await post('/voter/register', { ...shown, share_age: f.share_age }); toast(`Registered in ${r.county}`); go('/vote') }
})

// ---------------------------------------------------------- the ballot
let voting = null
const contestsFor = (e, county) => e.contests.filter(c => !c.county_id || c.county_id === county)
route('/ballot/:id', async at => {
  if (app.me?.role !== 'voter') throw new Problem('Sign in as a voter to vote.', 401)
  const [{ registration: r }, e] = await Promise.all([get('/voter'), get(`/public/elections/${at.id}`)]); if (store.read(key('receipt', e.id))) { go(`/receipt/${e.id}`); throw new Problem('You’ve already voted.', 409) }
  if (!r) throw new Problem('Register to vote first.', 403); if (e.status !== 'open') throw new Problem('Voting isn’t open.', 409)
  if (voting?.e.id !== e.id || voting.user !== app.me.id) voting = { user: app.me.id, picks: {} }
  Object.assign(voting, { e, county: r.county_id, list: contestsFor(e, r.county_id), step: 'mark' }); return { title: 'Your ballot', color: e.color, body: html`<div id="ballot">${sheet()}</div>` }
})
function sheet() {
  const { e, list, picks } = voting
  return html`<form class="ballot" data-do="review"><header><h1>${e.title}</h1><p>${e.county || e.counties.find(c => c.id === voting.county).name}, ${e.state}. Fill in the oval beside your choice. You can leave a question blank.</p></header>
    ${list.map(c => { const mine = picks[c.id] || []; return html`<fieldset data-contest="${c.id}"><legend>${c.title}</legend>${c.about ? html`<p>${c.about}</p>` : ''}<p class="limit" role="status">${limit(c, mine)}</p>${c.options.map((o, i) => html`<label class="mark-one"><input type="checkbox" name="${c.id}" value="${i}" data-change="mark" ${mine.includes(i) ? 'checked' : ''}>${oval(false)}<span><b>${o.label}</b>${o.note ? html`<small>${o.note}</small>` : ''}</span></label>`)}</fieldset>` })}
    <footer><button>Check my choices</button></footer></form>`
}
const limit = (c, mine) => (c.max === 1 ? 'Choose one' : `Choose up to ${c.max}. ${mine.length ? `You’ve chosen ${mine.length}.` : ''}`)
on({
  /** Choosing a second name in a choose-one question moves the mark. In a choose-two question, the third is refused. */
  mark: el => {
    const c = voting.list.find(c => c.id === el.name), box = el.closest('fieldset'), all = $$('input', box); if (el.checked && c.max === 1) for (const x of all) if (x !== el) x.checked = false
    if (all.filter(x => x.checked).length > c.max) { el.checked = false; toast(`You can choose up to ${c.max} here. Clear one first.`, true) }
    voting.picks[c.id] = all.filter(x => x.checked).map(x => Number(x.value)); $('.limit', box).textContent = limit(c, voting.picks[c.id])
  },
  review: () => { $('#ballot').innerHTML = html`<section class="ballot"><header><h1>Check your choices</h1><p>Once your ballot is in the box, it can’t be changed or taken back.</p></header>${voting.list.map(c => { const p = voting.picks[c.id] || []; return html`<div class="fieldset"><h2>${c.title}</h2>${p.length ? p.map(i => html`<p class="mark-one">${oval(true)}<span><b>${c.options[i].label}</b></span></p>`) : html`<p class="blank">Left blank</p>`}${p.length && p.length < c.max ? html`<p class="soft">You could choose ${c.max - p.length} more.</p>` : ''}</div>` })}<footer><button data-do="cast">Seal and cast my ballot</button><button class="plain" data-do="rethink">Change something</button><p class="trouble" role="alert"></p></footer></section>`.s; scrollTo(0, 0); $('#main').focus({ preventScroll: true }) },
  rethink: () => { $('#ballot').innerHTML = sheet().s; scrollTo(0, 0) },
  cast: async () => {
    const { e, list, picks } = voting, say = (k, t) => { const li = $(`#go-${k}`); if (li) { li.className = t ? 'done' : 'now' } }, K = key('ballot', e.id)
    let b = store.read(K); const box = $('#ballot'), before = box.innerHTML
    box.innerHTML = html`<section class="ballot sending"><header><h1>Casting your ballot</h1><p>Keep this page open.</p></header><ol class="going"><li id="go-seal">Sealing your choices on this device</li><li id="go-stamp">Getting a stamp from the county, without showing it your ballot number</li><li id="go-cast">Putting the ballot in the box, without your name</li></ol></section>`.s; scrollTo(0, 0)
    const finish = tracking => { store.write(key('receipt', e.id), { tracking, title: e.title, state: e.state, color: e.color }); store.drop(K); voting = null; go(`/receipt/${e.id}`) }
    try {
      // If the answer got lost last time, the ballot may be in the box already.
      if (b?.tracking && (await get(`/public/elections/${e.id}/find?code=${b.tracking}`)).found) return finish(b.tracking)
      if (!b) { const serial = Ballot.newSerial(); b = { serial, ...Ballot.hide(e.id, serial) }; if (!store.write(K, b)) throw new Problem('This browser won’t keep your ballot safe while you vote. Turn off private browsing and try again.') }
      say('seal'); const board = await get(`/public/elections/${e.id}/board?keys=1`), votes = await work('seal', { key: board.public_key, election: e.id, serial: b.serial, shape: list.map(c => ({ id: c.id, options: c.options.length, max: c.max })), picks }); say('seal', 1)
      say('stamp'); const s = await post(`/voter/stamp/${e.id}`, { hidden: b.hidden }), stampOf = Ballot.reveal(s.stamped, b.r); if (!Ballot.goodStamp(board.counties.find(c => c.id === s.county_id).stamp_key, e.id, b.serial, stampOf)) throw new Problem('The county’s stamp isn’t genuine, so your ballot wasn’t sent.'); say('stamp', 1)
      say('cast'); const mine = Ballot.fingerprint({ election: e.id, county: s.county_id, serial: b.serial, stamp: stampOf, votes }); store.write(K, { ...b, tracking: Ballot.tracking(mine) }); const r = await api('POST', `/cast/${e.id}`, { county: s.county_id, serial: b.serial, stamp: stampOf, votes }, { bare: true }); if (r.print !== mine) throw new Problem('The ballot in the box isn’t the one this device sent. Tell the county clerk.')
      say('cast', 1); finish(r.tracking)
    } catch (x) { box.innerHTML = before; const t = $('.trouble', box); t.textContent = x.message; t.scrollIntoView({ block: 'nearest' }); if (!(x instanceof Problem)) console.error(x) }
  }
})
route('/receipt/:id', async at => {
  const r = app.me && store.read(key('receipt', at.id)); if (!r) throw new Problem('There’s no receipt for this election on this device.', 404)
  return { title: 'You voted', color: r.color, body: html`<div class="thanks"><svg class="sticker" viewBox="0 0 220 130" role="img" aria-label="I voted"><rect x="5" y="5" width="210" height="120" rx="60"/><rect class="line" x="13" y="13" width="194" height="104" rx="52"/><text x="110" y="79" text-anchor="middle">I voted</text></svg><h1>Your ballot is in the box</h1><p class="lede">${r.title}</p></div>
    <section class="stub"><h2>Your tracking code</h2><code class="code">${r.tracking}</code><p>Use it to check that your ballot is in the box and was counted. It doesn’t show how you voted, so it’s safe to share, and nobody can use it to make you prove your vote.</p><p class="row"><button class="plain" data-do="copy" data-text="${r.tracking}">Copy the code</button><button class="plain" data-do="print">Print</button><a class="button" href="#/election/${at.id}">Find it in the box</a></p></section>` }
})
on({ print: () => print() })
