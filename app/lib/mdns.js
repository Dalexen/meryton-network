'use strict';
// ============================================================================
// mdns.js — answers "who is webmail.local?" on the home network.
//
// Names ending in .local aren't looked up in ordinary DNS. Instead a device
// asks everyone on the network at once (multicast DNS, RFC 6762: UDP port
// 5353, group 224.0.0.251), and whoever owns the name answers. Macs, iPhones,
// iPads, Windows 10+, Linux and most printers work this way.
//
// This responder answers for every name in the list (plus network.local)
// with this server's home-network address, so the browser connects here, to
// port 80, where proxy.js passes the request on to the right app.
// It needs the container to use the host's network (network_mode: host).
// It shares port 5353 with the server's own responder (Avahi), which goes on
// answering for the server's own name.
// ============================================================================
const dgram = require('dgram');
const os = require('os');
const config = require('./config');
const store = require('./store');

const GROUP = '224.0.0.251';
const PORT = 5353;
const TYPE = { A: 1, PTR: 12, AAAA: 28, NSEC: 47, ANY: 255 };
const TTL = 120;                         // seconds a device may remember the answer

const state = { ip: '', running: false, error: '', answered: 0 };

// This server's home-network address: LAN_IP, else the first private IPv4
// address that isn't Docker's (172.17.x.x) or Tailscale's (100.x.x.x).
function lanIp() {
  if (config.LAN_IP) return config.LAN_IP;
  const all = Object.values(os.networkInterfaces()).flat().filter((a) => a && a.family === 'IPv4' && !a.internal).map((a) => a.address);
  return all.find((a) => a.startsWith('192.168.')) || all.find((a) => a.startsWith('10.'))
    || all.find((a) => /^172\.(1[6-9]|2\d|3[01])\./.test(a) && !a.startsWith('172.17.')) || '';
}
// Every name we answer for, as "webmail.local" (lower case).
const ourNames = () => new Set(['network', ...store.names().map((n) => n.name)].map((n) => `${n}.local`));

// ---------- Reading and writing DNS messages ----------

// Read a (possibly compressed) name starting at `off`. Returns [name, next offset].
function readName(buf, off) {
  const labels = [];
  let jumped = false;
  let next = off;
  for (let guard = 0; guard < 128; guard++) {
    if (off >= buf.length) throw new Error('short');
    const len = buf[off];
    if (len === 0) { if (!jumped) next = off + 1; return [labels.join('.'), next]; }
    if ((len & 0xc0) === 0xc0) {                          // a pointer to a name earlier in the message
      if (!jumped) next = off + 2;
      off = ((len & 0x3f) << 8) | buf[off + 1];
      jumped = true;
      continue;
    }
    labels.push(buf.toString('utf8', off + 1, off + 1 + len));
    off += 1 + len;
  }
  throw new Error('loop');
}
// "webmail.local" → its wire form (length-prefixed labels, ending in 0).
function writeName(name) {
  const parts = name.split('.').map((l) => { const b = Buffer.from(l, 'utf8'); return Buffer.concat([Buffer.from([b.length]), b]); });
  return Buffer.concat([...parts, Buffer.from([0])]);
}
// One answer record. `flush` = the cache-flush bit (we're the only owner).
function record(name, type, rdata, { flush = true, ttl = TTL } = {}) {
  const head = Buffer.alloc(10);
  head.writeUInt16BE(type, 0);
  head.writeUInt16BE(flush ? 0x8001 : 0x0001, 2);          // class IN
  head.writeUInt32BE(ttl, 4);
  head.writeUInt16BE(rdata.length, 8);
  return Buffer.concat([writeName(name), head, rdata]);
}
// An A record (the IPv4 address) for a name.
const aRecord = (name, ip, opts) => record(name, TYPE.A, Buffer.from(ip.split('.').map(Number)), opts);
// An NSEC record saying "this name has an IPv4 address and nothing else",
// so devices asking for IPv6 (AAAA) stop waiting at once (RFC 6762 §6.1).
const nsecRecord = (name, opts) => record(name, TYPE.NSEC, Buffer.concat([writeName(name), Buffer.from([0, 1, 0x40])]), opts);

// A whole response message.
function message({ id = 0, questions = [], answers = [], additionals = [] }) {
  const h = Buffer.alloc(12);
  h.writeUInt16BE(id, 0);
  h.writeUInt16BE(0x8400, 2);                              // a response, authoritative
  h.writeUInt16BE(questions.length, 4);
  h.writeUInt16BE(answers.length, 6);
  h.writeUInt16BE(0, 8);
  h.writeUInt16BE(additionals.length, 10);
  return Buffer.concat([h, ...questions, ...answers, ...additionals]);
}

// ---------- The responder ----------

let sock = null;

// Answer one incoming packet if it asks about one of our names.
function onMessage(buf, rinfo) {
  try {
    if (buf.length < 12) return;
    const flags = buf.readUInt16BE(2);
    if (flags & 0x8000) return;                            // a response from someone else
    const qd = buf.readUInt16BE(4);
    const names = ourNames();
    const ip = state.ip;
    const legacy = rinfo.port !== PORT;                    // a simple one-shot query (e.g. "dig -p 5353"): answer it directly
    const answers = [];
    const extra = [];
    const questions = [];
    let off = 12;
    for (let i = 0; i < qd && i < 32; i++) {
      const [name, next] = readName(buf, off);
      const type = buf.readUInt16BE(next);
      off = next + 4;
      const n = name.toLowerCase();
      if (!names.has(n)) continue;
      questions.push(Buffer.concat([writeName(n), buf.subarray(next, next + 4)]));
      const opts = legacy ? { flush: false, ttl: 10 } : {};
      if (type === TYPE.A || type === TYPE.ANY) { answers.push(aRecord(n, ip, opts)); if (!legacy) extra.push(nsecRecord(n, opts)); }
      else if (type === TYPE.AAAA) { answers.push(nsecRecord(n, opts)); if (!legacy) extra.push(aRecord(n, ip, opts)); }
    }
    if (!answers.length || !ip) return;
    state.answered++;
    if (legacy) {
      sock.send(message({ id: buf.readUInt16BE(0), questions, answers }), rinfo.port, rinfo.address);
    } else {
      sock.send(message({ answers, additionals: extra }), PORT, GROUP);
    }
  } catch { /* a malformed packet: ignore it */ }
}

// Tell the network about every name now (at start-up and after changes),
// twice, a second apart, as the standard suggests.
function announce() {
  if (!sock || !state.ip) return;
  const answers = [...ourNames()].map((n) => aRecord(n, state.ip));
  const send = () => { try { sock.send(message({ answers }), PORT, GROUP); } catch { /* ignore */ } };
  send();
  setTimeout(send, 1000).unref();
}

function start() {
  state.ip = lanIp();
  if (!state.ip) { state.error = 'This server\u2019s home-network address couldn\u2019t be found. Set LAN_IP.'; return; }
  sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
  sock.on('message', onMessage);
  sock.on('error', (e) => { state.error = `Name announcements stopped: ${e.message}`; state.running = false; });
  sock.bind(PORT, () => {
    try {
      sock.addMembership(GROUP, state.ip);
      sock.setMulticastInterface(state.ip);
      sock.setMulticastTTL(255);
      sock.setMulticastLoopback(true);
      state.running = true;
      state.error = '';
      announce();
    } catch (e) {
      state.error = `Couldn't join the home network's name group: ${e.message}. Is the app using the host's network?`;
    }
  });
}

module.exports = { start, announce, state, lanIp };
