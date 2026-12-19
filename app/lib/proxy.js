'use strict';
// ============================================================================
// proxy.js — the web server on port 80 that every .local name points at.
//
// A browser asking for http://webmail.local/ connects here (mdns.js gave it
// this server's address) and says "Host: webmail.local". This looks the name
// up in the list and passes the request, unchanged, to that app's real
// address (for example http://192.168.12.147:8085), then passes the answer
// back. Live connections (WebSockets) are passed through too.
//
// Apps that only answer to their own address (WordPress, Nextcloud) get the
// visit as if it were typed as that address ("own" on the name). Apps on
// https (with their own, unsigned certificate) are reached over https.
// Redirects to the app's own address come back as the .local name. An
// address with a start page (http://…:8800/admin/) sends the bare name there.
//
// Requests for any other name, or for the bare address (http://192.168.12.220),
// go to DEFAULT_TARGET: the server's own dashboard, which moved to another
// port so that this can have port 80. network.local is this app's own pages.
// ============================================================================
const http = require('http');
const https = require('https');
const net = require('net');
const tls = require('tls');
const config = require('./config');
const store = require('./store');
const util = require('./util');

const state = { running: false, error: '', served: 0 };

// Where a request should go: { url: URL, entry } or { self: true } for network.local.
function route(host) {
  const h = String(host || '').toLowerCase().replace(/:\d+$/, '');
  if (h === 'network.local') return { self: true };
  const entry = store.lookup(h);
  try { return { url: new URL(entry ? entry.target : config.DEFAULT_TARGET), entry }; } catch { return { url: new URL(config.DEFAULT_TARGET), entry: null }; }
}

// http or https, and the port, for an app's address.
const client = (url) => (url.protocol === 'https:' ? https : http);
const portOf = (url) => Number(url.port || (url.protocol === 'https:' ? 443 : 80));

// The headers to send on: the browser's own, plus who really asked. With
// host, the app is told it was asked for as that (its own address).
function forwardHeaders(req, { keepUpgrade = false, host = null } = {}) {
  const h = { ...req.headers };
  if (host) h.host = host;
  if (!keepUpgrade) { delete h.connection; delete h['keep-alive']; delete h['proxy-connection']; }
  const ip = util.clientIp(req);
  h['x-forwarded-for'] = h['x-forwarded-for'] ? `${h['x-forwarded-for']}, ${ip}` : ip;
  h['x-forwarded-host'] = req.headers.host || '';
  h['x-forwarded-proto'] = 'http';
  return h;
}

