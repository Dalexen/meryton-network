'use strict';
// ============================================================================
// views.js — the HTML for every page, built as template strings. Anything
// typed by a person goes through esc() so it can't inject HTML. Styling:
// public/classic.css (the shared "Classic Live" theme) and public/style.css.
// ============================================================================
const { esc } = require('./util');
const icons = require('./icons');
const config = require('./config');

const BRAND = config.APP_NAME;            // "Network" (Meryton is only the codename)
const LOGO = icons.logo('network');       // the glossy slate-blue orb with three linked computers

function brandHtml() {
  const [first, ...rest] = BRAND.split(' ');
  return `${LOGO}<span>${esc(first)}${rest.length ? ` <small>${esc(rest.join(' '))}</small>` : ''}</span>`;
}

// A whole HTML document.
function page(title, body) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} - ${esc(BRAND)}</title>
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/classic.css">
<link rel="stylesheet" href="/style.css">
</head>
<body>
${body}
<script src="/dialog.js"></script>
<script src="/app.js"></script>
</body>
</html>`;
}
// A coloured notice (kind: info, ok, warn, error); nothing without a message.
function flash(msg, kind = 'info') {
  if (!msg) return '';
  return `<div class="cl-note ${kind === 'info' ? '' : esc(kind)}" role="status">${esc(msg)}</div>`;
}
function fmtTime(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}
// A green tick or red cross with a few words.
const status = (ok, yes, no) => `<span class="mn-status ${ok ? 'ok' : 'bad'}">${icons.svg(ok ? 'ok' : 'bad')} ${ok ? yes : no}</span>`;

// Header, navigation pane and content.
function shell(title, active, inner, csrf) {
  const item = (href, id, label, icon) => `<a class="cl-item${active === id ? ' active' : ''}" href="${href}">${icons.svg(icon)}<span class="cl-name">${label}</span></a>`;
  return page(title, `
<div class="cl-app" data-csrf="${esc(csrf)}">
  <header class="cl-header">
    <a class="cl-brand" href="/">${brandHtml()}</a>
    <div class="cl-header-links"><!--signin--></div>
  </header>
  <div class="cl-body">
    <nav class="cl-nav">
      <div class="cl-nav-head">Network</div>
      <div class="cl-navlist">
        ${item('/', 'names', 'Names (.local)', 'network')}
        ${item('/adblock', 'adblock', 'Ad blocking', 'shield')}
        ${item('/activity', 'activity', 'Activity', 'server')}
      </div>
    </nav>
    <main class="cl-main">${inner}</main>
  </div>
  <footer class="cl-footer"><span>${esc(BRAND)}</span> &middot; <span>Names for the apps on your home network</span></footer>
</div>`);
}

// The names: each with where it goes, whether that app answers, and (for
// the administrator) edit and remove; then a form to add one.
function namesPage({ csrf, names, up, admin, ip, mdns, proxy, flashMsg, flashKind }) {
  const rows = names.map((n, i) => `<tr>
    <td class="nowrap"><a href="http://${esc(n.name)}.local/" target="_blank" rel="noopener"><b>${esc(n.name)}.local</b></a>${n.note ? `<div class="cl-small cl-muted">${esc(n.note)}</div>` : ''}</td>
    <td class="mn-grow">${admin ? `<form method="post" action="/names/${i}" class="mn-edit">
        <input type="hidden" name="csrf" value="${esc(csrf)}">
        <input class="cl-input" name="target" value="${esc(n.target)}" aria-label="Address of ${esc(n.name)}" required>
        <input class="cl-input mn-note" name="note" value="${esc(n.note || '')}" placeholder="Note" aria-label="Note">
        <label class="cl-small mn-own" title="For apps that only answer to their own address, such as WordPress or Nextcloud"><input type="checkbox" name="own"${n.own ? ' checked' : ''}> As its own address</label>
        <button class="cl-btn cl-btn-small" type="submit">Save</button></form>` : `<span class="cl-code">${esc(n.target)}</span>${n.own ? ' <span class="cl-small cl-muted">(as its own address)</span>' : ''}`}</td>
    <td class="nowrap">${status(up[i], 'Answering', 'Not answering')}</td>
    <td class="actions">${admin ? `<form method="post" action="/names/${i}/remove" class="mn-inline" data-confirm="Remove ${esc(n.name)}.local?"><input type="hidden" name="csrf" value="${esc(csrf)}"><button class="cl-btn cl-btn-small cl-btn-danger" type="submit">Remove</button></form>` : ''}</td>
  </tr>`).join('');
  return shell('Names', 'names', `
${flash(flashMsg, flashKind)}
${mdns.error ? flash(mdns.error, 'error') : ''}
${proxy.error ? flash(proxy.error, 'error') : ''}
<div class="cl-box">
  <div class="cl-box-title">Names on your home network</div>
  <div class="cl-box-body">
    <p>On any device on your Wi-Fi, type one of these names into the address bar to open the app. ${esc(BRAND)} answers for them from this server (<span class="cl-code">${esc(ip || 'unknown')}</span>) and passes each visit on to the app.</p>
    <p class="mn-summary">${status(mdns.running, 'Names announced', 'Names not announced')} ${status(proxy.running, 'Port 80 ready', 'Port 80 not ready')} <span class="cl-small cl-muted">&middot; ${Number(mdns.answered).toLocaleString('en-US')} name lookups answered</span></p>
  </div>
  <table class="cl-table mn-names"><thead><tr><th>Name</th><th>Goes to</th><th>App</th><th></th></tr></thead><tbody>${rows}
    <tr><td class="nowrap"><a href="http://network.local/"><b>network.local</b></a></td><td><span class="cl-muted">These pages</span></td><td>${status(true, 'Answering', '')}</td><td></td></tr>
  </tbody></table>
