// The small toolkit every screen uses: safe HTML, talking to the server, moving between screens, and dialogs.
export const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)]
class Safe { constructor(s) { this.s = s } toString() { return this.s } }
export const raw = s => new Safe(s)
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }, esc = s => String(s).replace(/[&<>"']/g, c => ESC[c])
const put = v => (v === null || v === undefined || v === false || v === true ? '' : v instanceof Safe ? v.s : Array.isArray(v) ? v.map(put).join('') : esc(v))
/** Everything put into a page goes through here, so names and titles can never act as code. */
export const html = (parts, ...values) => new Safe(parts.reduce((out, p, i) => out + put(values[i - 1]) + p))

// ---------------------------------------------------------- words, dates and numbers
export const n = x => Number(x).toLocaleString('en-CA'), many = (k, one, more = one + 's') => `${n(k)} ${k === 1 ? one : more}`, percent = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '–')
const F = o => new Intl.DateTimeFormat('en-CA', o), DAYF = F({ weekday: 'long', month: 'long', day: 'numeric' }), SHORT = F({ month: 'short', day: 'numeric' }), YEAR = F({ year: 'numeric', month: 'long', day: 'numeric' }), CLOCK = F({ hour: 'numeric', minute: '2-digit' })
const d = t => new Date(t * 1000)
export const when = t => `${DAYF.format(d(t))}, ${clock(t)}`, short = t => SHORT.format(d(t)), date = t => YEAR.format(d(t)), clock = t => CLOCK.format(d(t)).replace('a.m.', 'am').replace('p.m.', 'pm'), stamp = t => `${SHORT.format(d(t))}, ${clock(t)}`
export function until(t) { const s = t - Date.now() / 1000; if (s <= 0) return 'now'; const days = Math.floor(s / 86400), h = Math.floor(s / 3600), m = Math.ceil(s / 60); return days > 1 ? `in ${days} days` : h > 1 ? `in ${h} hours` : m > 1 ? `in ${m} minutes` : 'in a minute' }
export const join = list => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`)
export const STATUS = { draft: 'Being set up', ready: 'Ready to open', open: 'Voting is open', closed: 'Voting has closed', counted: 'Counted', certified: 'Certified' }
export const ROLE = { platform: 'Platform administrator', state: 'State administrator', county: 'County clerk', observer: 'Observer', voter: 'Voter' }

// ---------------------------------------------------------- the server
export const app = { me: null, demo: false, choices: null, oracle: null }
export class Problem extends Error { constructor(message, status, code) { super(message); this.status = status; this.code = code } }
/** as: a token, used only by the practice room. bare: send no cookie at all, used for casting a ballot. */
export async function api(method, path, body, { as, bare } = {}) {
  let r; try { r = await fetch('/api' + path, { method, credentials: bare || as ? 'omit' : 'same-origin', headers: { ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}), ...(as ? { 'X-Session': as } : {}) }, body: method === 'POST' ? JSON.stringify(body || {}) : undefined }) } catch { throw new Problem('The server isn’t answering. Check that it’s still running.', 0) }
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Problem(j.error || 'Something went wrong.', r.status, j.code); return j
}
export const get = p => api('GET', p), post = (p, b) => api('POST', p, b)
export async function refreshMe() { const r = await get('/me'); Object.assign(app, r) }

// ---------------------------------------------------------- heavy work, off to one side so the page stays smooth
let worker, jobs = new Map(), last = 0
export function work(task, data, tell) {
  if (!worker) { worker = new Worker('/worker.js'); worker.onmessage = ({ data: m }) => { const j = jobs.get(m.id); if (!j) return; if (m.progress) return j.tell?.(...m.progress); jobs.delete(m.id); m.error ? j.no(new Error(m.error)) : j.yes(m.result) }; worker.onerror = () => { for (const j of jobs.values()) j.no(new Error('Your browser couldn’t do the work. Try a newer one.')); jobs.clear(); worker = null } }
  return new Promise((yes, no) => { jobs.set(++last, { yes, no, tell }); worker.postMessage({ id: last, task, data }) })
}

// ---------------------------------------------------------- things kept on this device only
export const store = {
  read: k => { try { return JSON.parse(localStorage.getItem('exiom-vote:' + k)) } catch { return null } },
  write: (k, v) => { try { localStorage.setItem('exiom-vote:' + k, JSON.stringify(v)); return true } catch { return false } },
  drop: k => { try { localStorage.removeItem('exiom-vote:' + k) } catch { } }
}

// ---------------------------------------------------------- moving between screens
const routes = [], actions = {}
export const route = (path, show) => routes.push({ parts: path.split('/').filter(Boolean), show })
export const on = more => Object.assign(actions, more)
export const go = path => { if (location.hash === '#' + path) draw(); else location.hash = path }
let turn = 0, timer = null, shell = () => {}
export const setShell = f => { shell = f }
/** A screen gives back { title, body, color, after, again }. again = seconds until it should look for news. */
export async function draw({ quiet } = {}) {
  const mine = ++turn, [path, search] = (location.hash.slice(1) || '/').split('?'), have = path.split('/').filter(Boolean), at = { query: new URLSearchParams(search) }; clearTimeout(timer)
  const r = routes.find(r => r.parts.length === have.length && r.parts.every((p, i) => (p[0] === ':' ? ((at[p.slice(1)] = decodeURIComponent(have[i])), true) : p === have[i])))
  const main = $('#main'); let s
  if (!quiet) { main.classList.add('leaving'); if ($('#toast').classList.contains('bad')) $('#toast').className = '' }
  try { s = r ? await r.show(at) : { title: 'Not found', body: html`<h1>There’s nothing at this address</h1><p><a href="#/">Go to the first page</a></p>` } }
  catch (e) {
    if (mine !== turn) return
    if (quiet) { timer = setTimeout(() => draw({ quiet: true }), 15000); return }
    if (!(e instanceof Problem)) console.error(e)
    s = { title: 'Problem', body: e.status === 401 || e.status === 403 ? html`<h1>${e.status === 401 ? 'Sign in to see this' : 'This isn’t part of your job here'}</h1><p>${e.message}</p><p class="row"><a class="button" href="#/${app.demo ? '' : 'signin'}">${app.demo ? 'Choose who to be' : 'Sign in'}</a></p>` : html`<h1>${e.status === 404 ? 'Not found' : 'That didn’t work'}</h1><p>${e.message}</p><p class="row"><button data-do="again">Try again</button><a class="button plain" href="#/">First page</a></p>` }
  }
  if (mine !== turn) return
  // A quiet refresh never touches the page while someone is typing or has a box open.
  if (quiet && (main.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) || $('#dialog').open)) { timer = setTimeout(() => draw({ quiet: true }), 8000); return }
  const y = scrollY, open = quiet ? $$('details[open]', main).map(x => x.id).filter(Boolean) : []; document.body.dataset.color = s.color || 'none'; document.title = `${s.title}, Exiom Vote`; shell(path)
  main.className = s.wide ? 'wide' : ''; main.innerHTML = put(s.body); for (const i of open) document.getElementById(i)?.setAttribute('open', ''); await s.after?.(main)
  if (quiet) scrollTo(0, y); else { scrollTo(0, 0); main.focus({ preventScroll: true }) }
  if (s.again && mine === turn) timer = setTimeout(() => draw({ quiet: true }), s.again * 1000)
}
export const start = () => { addEventListener('hashchange', () => { closeBox(); draw() }); return draw() }

// ---------------------------------------------------------- buttons and forms
export const values = f => { const o = {}; for (const [k, v] of new FormData(f)) o[k] = k in o ? [].concat(o[k], v) : v; for (const c of $$('input[type=checkbox]:not([data-list])', f)) o[c.name] = c.checked; return o }
async function run(name, arg, el, submit) {
  const f = actions[name]; if (!f) return; const button = submit || (el.matches('button') ? el : null), note = el.closest('form')?.querySelector('.trouble'); if (button?.dataset.busy) return
  if (note) note.textContent = ''; if (button) { button.dataset.busy = '1'; button.setAttribute('aria-busy', 'true') }
  try { await f(arg, el) } catch (e) { if (!(e instanceof Problem)) console.error(e); if (note?.isConnected) { note.textContent = e.message; note.scrollIntoView({ block: 'nearest' }) } else toast(e.message, true) }
  finally { if (button) { delete button.dataset.busy; button.removeAttribute('aria-busy') } }
}
document.addEventListener('click', e => { const el = e.target.closest('[data-do]'); if (!el || el.matches('form')) return; if (el.matches('a, button')) e.preventDefault(); run(el.dataset.do, el.dataset, el) })
document.addEventListener('submit', e => { e.preventDefault(); if (e.target.dataset.do) run(e.target.dataset.do, values(e.target), e.target, e.submitter) })
document.addEventListener('change', e => { const el = e.target.closest('[data-change]'); if (el) run(el.dataset.change, el, el) })
on({ again: () => draw(), skip: () => $('#main').focus(), close: () => closeBox(), copy: async d => { try { await navigator.clipboard.writeText(d.text); toast('Copied') } catch { toast('Your browser didn’t allow copying. Select the text instead.', true) } } })

let fade; export function toast(text, bad) { const t = $('#toast'); t.textContent = text; t.className = bad ? 'show bad' : 'show'; clearTimeout(fade); fade = setTimeout(() => (t.className = ''), bad ? 7000 : 3200) }
export function box(content, after) { const b = $('#dialog'); b.innerHTML = put(content); if (!b.open) b.showModal(); after?.(b); $('[autofocus]', b)?.focus() }
export const closeBox = () => { const b = $('#dialog'); if (b.open) b.close() }
/** Asks before doing something that can't be undone. */
export const sure = (title, text, button) => new Promise(yes => { const b = $('#dialog'); let ok = false; on({ 'sure-yes': () => { ok = true; closeBox() } }); box(html`<h2>${title}</h2><p>${text}</p><p class="row"><button data-do="sure-yes" autofocus>${button}</button><button class="plain" data-do="close">Go back</button></p>`); b.addEventListener('close', () => yes(ok), { once: true }) })
export function save(name, text) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000) }

// ---------------------------------------------------------- the little label that follows the pointer on charts
const tip = $('#tip'), point = (el, x, y) => { tip.textContent = el.dataset.tip; tip.hidden = false; const w = tip.offsetWidth, left = Math.min(innerWidth - w - 8, Math.max(8, x - w / 2)); tip.style.transform = `translate(${left}px, ${y - tip.offsetHeight - 12 < 4 ? y + 18 : y - tip.offsetHeight - 12}px)` }
document.addEventListener('pointermove', e => { const el = e.target.closest?.('[data-tip]'); if (el) point(el, e.clientX, e.clientY); else tip.hidden = true })
document.addEventListener('focusin', e => { const el = e.target.closest?.('[data-tip]'); if (el) { const r = el.getBoundingClientRect(); point(el, r.left + r.width / 2, r.top) } else tip.hidden = true })
