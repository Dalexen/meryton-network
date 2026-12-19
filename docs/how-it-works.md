# How Meryton Network works

## .local names (lib/mdns.js)

Names ending in `.local` aren't looked up through a DNS server. A device
that wants `webmail.local` sends the question to everyone on the network at
once: a UDP packet to the multicast group `224.0.0.251`, port 5353
(**multicast DNS**, RFC 6762). Whoever owns the name answers.

Network listens on that group and answers for every name in its list, plus
`network.local`, with this server's home-network address (`LAN_IP`, or the
first 192.168.x.x / 10.x.x.x / 172.16–31.x.x address it finds that isn't
Docker's or Tailscale's):

- a question for the IPv4 address (type **A**) gets an A record, with the
  "cache flush" bit (we're the only owner) and a lifetime of 120 seconds;
- a question for an IPv6 address (type **AAAA**) gets an **NSEC** record
  saying the name only has an IPv4 address, so the device stops waiting at
  once instead of timing out;
- a simple one-shot question from a port other than 5353 (for example
  `dig @224.0.0.251 -p 5353 webmail.local`) gets a direct reply with the
  same id, as the standard asks.

All names are also announced, unasked, at start-up, after a name is added,
and every ten minutes, so devices learn them quickly.

Port 5353 is shared with the server's own responder (Avahi on ZimaOS),
which keeps answering for the server's own name. Both open the port with
`SO_REUSEADDR`, and the system gives each a copy of every packet.

This needs `network_mode: host`: inside Docker's own network the container
would never see the home network's multicast traffic.

## Passing visits on (lib/proxy.js)

A browser opening `http://webmail.local/` connects to this server's port 80
and sends `Host: webmail.local`. The proxy:

1. looks the name up (lower case, without a port);
2. sends the same request (method, path, headers, body) to that app's
   address, adding `X-Forwarded-For`, `X-Forwarded-Host` and
   `X-Forwarded-Proto` so the app can tell who really asked;
3. streams the answer back unchanged, keeping repeated headers such as
   several `Set-Cookie` lines, and dropping only those that describe the
   connection between the proxy and the app (`Connection`, `Keep-Alive`).

WebSocket and other `Upgrade` requests are passed through as a raw
two-way connection.

`network.local` is answered by this app's own pages. Any other name, and
the bare address (`http://192.168.12.220`), go to `DEFAULT_TARGET`: the
ZimaOS dashboard, moved to port 8000.

If an app doesn't answer, the browser gets a short page saying which app
and where it should be. If port 80 is still taken when Network starts
(the dashboard hasn't moved yet), it says so on its status page and tries
again every 30 seconds.

Like every home app, the proxy only answers home-network and VPN
addresses.

## The status page

`http://network.local` (or `http://<server>:8092`) lists each name, where
it goes, and whether that app answers (a quick `HEAD /`, 4 seconds at
most). The administrator can add, change and remove names; changes apply
at once. An address must be `http://<server>[:port]` or
`https://<server>[:port]`, optionally with a start page
(`http://192.168.12.147:8800/admin/`), and can't point back at the proxy
itself.

How a visit is passed on:

- The app gets the browser's request unchanged, with `Host: <name>.local`,
  plus `X-Forwarded-For`, `X-Forwarded-Host` and `X-Forwarded-Proto`.
  Live connections (WebSockets) are passed through byte for byte.
- **As its own address** (the checkbox, or the `OWN_ADDRESS` setting): the
  app gets `Host: <its server>:<port>` instead. For apps that refuse names
  they don't know (Nextcloud's "trusted domains") or send every visit back
  to their own address (WordPress). Links such apps write into their pages
  may still point at their address; that works too.
- An `https://` app is reached over https. Home apps make their own
  certificates, so the certificate isn't checked; the visit stays on the
  home network.
- With a start page, the bare name (`http://pihole.local/`) is sent there;
  every other address is passed on as it is.
- A redirect to the app's own address (or to the name with the app's port)
  comes back as `http://<name>.local/…`, so the visit stays on the name.

The list is kept in `/data/network.json`. At every start, each name in the
`NAMES` setting that isn't on the list yet is added (noted "From the NAMES
setting"), so a name can be added from the app's settings without signing
in. A name that came from the setting follows it when its address there
changes; names added on the pages are left as they are.

## Ad blocking

The ad blocker is a separate program (Pi-hole). Network only checks it, on
the **Ad blocking** page: it looks up `example.com` (should work) and
`doubleclick.net` (an ad server: should come back as `0.0.0.0`) using the
ad blocker as the DNS server.

Many internet gateways (T-Mobile's included) can't hand out a different DNS
server, so devices reach the ad blocker through **Tailscale**: in the
Tailscale admin console, the ad blocker's Tailscale address is set as the
network's DNS server with "Override DNS servers" on. Every device signed in
to Tailscale then uses it, at home and away.

## Signing in

The pages use the same sign-in as the other home apps (`lib/signin.js`),
for the administrator only: user name `admin` with the WebMail admin
password, checked by WebMail. If WebMail can't be reached, a password used
here within the last 30 days still works. Without `WEBMAIL_URL`, Network
asks for its own admin password on first visit. Sign-ins are kept in `/data/sessions.json`
(only a SHA-256 of each session id), so restarting or updating Network
doesn't sign you out.

## Signing in with Accounts

When `ACCOUNTS_URL` is set, `lib/signin.js` checks sign-ins with the Accounts app first:

1. **Joining.** Network makes an id and a random key, keeps them in `signin.json`
   (readable by this app only) and asks to join (`POST /api/apps/join`), sending only a
   SHA-256 of the key. The administrator presses **Allow** on Accounts' Apps page. Until
   then, the sign-in page says so and Network uses WebMail (or its own password) as before.
2. **Checking a sign-in.** `POST /api/auth/check` with the user name and password, and the
   key as `Authorization: Bearer <id>.<key>`. Accounts answers whether the password is
   right and what the person may do in Network: use it, administer it, or nothing.
3. **The copy.** Every five minutes (every minute while waiting to be allowed), Network
   copies the people who may use it (`GET /api/directory`): user names, other names
   (email address, aliases), names, roles and scrypt verifiers, never passwords. People
   who were removed, turned off or lost access are signed out.
4. **Accounts off.** If Accounts can't be reached, sign-ins are checked against the copy,
   so the same user names and passwords keep working. People who aren't on the copy aren't
   let in through WebMail either.