</div>
${admin ? `<div class="cl-box">
  <div class="cl-box-title">Add a name</div>
  <div class="cl-box-body">
    <form method="post" action="/names" class="mn-row">
      <input type="hidden" name="csrf" value="${esc(csrf)}">
      <label class="mn-name-field"><input class="cl-input" name="name" placeholder="photos" pattern="[a-z0-9]([a-z0-9-]*[a-z0-9])?" maxlength="42" required><span>.local</span></label>
      <span>goes to</span>
      <input class="cl-input mn-grow-input" name="target" placeholder="http://192.168.12.220:8080" required>
      <input class="cl-input mn-note" name="note" placeholder="Note (optional)">
      <label class="cl-small mn-own"><input type="checkbox" name="own"> As its own address</label>
      <button class="cl-btn cl-btn-primary" type="submit">Add</button>
    </form>
    <p class="cl-small cl-muted">Lower-case letters, digits and dashes. The address is where the app really is: <span class="cl-code">http://</span> (or <span class="cl-code">https://</span>) plus its server and port, and a start page if the app has one (such as <span class="cl-code">/admin/</span>). Tick <b>As its own address</b> for an app that refuses other names or sends you straight back to its address, such as WordPress or Nextcloud: visits reach it as if you had typed its address.</p>
  </div>
</div>` : '<p class="cl-small cl-muted">Only the administrator can change names.</p>'}
<div class="cl-box">
  <div class="cl-box-title">Good to know</div>
  <div class="cl-box-body cl-small">
    <ul class="mn-list">
      <li>.local names work at home, on the Wi-Fi, on Macs, iPhones, iPads, Windows and Linux. Away from home (over Tailscale), use the apps\u2019 usual addresses.</li>
      <li>Type <span class="cl-code">http://</span> first if a browser treats the name as a search: <span class="cl-code">http://webmail.local</span>.</li>
      <li>This server\u2019s own dashboard is still at <span class="cl-code">http://${esc(ip || 'this server')}</span> (it now really lives at ${esc(config.DEFAULT_TARGET.replace('127.0.0.1', ip || '127.0.0.1'))}).</li>
    </ul>
  </div>
</div>`, csrf);
}

// Ad blocking: whether the ad blocker answers and blocks, and how devices use it.
function adblockPage({ csrf, dns, admin: adminUrl, check }) {
  return shell('Ad blocking', 'adblock', `
<div class="cl-box">
  <div class="cl-box-title">Ad blocking</div>
  <div class="cl-box-body">
    ${dns ? `<p>Ad blocker (Pi-hole) at <span class="cl-code">${esc(dns)}</span>:</p>
    <p class="mn-summary">${status(check.answers, 'Answering', 'Not answering')} ${status(check.blocks, 'Blocking ads', 'Not blocking ads')}</p>
    <p class="cl-small cl-muted">Checked just now by looking up <span class="cl-code">example.com</span> (should work) and <span class="cl-code">doubleclick.net</span> (an ad server: should be blocked).</p>
    ${adminUrl ? `<p><a class="cl-btn" href="${esc(adminUrl)}" target="_blank" rel="noopener">${icons.svg('shield')} Open the Pi-hole admin page</a></p>` : ''}` : '<p>No ad blocker is set up (ADBLOCK_DNS is empty).</p>'}
  </div>
</div>
<div class="cl-box">
  <div class="cl-box-title">How devices use it</div>
  <div class="cl-box-body">
    <p>Your internet gateway can\u2019t hand out a different DNS server, so ads are blocked through <b>Tailscale</b>: every device signed in to your Tailscale network asks the ad blocker, at home and away.</p>
    <ol class="mn-list">
      <li>Install Tailscale on the device and sign in (it\u2019s on your Macs and phones already if they reach the apps from away).</li>
      <li>Leave &ldquo;Use Tailscale DNS settings&rdquo; on (it is by default).</li>
    </ol>
    <p class="cl-small cl-muted">If the ad blocker\u2019s server is switched off, Tailscale devices can\u2019t look up websites until it\u2019s back (or until \u201cOverride DNS servers\u201d is turned off in the Tailscale admin console).</p>
  </div>
</div>`, csrf);
}

// Activity log.
function activityPage({ csrf, log }) {
  const rows = log.map((l) => `<tr><td class="nowrap cl-muted">${fmtTime(l.at)}</td><td class="mn-grow">${esc(l.text)}</td></tr>`).join('');
  return shell('Activity', 'activity', `
<div class="cl-box">
  <div class="cl-box-title">Activity</div>
  ${log.length ? `<table class="cl-table"><tbody>${rows}</tbody></table>` : '<div class="cl-box-body"><p class="cl-muted">Nothing yet.</p></div>'}
</div>`, csrf);
}

function errorPage({ csrf, title, message }) {
  return shell(title, '', `${flash(message, 'error')}<p><a href="/">Back</a></p>`, csrf);
}

// The sign-in page design, used by lib/signin.js for its forms.
function signinPage(title, inner) {
  return page(title, `
<div class="cl-signin-page">
  <div class="cl-signin-brand">${brandHtml()}</div>
  <div class="cl-signin-card">
    <h1>${esc(title)}</h1>
    <div class="cl-box-body">${inner}</div>
  </div>
  <div class="cl-signin-foot">Names for your home apps &middot; ${esc(BRAND)}</div>
</div>`);
}

module.exports = { signinPage, namesPage, adblockPage, activityPage, errorPage };