// A plain error page when the app behind a name doesn't answer.
function down(res, name, target) {
  if (res.headersSent) { res.destroy(); return; }
  res.writeHead(502, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(`<!DOCTYPE html><meta charset="utf-8"><title>Not answering</title>
<body style="font:13px 'Segoe UI',Tahoma,sans-serif;margin:40px;color:#1e2b3c">
<h1 style="font-weight:normal;color:#1d4f8c">${util.esc(name)} isn\u2019t answering</h1>
<p>It should be at <code>${util.esc(target)}</code>. The app may be starting, stopped or updating. Try again in a minute.</p>
<p style="color:#6b7a8c">Network &middot; <a href="http://network.local/">network.local</a></p></body>`);
}

// Pass one ordinary request through.
function forward(req, res, selfHandler) {
  const r = route(req.headers.host);
  if (r.self) return selfHandler(req, res);
  state.served++;
  const { url } = r;
  if (r.entry && url.pathname !== '/' && req.url === '/' && (req.method === 'GET' || req.method === 'HEAD')) {
    res.writeHead(302, { Location: url.pathname, 'Cache-Control': 'no-store' });
    res.end();
    return undefined;
  }
  const up = client(url).request({
    host: url.hostname, port: portOf(url), method: req.method, path: req.url, timeout: 60e3,
    headers: forwardHeaders(req, { host: r.entry && r.entry.own ? url.host : null }),
    // Home apps on https use certificates they made themselves.
    rejectUnauthorized: false,
  }, (ur) => {
    res.writeHead(ur.statusCode, passHeaders(ur.rawHeaders, r));
    ur.pipe(res);
  });
  up.on('timeout', () => up.destroy(new Error('timeout')));
  up.on('error', () => down(res, r.entry ? `${r.entry.name}.local` : 'The server dashboard', url.origin));
  // A browser that goes away (closed tab, skipped video) ends the request upstream too.
  res.on('close', () => { if (!res.writableFinished) up.destroy(); });
  req.pipe(up);
  return undefined;
}
// The app's answer headers, as Node's flat list [name, value, name, value, …]
// (which keeps repeated ones such as several Set-Cookie lines), minus the
// ones that only describe the connection between the app and us.
// A redirect to the app's own address (or to the name with the app's port)
// goes to the .local name instead, so the visit stays on it.
const HOP = new Set(['connection', 'keep-alive', 'proxy-connection', 'upgrade']);
function passHeaders(raw, r) {
  const out = [];
  for (let i = 0; i < raw.length; i += 2) {
    const k = String(raw[i]).toLowerCase();
    if (HOP.has(k)) continue;
    out.push(raw[i], k === 'location' ? localLocation(String(raw[i + 1]), r) : raw[i + 1]);
  }
  return out;
}
function localLocation(value, r) {
  if (!r || !r.entry) return value;
  let u;
  try { u = new URL(value); } catch { return value; }   // a relative address: fine as it is
  const name = `${r.entry.name}.local`;
  if (u.origin === r.url.origin || u.hostname.toLowerCase() === name) return `http://${name}${u.pathname}${u.search}${u.hash}`;
  return value;
}

// Pass a WebSocket (or other "Upgrade") connection through, byte for byte.
function upgrade(req, socket, head) {
  const r = route(req.headers.host);
  if (r.self) { socket.destroy(); return; }
  const { url } = r;
  const connected = () => {
    const h = forwardHeaders(req, { keepUpgrade: true, host: r.entry && r.entry.own ? url.host : null });
    let text = `${req.method} ${req.url} HTTP/1.1\r\n`;
    for (const [k, v] of Object.entries(h)) for (const one of [].concat(v)) text += `${k}: ${one}\r\n`;
    up.write(text + '\r\n');
    if (head && head.length) up.write(head);
    up.pipe(socket);
    socket.pipe(up);
  };
  const up = url.protocol === 'https:'
    ? tls.connect({ host: url.hostname, port: portOf(url), rejectUnauthorized: false, servername: net.isIP(url.hostname) ? undefined : url.hostname }, connected)
    : net.connect(portOf(url), url.hostname, connected);
  const close = () => { up.destroy(); socket.destroy(); };
  up.on('error', close);
  socket.on('error', close);
  up.setTimeout(0);
}

// Start listening on PROXY_PORT (80). `selfHandler` answers network.local.
function start(selfHandler) {
  const server = http.createServer((req, res) => {
    if (!config.ALLOW_PUBLIC && !util.isPrivate(util.clientIp(req))) {
      res.writeHead(403, { 'Content-Type': 'text/plain' });
      res.end('Only devices on the home network or VPN may connect.\n');
      return;
    }
    try { forward(req, res, selfHandler); } catch { if (!res.headersSent) { res.writeHead(500); } res.end(); }
  });
  server.on('upgrade', (req, socket, head) => {
    if (!config.ALLOW_PUBLIC && !util.isPrivate(util.clientIp(req))) { socket.destroy(); return; }
    upgrade(req, socket, head);
  });
  server.on('error', (e) => {
    state.running = false;
    state.error = e.code === 'EADDRINUSE'
      ? `Port ${config.PROXY_PORT} is taken, probably by the server's dashboard. Move the dashboard to another port (it's ${config.DEFAULT_TARGET} in the settings), then restart this app.`
      : `The .local web server stopped: ${e.message}`;
    // Try again every 30 seconds (for example once the dashboard has moved).
    setTimeout(() => server.listen(config.PROXY_PORT), 30e3).unref();
  });
  server.on('listening', () => { state.running = true; state.error = ''; });
  server.listen(config.PROXY_PORT);
  // Keep-alive connections from browsers can idle for a while.
  server.keepAliveTimeout = 65e3;
  server.headersTimeout = 70e3;
}

// Is an app answering? Resolves true/false within 4 seconds.
function check(target) {
  return new Promise((resolve) => {
    let url;
    try { url = new URL(target); } catch { resolve(false); return; }
    const req = client(url).request({ host: url.hostname, port: portOf(url), method: 'HEAD', path: url.pathname || '/', timeout: 4000, rejectUnauthorized: false }, (res) => { res.resume(); resolve(true); });
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve(false));
    req.end();
  });
}

module.exports = { start, check, state };
