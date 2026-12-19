'use strict';
// ============================================================================
// store.js — Network's list of names, in /data/network.json:
//   { names: [{ name: "webmail", target: "http://192.168.12.147:8085", note: "", own: false }], log: [...] }
// "webmail" is answered as webmail.local. Written safely (temp file, then rename).
// Names in the NAMES setting are added when missing, at every start; to take
// one away for good, remove it from the setting as well as from the list.
// "own": pass visits on with the app's own address (see OWN_ADDRESS).
// ============================================================================
const fs = require('fs');
const path = require('path');
const config = require('./config');

const FILE = path.join(config.DATA_DIR, 'network.json');
let state = null;

// The names in the OWN_ADDRESS setting.
function ownSetting() {
  return new Set(config.OWN_ADDRESS.split(',').map((x) => x.trim().toLowerCase().replace(/\.local$/, '')).filter(Boolean));
}
// The names from the NAMES setting ("webmail=http://…,arcade=http://…").
function fromSetting() {
  const own = ownSetting();
  return config.NAMES.split(',').map((pair) => pair.split('=').map((x) => x.trim()))
    .filter(([n, t]) => n && t).map(([name, target]) => ({ name: name.toLowerCase().replace(/\.local$/, ''), target, note: '' }))
    .map((n) => (own.has(n.name) ? { ...n, own: true } : n));
}

// Load once. Names in the NAMES setting that aren't on the list yet are
// added at every start (so a name can be added from the app's settings).
function load() {
  if (state) return state;
  try {
    state = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    state.names = Array.isArray(state.names) ? state.names : [];
    state.log = Array.isArray(state.log) ? state.log : [];
  } catch {
    state = { names: [], log: [] };
  }
  const added = fromSetting().filter((n) => !state.names.some((x) => x.name === n.name));
  for (const n of added) {
    state.names.push({ ...n, note: 'From the NAMES setting' });
    state.log.unshift({ at: new Date().toISOString(), text: `Added ${n.name}.local \u2192 ${n.target} (from the NAMES setting)` });
  }
  const own = ownSetting();
  for (const n of state.names) if (own.has(n.name)) n.own = true;
  save();
  return state;
}
function save() {
  fs.mkdirSync(config.DATA_DIR, { recursive: true });
  fs.writeFileSync(FILE + '.tmp', JSON.stringify(state, null, 1));
  fs.renameSync(FILE + '.tmp', FILE);
}
// Change and save: store.update(s => { ... }).
function update(fn) {
  load();
  fn(state);
  save();
  return state;
}
// Add a line to the activity list (the newest 200 are kept).
function event(text) {
  update((s) => { s.log.unshift({ at: new Date().toISOString(), text }); s.log.length = Math.min(s.log.length, 200); });
}
const names = () => load().names;
// The name entry for a host such as "webmail.local" (or null).
function lookup(host) {
  const h = String(host || '').toLowerCase().replace(/:\d+$/, '').replace(/\.$/, '');
  if (!h.endsWith('.local')) return null;
  return names().find((n) => `${n.name}.local` === h) || null;
}

module.exports = { load, update, event, names, lookup };
