'use strict';
// ============================================================================
// config.js — every setting Network (codename Meryton) reads from its
// environment. All are optional; the defaults suit the ZimaOS install.
// ============================================================================

// An environment variable, trimmed, or a default.
function env(name, fallback = '') {
  const v = process.env[name];
  return v === undefined || v.trim() === '' ? fallback : v.trim();
}

module.exports = {
  APP_NAME: env('APP_NAME', 'Network'),                    // name in the header
  WEB_PORT: Number(env('WEB_PORT', '8092')),               // this app's own pages (also at network.local)
  PROXY_PORT: Number(env('PROXY_PORT', '80')),             // where <name>.local is answered (the normal web port)
  DATA_DIR: env('DATA_DIR', '/data'),                      // the list of names
  ALLOW_PUBLIC: env('ALLOW_PUBLIC', 'false') === 'true',   // false: only home-network and VPN addresses may connect
  WEBMAIL_URL: env('WEBMAIL_URL', ''),                     // WebMail's address, for signing in with WebMail (empty = own admin password)
  ACCOUNTS_URL: env('ACCOUNTS_URL', ''),                    // the Accounts app's address, for signing in with home accounts (checked before WEBMAIL_URL)
  // This server's address on the home network, announced for every name.
  // Empty = found by itself (the first 192.168.x.x, 10.x.x.x or 172.16–31.x.x address).
  LAN_IP: env('LAN_IP', ''),
  // Where requests for any other name (or the bare address) go: the server's
  // own dashboard, which moves to another port so this app can have port 80.
  DEFAULT_TARGET: env('DEFAULT_TARGET', 'http://127.0.0.1:8000'),
  // The names to set up on first start: name=address, separated by commas.
  // After that they're managed on the app's pages.
  NAMES: env('NAMES', ''),
  // Names whose app only answers to its own address (WordPress, Nextcloud, …):
  // visits are passed on as if typed as the app's address. Comma-separated.
  OWN_ADDRESS: env('OWN_ADDRESS', ''),
  // The ad blocker (Pi-hole) to check on the status page: its DNS server and admin page.
  ADBLOCK_DNS: env('ADBLOCK_DNS', ''),
  ADBLOCK_ADMIN: env('ADBLOCK_ADMIN', ''),
};
