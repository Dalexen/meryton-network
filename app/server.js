'use strict';
// ============================================================================
// server.js — Network (codename Meryton). Three jobs in one small app:
//
//   1. lib/mdns.js   announces names such as webmail.local, arcade.local and
//                    podcasts.local on the home network, all pointing at
//                    this server;
//   2. lib/proxy.js  answers on port 80 and passes each visit on to the app
//                    the name belongs to (anything else goes to the server's
//                    own dashboard);
//   3. these pages   (port 8092, and http://network.local) list the names,
//                    check each app answers, let the administrator change
//                    them, and check the ad blocker.
//
// It runs with the host's network (it needs port 80 and the network's
// multicast traffic). The pages need the administrator's sign-in: user name
// "admin" with the WebMail admin password (see lib/signin.js).
// ============================================================================
const http = require('http');
const fs = require('fs');
const path = require('path');
const dns = require('dns');
const config = require('./lib/config');
const store = require('./lib/store');
const util = require('./lib/util');
const mdns = require('./lib/mdns');
const proxy = require('./lib/proxy');
const views = require('./lib/views');
const signin = require('./lib/signin');

const { html, send, redirect } = util;

// Only the administrator uses these pages.
const auth = signin.create({
  updates: { repo: 'Dalexen/meryton-network' },
  appName: config.APP_NAME, cookie: 'mn_session', dataDir: config.DATA_DIR, webmailUrl: config.WEBMAIL_URL, accountsUrl: config.ACCOUNTS_URL, appId: 'network', adminOnly: true,
  page: (title, inner) => views.signinPage(title, inner),
  // The first-use screens when Network runs on its own (see lib/signin.js).
  welcome: {
    about: 'Give your home apps easy names like webmail.local, and block ads for every device on the network.',
    next: [
      { href: '/', label: 'Names (.local)', text: 'add a name for each app' },
      { href: '/adblock', label: 'Ad blocking', text: 'turn on ad blocking and choose lists' },
    ],
  },
});

const PUBLIC = path.join(__dirname, 'public');
const STATIC = {
  '/classic.css': 'text/css; charset=utf-8',
  '/style.css': 'text/css; charset=utf-8',
  '/icons.js': 'text/javascript; charset=utf-8',
  '/dialog.js': 'text/javascript; charset=utf-8',
  '/app.js': 'text/javascript; charset=utf-8',
  '/icon.svg': 'image/svg+xml',
};
const DONE = {
  added: ['Added. It works on other devices within a few seconds.', 'ok'],
  saved: ['Saved.', 'ok'],
  removed: ['Removed.', 'ok'],
};

// An app address people may enter: http://<server>[:port], nothing after it.
function cleanTarget(t) {
  let u;
  try { u = new URL(String(t || '').trim()); } catch { return null; }
  if ((u.protocol !== 'http:' && u.protocol !== 'https:') || u.username || u.password || u.search || u.hash) return null;
  // Not this app's own port 80 (that would go round in circles).
  if (['127.0.0.1', 'localhost', mdns.state.ip].includes(u.hostname) && Number(u.port || 80) === config.PROXY_PORT) return null;
  // A start page (such as /admin/ for Pi-hole) is kept: the bare name opens it.
  return u.pathname && u.pathname !== '/' ? u.origin + u.pathname : u.origin;
}

// Ask the ad blocker about a normal site and an ad server.
async function adblockCheck() {
  if (!config.ADBLOCK_DNS) return { answers: false, blocks: false };
  const r = new dns.promises.Resolver({ timeout: 3000, tries: 1 });
  r.setServers([config.ADBLOCK_DNS]);
  const answers = await r.resolve4('example.com').then((a) => a.length > 0).catch(() => false);
  const blocks = await r.resolve4('doubleclick.net').then((a) => a.every((ip) => ip === '0.0.0.0')).catch((e) => e.code === 'ENOTFOUND' || e.code === 'ENODATA');
  return { answers, blocks: answers && blocks };
}

// ---------- Pages ----------

