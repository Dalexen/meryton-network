# Meryton Network

**Network** (codename Meryton) gives the apps on your home server easy names.
Type `webmail.local`, `arcade.local` or `podcasts.local` into any browser on
your Wi-Fi and the right app opens, with no port numbers to remember.

- **Names on the home network** with multicast DNS (the system Macs, iPhones, Windows 10+, Linux and printers already use for `.local` names). No router settings needed.
- **One front door**: everything arrives on port 80 and is passed to the app the name belongs to, wherever it runs (this server or another one). Live connections (WebSockets) are passed through too.
- **Anything else** (another name, or the server's bare address) goes to the server's own dashboard, so `http://<server>` still opens it.
- **A status page** (`http://network.local`) shows each name, where it goes and whether that app answers. The administrator adds, changes and removes names there.
- **Ad blocking check**: whether your Pi-hole answers and blocks ads.
- **Sign in with WebMail**: the administrator signs in with the user name `admin` and the WebMail admin password. Without WebMail, Network has its own admin password.
- A classic late-2000s look (the "Classic Live" theme shared with [Pemberley WebMail](https://github.com/Dalexen/pemberley-webmail), [Netherfield NetBoot](https://github.com/Dalexen/netherfield-netboot), [Rosings Arcade](https://github.com/Dalexen/rosings-arcade), [Longbourn Podcasts](https://github.com/Dalexen/longbourn-podcasts) and [Lambton Wiki](https://github.com/Dalexen/lambton-wiki)).
- Plain Node.js with no npm packages; every line is commented.


## What's new in 1.3.0

- **Updates itself**: an Updates page for administrators checks GitHub for new releases, installs one with a click, and can install them by itself at night (3–5 a.m.).
- **Remember this computer**: a box on the sign-in page keeps you signed in on that device for 30 days.

## Before you install: free up port 80

Browsers go to port 80 for `http://webmail.local`. On ZimaOS and CasaOS the
dashboard uses port 80, so move it first: **Settings › WebUI port › 8000**
(or another free port; then set `DEFAULT_TARGET` to match). Network passes
`http://<server>` on to it, so the dashboard's address doesn't change.

## Install on ZimaOS or CasaOS

App Store › Custom install › **Import**, paste [zimaos/compose.yaml](zimaos/compose.yaml),
change `NAMES`, `LAN_IP`, `WEBMAIL_URL` and the ad blocker's address to
suit your network, Install.

## Install with Docker Compose

```bash
git clone https://github.com/Dalexen/meryton-network.git
cd meryton-network
docker compose up -d
```

The container must use the host's network (`network_mode: host`, already
set): it needs port 80, and it must hear the `.local` lookups that devices
send to everyone on the network.

## Good to know

- `.local` names work **at home on the Wi-Fi**. They're announced on the
  local network only, so away from home (over a VPN such as Tailscale) use
  the apps' usual addresses.
- Some browsers treat a bare `webmail.local` as a search. Type
  `http://webmail.local` the first time; after that it's remembered.
- Android resolves `.local` names from Android 12 on; older versions don't.
- Each app still answers on its own address and port too.

## Home accounts

With the [Accounts](https://github.com/Dalexen/gracechurch-accounts) app, set `ACCOUNTS_URL` to its
address (for example `http://192.168.1.20:8094`) and press **Allow** next to Network on
Accounts' Apps page. People then sign in with their home account, and Accounts decides who
may use Network (administrators only). Network keeps a scrambled copy of the list, so
sign-ins keep working while Accounts is off. Without `ACCOUNTS_URL`, Network works as
described above.

## Settings

As environment variables, all optional:

| Variable | Default | What it does |
| --- | --- | --- |
| `NAMES` | (none) | Names to have: `name=address,name=address`. At every start, any of them not on the list yet is added, and one whose address changed here follows it; the pages manage the rest. An address can end in a start page (`http://192.168.12.147:8800/admin/`). To remove one for good, take it out of this setting too. |
| `OWN_ADDRESS` | (none) | Names whose app only answers to its own address, such as WordPress or Nextcloud: `wordpress,nextcloud`. Visits reach the app as if its address had been typed. Also a checkbox on each name. |
| `DEFAULT_TARGET` | `http://127.0.0.1:8000` | Where any other name, or the bare address, goes. |
| `LAN_IP` | found by itself | This server's home-network address, announced for every name. |
| `PROXY_PORT` | `80` | Where the names are answered. |
| `WEB_PORT` | `8092` | This app's own pages (also at `http://network.local`). |
| `DATA_DIR` | `/data` | The list of names and remembered sign-ins. |
| `ACCOUNTS_URL` | (none) | The Accounts app's address, to sign in with home accounts (checked before `WEBMAIL_URL`). |
| `WEBMAIL_URL` | (none) | WebMail's address, to sign in with the WebMail admin password. |
| `ADBLOCK_DNS` | (none) | The ad blocker's address, checked on the Ad blocking page. |
| `ADBLOCK_ADMIN` | (none) | A link to the ad blocker's own admin page. |
| `ALLOW_PUBLIC` | `false` | `true` answers any address (not recommended). |

## Documentation

- [docs/how-it-works.md](docs/how-it-works.md): .local names, passing visits on, ad blocking and signing in.
- [docs/files.md](docs/files.md): a guide to every file.

## The other home apps

**On its own.** Without `ACCOUNTS_URL` or `WEBMAIL_URL`, Network needs
nothing else: the first visit shows a welcome screen that says what it
does, and offers two ways to start: choose a password for its
administrator (then a short list of where to start), or type the address of
your Accounts app to sign in with home accounts.

**With Accounts.** People added in Accounts with a one-time password choose
their own password right on Network's sign-in page, at their first sign-in.

Network shares the "Classic Live" look and the home accounts with [Pemberley WebMail](https://github.com/Dalexen/pemberley-webmail), [Gracechurch Accounts](https://github.com/Dalexen/gracechurch-accounts), [Netherfield NetBoot](https://github.com/Dalexen/netherfield-netboot), [Rosings Arcade](https://github.com/Dalexen/rosings-arcade), [Longbourn Podcasts](https://github.com/Dalexen/longbourn-podcasts), [Lambton Wiki](https://github.com/Dalexen/lambton-wiki), [Hunsford Backups](https://github.com/Dalexen/hunsford-backups) and [Kympton Virtual Machines](https://github.com/Dalexen/kympton-vms).
Your own apps can sign people in with the same accounts through the
[Accounts API](https://github.com/Dalexen/gracechurch-accounts-api).

## License

MIT, see [LICENSE](LICENSE).
