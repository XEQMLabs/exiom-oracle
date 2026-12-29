import { $, html, app, setShell, start, refreshMe, ROLE, on, post, go, draw, clock } from './app.js'
import './screens-public.js'
import './screens-voter.js'
import { tabs } from './screens-staff.js'

setShell(path => {
  const m = app.me, here = p => (path === p || (p !== '/' && path.startsWith(p + '/')) ? html` aria-current="page"` : ''), staff = m && m.role !== 'voter'
  $('#top').innerHTML = html`<div class="bar"><a class="mark" href="#/"><img src="/exiom-logo.png" alt="" width="26" height="28"><span>Exiom Vote</span></a>
    <nav aria-label="Main"><a href="#/elections"${here('/elections')}>Elections</a><a href="#/how"${here('/how')}>How it works</a>${app.demo ? html`<a href="#/cheat"${here('/cheat')}>Try to cheat</a>` : ''}</nav>
    <div class="who">${m ? html`<a href="${staff ? '#/desk' : '#/vote'}" class="me"><b>${m.name}</b><span>${ROLE[m.role]}${m.county ? `, ${m.county}` : m.state ? `, ${m.state}` : ''}</span></a>${m.sample ? '' : html`<a href="#/account"${here('/account')}>Account</a>`}<button class="plain small" data-do="signout">${app.demo ? 'Switch' : 'Sign out'}</button>` : html`<a class="button small" href="#/signin">Sign in</a>`}</div></div>
    ${staff && path.startsWith('/desk') ? html`<nav class="tabs" aria-label="${ROLE[m.role]}">${tabs(m).map(([p, name]) => html`<a href="#${p}"${path === p || (p !== '/desk' && path.startsWith(p)) ? html` aria-current="page"` : ''}>${name}</a>`)}</nav>` : ''}`.s
  const o = app.oracle; $('#foot').innerHTML = html`<p><b>This is a demonstration.</b> The states, people and elections are made up. It isn’t certified, and it mustn’t be used for a real public election.</p><p>${o.live ? html`The Oracle is live. Its latest number, round ${o.round}, was signed at ${clock(o.signed_at)} by ${o.signers} members.` : html`The Oracle can’t be reached, so saved numbers from earlier rounds are used.`} ID cards come from ${app.exiom ? 'Exiom' : 'a built-in sample identity office that uses the Exiom card format'}.</p>`.s
})
on({ signout: async () => { await post('/signout'); await refreshMe(); location.hash === '#/' || location.hash === '' ? draw() : go('/') } })
await refreshMe().catch(() => {})
if (!app.choices) $('#main').innerHTML = '<h1>The server isn’t answering</h1><p>Start it again, then reload this page.</p>'
else { await start(); setInterval(() => refreshMe().catch(() => {}), 60000) }