async function routes(req, res, url) {
  const p = url.pathname;
  const csrf = util.csrfToken(req, res);
  const done = DONE[url.searchParams.get('done')] || [];

  if ((req.method === 'GET' || req.method === 'HEAD') && STATIC[p]) {
    return send(res, 200, fs.readFileSync(path.join(PUBLIC, p.slice(1))), { 'Content-Type': STATIC[p], 'Cache-Control': 'no-cache' });
  }
  if (p === '/health') return send(res, 200, 'ok\n', { 'Content-Type': 'text/plain' });

  if (await auth.handle(req, res, url)) return undefined;
  const who = auth.guard(req, res, url);
  if (!who) return undefined;
  res.signinHeader = auth.headerHtml(who, auth.csrf(req, res));
  const admin = Boolean(who.admin);

  let form = {};
  if (req.method === 'POST') {
    form = await util.readForm(req);
    if (!util.csrfOk(req, form.csrf)) return send(res, 403, 'This form has expired. Go back, reload the page and try again.\n', { 'Content-Type': 'text/plain; charset=utf-8' });
    if (!admin) return html(res, views.errorPage({ csrf, title: 'Administrator only', message: 'Only the administrator can change names.' }), 403);
  }

  // The names, each checked.
  if (req.method === 'GET' && p === '/') {
    const names = store.names();
    const up = await Promise.all(names.map((n) => proxy.check(n.target)));
    return html(res, views.namesPage({ csrf, names, up, admin, ip: mdns.state.ip, mdns: mdns.state, proxy: proxy.state, flashMsg: done[0], flashKind: done[1] }));
  }
  // Add a name.
  if (req.method === 'POST' && p === '/names') {
    const name = String(form.name || '').trim().toLowerCase().replace(/\.local$/, '');
    const target = cleanTarget(form.target);
    const again = (message) => html(res, views.errorPage({ csrf, title: 'Couldn\u2019t add that name', message }), 400);
    if (!util.isLocalName(name)) return again('Use lower-case letters, digits and dashes, such as "photos".');
    if (name === 'network' || store.names().some((n) => n.name === name)) return again(`${name}.local is already in use.`);
    if (!target) return again('Enter the app\u2019s address as http://<server>:<port>, such as http://192.168.12.220:8080.');
    store.update((s) => { s.names.push({ name, target, note: String(form.note || '').slice(0, 80), own: form.own === 'on' }); });
    store.event(`Added ${name}.local \u2192 ${target}`);
    mdns.announce();
    return redirect(res, '/?done=added');
  }
  // Change or remove one.
  let m = /^\/names\/(\d+)(\/remove)?$/.exec(p);
  if (req.method === 'POST' && m) {
    const i = Number(m[1]);
    const n = store.names()[i];
    if (!n) return redirect(res, '/');
    if (m[2]) {
      store.update((s) => { s.names.splice(i, 1); });
      store.event(`Removed ${n.name}.local`);
      return redirect(res, '/?done=removed');
    }
    const target = cleanTarget(form.target);
    if (!target) return html(res, views.errorPage({ csrf, title: 'Couldn\u2019t save', message: 'Enter the app\u2019s address as http://<server>:<port>.' }), 400);
    store.update(() => { n.target = target; n.note = String(form.note || '').slice(0, 80); n.own = form.own === 'on'; });
    store.event(`${n.name}.local now goes to ${target}`);
    return redirect(res, '/?done=saved');
  }

  if (req.method === 'GET' && p === '/adblock') {
    return html(res, views.adblockPage({ csrf, dns: config.ADBLOCK_DNS, admin: config.ADBLOCK_ADMIN, check: await adblockCheck() }));
  }
  if (req.method === 'GET' && p === '/activity') {
    return html(res, views.activityPage({ csrf, log: store.load().log }));
  }
  return html(res, views.errorPage({ csrf, title: 'Not found', message: 'There\u2019s no page at this address.' }), 404);
}

// One handler for this app's own port and for http://network.local (via the proxy).
async function handler(req, res) {
  if (!config.ALLOW_PUBLIC && !util.isPrivate(util.clientIp(req))) {
    return send(res, 403, `${config.APP_NAME} only answers devices on your home network or VPN.\n`, { 'Content-Type': 'text/plain' });
  }
  try {
    await routes(req, res, new URL(req.url, 'http://localhost'));
  } catch (e) {
    console.error(new Date().toISOString(), req.method, req.url, e);
    if (!res.headersSent) send(res, e.status || 500, 'Something went wrong. Try again.\n', { 'Content-Type': 'text/plain' });
    else res.destroy();
  }
  return undefined;
}

// ---------- Start ----------

store.load();
http.createServer(handler).listen(config.WEB_PORT, () => console.log(`${config.APP_NAME}: pages on port ${config.WEB_PORT}`));
proxy.start(handler);
mdns.start();
console.log(`${config.APP_NAME}: answering ${store.names().map((n) => n.name + '.local').concat('network.local').join(', ')} on ${mdns.state.ip || '(no address)'}`);
// Announce the names again every so often, in case a device missed them.
setInterval(() => mdns.announce(), 10 * 60e3).unref();
process.on('SIGTERM', () => process.exit(0));
